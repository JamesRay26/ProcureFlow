import { spawnSync } from 'node:child_process';

// Vercel build. The Neon integration names its direct connection DATABASE_URL_UNPOOLED
// and marks it sensitive, so it cannot be copied into DIRECT_URL by hand.
if (!process.env.DIRECT_URL && process.env.DATABASE_URL_UNPOOLED) process.env.DIRECT_URL = process.env.DATABASE_URL_UNPOOLED;
const run = (args, label) => {
  const result = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env });
  if (result.status !== 0) { console.error(`${label} failed`); process.exit(result.status || 1); }
};
run(['scripts/check-environment.mjs'], 'Environment check');
run(['node_modules/prisma/build/index.js', 'generate'], 'Prisma generate');
// Only the production deployment changes the production schema; previews never do.
if (process.env.VERCEL_ENV === 'production') {
  run(['node_modules/prisma/build/index.js', 'migrate', 'deploy'], 'Database migration');
  // Creates the first administrator once, when BOOTSTRAP_ADMIN_* is set and the database is empty.
  if (process.env.BOOTSTRAP_ADMIN_EMAIL) run(['scripts/bootstrap-admin.mjs'], 'Administrator bootstrap');
}
run(['node_modules/next/dist/bin/next', 'build'], 'Next.js build');
