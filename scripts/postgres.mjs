import EmbeddedPostgres from 'embedded-postgres';
import { mkdtempSync, mkdirSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';

export async function startTestPostgres({ persistentDirectory } = {}) {
  const root = process.platform === 'win32' && process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Temp', 'opencode') : tmpdir();
  mkdirSync(root, { recursive: true });
  const directory = persistentDirectory || mkdtempSync(join(root, 'procureflow-pg-'));
  mkdirSync(directory, { recursive: true });
  const port = await new Promise((resolve, reject) => {
    const socket = createServer(); socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => { const port = socket.address().port; socket.close(() => resolve(port)); });
  });
  const credentials = join(directory, 'local-credentials.json');
  const password = persistentDirectory && existsSync(credentials) ? JSON.parse(readFileSync(credentials, 'utf8')).password : randomBytes(24).toString('hex');
  if (persistentDirectory && !existsSync(credentials)) writeFileSync(credentials, JSON.stringify({ password }), { mode: 0o600 });
  const pg = new EmbeddedPostgres({ databaseDir: join(directory, 'cluster'), user: 'procureflow_test', password, port,
    persistent: true, authMethod: 'scram-sha-256', initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-h', '127.0.0.1'],
    onLog: () => {}, onError: message => { if (String(message).includes('FATAL')) console.error('Test PostgreSQL startup failed'); },
  });
  let started = false;
  try {
    const existing = existsSync(join(directory, 'cluster', 'PG_VERSION'));
    if (!existing) await pg.initialise();
    await pg.start(); started = true;
    if (!existing) await pg.createDatabase('procureflow_test');
  } catch (error) {
    if (started || !persistentDirectory) try { await pg.stop(); } catch { /* no running cluster */ }
    if (!persistentDirectory) rmSync(directory, { recursive: true, force: true }); throw error;
  }
  const url = `postgresql://procureflow_test:${password}@127.0.0.1:${port}/procureflow_test?connection_limit=10`;
  return { url, stop: async () => { await pg.stop(); if (!persistentDirectory) rmSync(directory, { recursive: true, force: true }); } };
}
