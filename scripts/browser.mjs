import { spawn, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { startTestPostgres } from './postgres.mjs';

const pg = await startTestPostgres(); const port = process.env.E2E_PORT || '3137'; const base = `http://localhost:${port}`;
const env = { ...process.env, DATABASE_URL: pg.url, DIRECT_URL: pg.url, NEXTAUTH_URL: base,
  NEXTAUTH_SECRET: 'isolated-browser-tests-only-secret-32-characters', GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '',
  SMTP_EMAIL: '', SMTP_PASSWORD: '', RESEND_API_KEY: '', ALLOW_PUBLIC_REGISTRATION: 'false', ALLOW_DEMO_RESET: 'true', E2E_BASE_URL: base,
};
function run(file, args) {
  const result = spawnSync(process.execPath, [resolve(file), ...args], { env: { ...env, NODE_ENV: 'test' }, stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`Command failed (${result.status}): ${file}`);
}
let server; let logs = '';
try {
  run('node_modules/prisma/build/index.js', ['migrate', 'deploy']); run('node_modules/tsx/dist/cli.mjs', ['prisma/seed.ts']);
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', port], { env: { ...env, NODE_ENV: 'production' }, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', data => { logs += data; }); server.stderr.on('data', data => { logs += data; });
  let ready = false;
  for (let retry = 0; retry < 100; retry++) {
    if (server.exitCode !== null) throw new Error('Server exited');
    try { if ((await fetch(base + '/api/health')).ok) { ready = true; break; } } catch { /* starting */ }
    await setTimeout(300);
  }
  if (!ready) throw new Error('Server did not become ready');
  // Use asynchronous child execution so the server's pipe cannot fill up.
  const code = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', 'test'], { env, stdio: 'inherit' });
    child.on('error', reject); child.on('exit', resolve);
  });
  if (code !== 0) throw new Error('Browser checks failed');
} catch (error) { console.error(error.message); console.error(logs); process.exitCode = 1; }
finally {
  if (server?.exitCode === null) { const closed = new Promise(resolve => server.once('exit', resolve)); server.kill(); await closed; }
  await pg.stop();
}
