import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { startTestPostgres } from './postgres.mjs';

if (existsSync('.env')) process.loadEnvFile('.env');
// "npm run demo": a separate sample workspace, rebuilt from scratch on every start.
const demo = process.argv.includes('--demo');
const external = !demo && /^postgres(?:ql)?:/.test(process.env.DATABASE_URL || '');
const pg = external ? null : await startTestPostgres({ persistentDirectory: resolve(demo ? '.data/demo-postgres' : '.data/postgres') });
const env = { ...process.env, ...(pg ? { DATABASE_URL: pg.url, DIRECT_URL: pg.url } : {}), NEXTAUTH_URL: process.env.NEXTAUTH_URL || 'http://localhost:3001', ALLOW_PUBLIC_REGISTRATION: demo ? 'false' : pg ? 'true' : process.env.ALLOW_PUBLIC_REGISTRATION || 'false',
  ...(demo ? { DEMO_MODE: 'true', NEXTAUTH_URL: 'http://localhost:3001', NEXTAUTH_SECRET: randomBytes(48).toString('base64url'), GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', SMTP_EMAIL: '', SMTP_PASSWORD: '', RESEND_API_KEY: '' } : {}) };
if (pg) {
  const migration = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { env, stdio: 'inherit' });
  if (migration.status !== 0) { await pg.stop(); process.exit(1); }
  if (!demo) console.log('Using private local PostgreSQL under .data/postgres. Original SQLite data is untouched.');
}
if (demo) {
  // Real production build, so pages open instantly during a presentation.
  const run = (file, args, extra) => {
    const result = spawnSync(process.execPath, [file, ...args], { env: { ...env, ...extra }, stdio: 'inherit' });
    if (result.status !== 0) throw new Error(`Demo setup failed: ${file}`);
  };
  try {
    run('node_modules/tsx/dist/cli.mjs', ['prisma/seed.ts'], { ALLOW_DEMO_RESET: 'true', NODE_ENV: 'development' });
    if (!process.argv.includes('--skip-build')) run('node_modules/next/dist/bin/next', ['build'], { NODE_ENV: 'production' });
  } catch (error) { console.error(error.message); await pg.stop(); process.exit(1); }
  console.log('\nDemo ready at http://localhost:3001. Use the sample account buttons on the sign-in page. Press Ctrl+C to stop.\n');
}
const args = process.argv.slice(2).filter(value => !['--demo', '--skip-build'].includes(value));
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', demo ? 'start' : 'dev', '-H', '127.0.0.1', ...(args.length ? args : ['-p', '3001'])], { env: { ...env, ...(demo ? { NODE_ENV: 'production' } : {}) }, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
const code = await new Promise(resolve => server.once('exit', resolve));
if (pg) await pg.stop();
process.exitCode = code || 0;
