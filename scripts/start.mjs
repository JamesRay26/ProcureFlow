import { spawnSync, spawn } from 'node:child_process';

if (!process.env.NEXTAUTH_SECRET || process.env.NEXTAUTH_SECRET.length < 32) throw new Error('NEXTAUTH_SECRET must contain at least 32 characters');
if (!/^postgres(?:ql)?:/.test(process.env.DATABASE_URL || '') || !process.env.DIRECT_URL) throw new Error('Set PostgreSQL DATABASE_URL and DIRECT_URL');
if (!process.env.NEXTAUTH_URL?.startsWith('https://')) throw new Error('Production NEXTAUTH_URL must use HTTPS');
const migrate = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { stdio: 'inherit' });
if (migrate.status !== 0) process.exit(migrate.status || 1);
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '0.0.0.0'], { stdio: 'inherit' });
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => server.kill(signal));
server.on('exit', code => process.exit(code || 0));
