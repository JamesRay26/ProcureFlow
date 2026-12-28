import { PrismaClient } from '@prisma/client';
import { randomBytes, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

// Application-level encrypted backup for this small database. For larger data,
// use managed PostgreSQL backups/pg_dump and a separately verified restore plan.
const models = ['organization', 'user', 'invitation', 'inventoryItem', 'request', 'auditLog', 'shipmentScan', 'inventoryAllocation', 'credentialSession', 'passwordResetToken', 'rateLimitBucket'];
const key = process.env.BACKUP_KEY;
if (!key || key.length < 32) throw new Error('Set BACKUP_KEY to a high-entropy secret of at least 32 characters. Store it separately from backups.');
const [command, filename] = process.argv.slice(2);
if (!['backup', 'restore'].includes(command)) throw new Error('Usage: database-backup.mjs backup [new-file.pfbackup] | restore existing-file.pfbackup');
const prisma = new PrismaClient();
try {
  if (command === 'backup') {
    const data = await prisma.$transaction(async tx => {
      const result = {};
      for (const model of models) result[model] = await tx[model].findMany();
      return result;
    }, { isolationLevel: 'RepeatableRead', timeout: 60000 });
    const salt = randomBytes(16), iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', scryptSync(key, salt, 32), iv);
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify({ version: 1, createdAt: new Date().toISOString(), data })), cipher.final()]);
    const output = resolve(filename || `.data/backups/procureflow-${Date.now()}.pfbackup`);
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, JSON.stringify({ version: 1, salt: salt.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') }), { mode: 0o600, flag: 'wx' });
    console.log('Encrypted backup saved. Keep the decryption key separate; no records or credentials were printed.');
  } else {
    if (process.env.ALLOW_DATABASE_RESTORE !== 'true') throw new Error('Restore requires ALLOW_DATABASE_RESTORE=true and an empty, separately selected target database');
    if (!filename || statSync(filename).size > 256 * 1024 * 1024) throw new Error('Select an existing encrypted backup smaller than 256 MiB');
    const envelope = JSON.parse(readFileSync(filename, 'utf8'));
    if (envelope.version !== 1) throw new Error('Unsupported backup version');
    const decipher = createDecipheriv('aes-256-gcm', scryptSync(key, Buffer.from(envelope.salt, 'base64'), 32), Buffer.from(envelope.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
    const archive = JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, 'base64')), decipher.final()]).toString('utf8'));
    if (archive.version !== 1 || models.some(model => !Array.isArray(archive.data[model]))) throw new Error('Invalid backup structure');
    await prisma.$transaction(async tx => {
      for (const model of models) if (await tx[model].count()) throw new Error('Restore target is not empty. No existing records will be overwritten.');
      for (const model of models) {
        let rows = archive.data[model];
        if (model === 'user') rows = rows.map(row => ({ ...row, authVersion: row.authVersion + 1 }));
        if (model === 'credentialSession') rows = rows.map(row => ({ ...row, revokedAt: new Date() }));
        if (model === 'passwordResetToken') rows = []; // Never revive old recovery links.
        if (rows.length) await tx[model].createMany({ data: rows });
      }
    }, { isolationLevel: 'Serializable', timeout: 60000 });
    console.log('Restore completed atomically. Previous login sessions and recovery links are invalidated.');
  }
} finally { await prisma.$disconnect(); }
