import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { startTestPostgres } from './postgres.mjs';

// Never run tests against .env or the presentation/production database.
const pg = await startTestPostgres();
const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: pg.url, DIRECT_URL: pg.url,
  NEXTAUTH_SECRET: 'isolated-tests-only-secret-at-least-32-characters', ALLOW_DEMO_RESET: 'true' };
function run(script, args) {
  const result = spawnSync(process.execPath, [resolve(script), ...args], { env, stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`Command failed: ${script} (exit ${result.status})`);
}
try {
  run('node_modules/prisma/build/index.js', ['migrate', 'deploy']);
  run('node_modules/tsx/dist/cli.mjs', ['prisma/seed.ts']);
  run('node_modules/vitest/vitest.mjs', ['run']);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pg.stop();
}
