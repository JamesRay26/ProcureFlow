import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';
import { startTestPostgres } from './postgres.mjs';

const pg = await startTestPostgres();
const port = process.env.SMOKE_PORT || '3127';
const base = `http://127.0.0.1:${port}`;
const env = { ...process.env, DATABASE_URL: pg.url, DIRECT_URL: pg.url, ALLOW_PUBLIC_REGISTRATION: 'true',
  NEXTAUTH_SECRET: 'disposable-smoke-test-secret-at-least-32-characters', NEXTAUTH_URL: base,
  SMTP_EMAIL: '', SMTP_PASSWORD: '', GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', ALLOW_DEMO_RESET: 'true' };
const checks = [];
let server;
let output = '';
function check(name, condition) { checks.push({ name, pass: !!condition }); if (!condition) throw new Error(name); }
function run(file, args) {
  const child = spawnSync(process.execPath, [resolve(file), ...args], { env: { ...env, NODE_ENV: 'test' }, encoding: 'utf8' });
  if (child.status !== 0) throw new Error(child.stderr || child.stdout);
}
async function get(path, cookie) { return fetch(base + path, { redirect: 'manual', headers: cookie ? { cookie } : {} }); }
async function post(path, fields, cookie, origin = base) {
  return fetch(base + path, { method: 'POST', redirect: 'manual', headers: { origin, ...(cookie ? { cookie } : {}) }, body: new URLSearchParams(fields) });
}
try {
  run('node_modules/prisma/build/index.js', ['migrate', 'deploy']);
  run('node_modules/tsx/dist/cli.mjs', ['prisma/seed.ts']);
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', port], { env: { ...env, NODE_ENV: 'production' }, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', data => { output += data; }); server.stderr.on('data', data => { output += data; });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error('Server exited during startup');
    try { if ((await get('/api/health')).ok) { ready = true; break; } } catch { /* starting */ }
    await setTimeout(300);
  }
  check('Database health endpoint', ready);
  check('Unauthenticated inventory denied', (await get('/api/inventory')).status === 401);
  check('Forged plain user-ID cookie denied', (await get('/api/inventory', 'session_user=93926b75-4bb3-4090-aa33-7aff3a46b478')).status === 401);
  check('Cross-origin login denied', (await post('/api/auth/login', { email: 'staff@procureflow.com', password: 'password123' }, undefined, 'https://attacker.test')).status === 403);
  const failed = await post('/api/auth/login', { email: 'staff@procureflow.com', password: 'wrong' });
  check('Invalid login returns safe GET redirect', failed.status === 303 && failed.headers.get('location')?.includes('invalid_credentials'));
  for (const role of ['admin', 'manager', 'staff', 'auditor']) {
    const response = await post('/api/auth/login', { email: `${role}@procureflow.com`, password: 'password123' });
    check(`${role}: login (${response.status}, ${response.headers.get('location')})`, response.status === 303 && new URL(response.headers.get('location')).pathname === '/dashboard');
    const session = response.headers.getSetCookie().find(value => value.startsWith('session_user='));
    check(`${role}: secure session flags`, session?.includes('HttpOnly') && session?.includes('Secure') && session?.includes('SameSite=lax'));
    const cookie = session.split(';')[0];
    const inventory = await get('/api/inventory', cookie);
    check(`${role}: authenticated inventory`, inventory.status === 200 && Array.isArray((await inventory.json()).items));
    for (const path of ['/dashboard', '/dashboard/inventory', '/dashboard/requests', '/dashboard/tracking', '/dashboard/audit-log', '/dashboard/settings']) {
      const page = await get(path, cookie);
      check(`${role}: ${path}`, page.status === 200 && !(await page.text()).includes('Application error:'));
    }
    const detailItems = await (await get('/api/inventory', cookie)).json();
    check(`${role}: tenant data available`, detailItems.items.length > 0);
    const exportResponse = await get('/api/audit-log/export', cookie);
    check(`${role}: audit export`, exportResponse.status === 200 && exportResponse.headers.get('content-type')?.includes('text/csv'));
    const team = await get('/dashboard/team', cookie);
    const teamBody = await team.text();
    check(`${role}: team access guard`, role === 'admin' ? team.status === 200 : team.status === 307 || (teamBody.includes('NEXT_REDIRECT') && !teamBody.includes('Invite Team Members')));
    if (role === 'staff') {
      const forbidden = await get('/dashboard/approvals', cookie);
      check('Staff cannot open approval queue', (await forbidden.text()).includes('403'));
    }
    if (role === 'admin') check('Unconfigured invitation service fails clearly', (await post('/api/invite-user', { email: 'new@example.test', role: 'WAREHOUSE_STAFF' }, cookie)).status === 503);
    check(`${role}: logout`, (await post('/api/auth/logout', {}, cookie)).status === 303);
  }
  const registration = await post('/api/auth/register', { accountType: 'admin', companyName: 'Smoke Test Workspace', name: 'Smoke Admin', email: 'smoke-admin@example.test', password: 'smoke-only-password-123' });
  check('New workspace registration', registration.status === 303 && new URL(registration.headers.get('location')).pathname === '/dashboard');
  check('Security headers', (await get('/')).headers.get('x-content-type-options') === 'nosniff');
  console.log(`PASS: ${checks.length} production HTTP checks`);
} catch (error) {
  console.error('Smoke test failed:', error.message);
  console.error(output);
  process.exitCode = 1;
} finally {
  if (server && server.exitCode === null) {
    const exit = new Promise(resolve => server.once('exit', resolve));
    server.kill(); await exit;
  }
  mkdirSync('docs/verification', { recursive: true });
  writeFileSync('docs/verification/http-smoke.json', JSON.stringify({ timestamp: new Date().toISOString(), checks }, null, 2));
  await pg.stop();
}
