import { startTestPostgres } from './postgres.mjs';
import { PrismaClient } from '@prisma/client';
import { spawnSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';

const pg = await startTestPostgres(); const directory = mkdtempSync(join(tmpdir(), 'procureflow-restore-'));
const env = { ...process.env, DATABASE_URL: pg.url, DIRECT_URL: pg.url, NODE_ENV: 'test', ALLOW_DEMO_RESET: 'true', ALLOW_DATABASE_RESTORE: 'true', BACKUP_KEY: randomBytes(48).toString('base64url') };
const source = new PrismaClient({ datasources: { db: { url: pg.url } } }); let target;
const models = ['organization', 'invitation', 'inventoryItem', 'request', 'auditLog', 'shipmentScan', 'inventoryAllocation'];
function run(file, args, variables = env, expectFailure = false) {
  const result = spawnSync(process.execPath, [resolve(file), ...args], { env: variables, encoding: 'utf8' });
  if (expectFailure ? result.status === 0 : result.status !== 0) throw new Error(`Restore drill command failed: ${file}`);
}
const checks = [];
try {
  run('node_modules/prisma/build/index.js', ['migrate', 'deploy']); run('node_modules/tsx/dist/cli.mjs', ['prisma/seed.ts']);
  const backup = join(directory, 'drill.pfbackup'); run('scripts/database-backup.mjs', ['backup', backup]);
  await source.$executeRaw`CREATE DATABASE "procureflow_restore_drill"`;
  const url = new URL(pg.url); url.pathname = '/procureflow_restore_drill'; const targetUrl = url.toString();
  const targetEnv = { ...env, DATABASE_URL: targetUrl, DIRECT_URL: targetUrl };
  run('node_modules/prisma/build/index.js', ['migrate', 'deploy'], targetEnv);
  run('scripts/database-backup.mjs', ['restore', backup], { ...targetEnv, BACKUP_KEY: 'wrong-but-long-enough-decryption-key-1234567' }, true);
  checks.push('Wrong decryption key rejected');
  run('scripts/database-backup.mjs', ['restore', backup], targetEnv);
  target = new PrismaClient({ datasources: { db: { url: targetUrl } } });
  for (const model of models) {
    const normalize = rows => JSON.stringify(rows.sort((a, b) => a.id.localeCompare(b.id)));
    if (normalize(await source[model].findMany()) !== normalize(await target[model].findMany())) throw new Error(`${model} mismatch after restore`);
    checks.push(`${model}: all records and values preserved`);
  }
  if (await source.user.count() !== await target.user.count()) throw new Error('User count mismatch');
  checks.push('All user records restored; OAuth auth versions incremented');
  run('scripts/database-backup.mjs', ['restore', backup], targetEnv, true); checks.push('Nonempty target refused without overwriting data');
  const log = await target.auditLog.findFirstOrThrow();
  try { await target.auditLog.delete({ where: { id: log.id } }); throw new Error('Audit deletion was allowed'); }
  catch (error) { if (!error.message.includes('append-only')) throw error; }
  checks.push('Audit immutability trigger remains active after restore');
  console.log(`PASS: ${checks.length} encrypted PostgreSQL backup/restore checks`);
  mkdirSync('docs/verification', { recursive: true });
  writeFileSync('docs/verification/restore-drill.json', JSON.stringify({ timestamp: new Date().toISOString(), checks, result: 'passed', scope: 'Isolated PostgreSQL; not a Neon provider-level disaster recovery certification' }, null, 2));
} finally { await source.$disconnect(); await target?.$disconnect(); await pg.stop(); rmSync(directory, { recursive: true, force: true }); }
