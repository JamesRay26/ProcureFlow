// Explicit credential transfer utility. Values go through stdin, never argv/logs.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const project = JSON.parse(readFileSync('.vercel/project.json', 'utf8'));
if (project.projectId !== 'prj_bKkig1N7GBXoGFoiIBG3DMtBpnoY') throw new Error('Wrong linked project; refusing credential transfer');
const cli = process.env.VERCEL_CLI_PATH || (process.platform === 'win32' ? join(process.env.APPDATA, 'npm/node_modules/vercel/dist/vc.js') : 'node_modules/vercel/dist/vc.js');
if (!existsSync(cli)) throw new Error('Set VERCEL_CLI_PATH to the installed Vercel vc.js entry point');
const flags = new Set(process.argv.slice(2));
if (flags.has('--google')) {
  process.loadEnvFile('.env');
  for (const key of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']) {
    if (!process.env[key]) throw new Error(`${key} is not configured locally`);
    add(key, process.env[key], true);
  }
}
if (flags.has('--session-secret')) add('NEXTAUTH_SECRET', randomBytes(48).toString('base64url'), true);
if (flags.has('--maintenance-secret')) add('CRON_SECRET', randomBytes(48).toString('base64url'), true);
if (flags.has('--defaults')) add('ALLOW_PUBLIC_REGISTRATION', 'false', false);
if (flags.has('--origin')) {
  const value = process.argv[process.argv.indexOf('--origin') + 1];
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Provide only the assigned public HTTPS origin');
  add('NEXTAUTH_URL', url.origin, false);
}
function add(name, value, sensitive) {
  const result = spawnSync(process.execPath, [cli, 'env', 'add', name, '--environment', 'production', '--project', 'procureflow-enterprise', sensitive ? '--sensitive' : '--no-sensitive', '--yes'],
    { input: value, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  if (result.status !== 0) throw new Error(`Could not add ${name}. It may already exist; no value or provider output was printed. Inspect the project's environment settings.`);
  console.log(`Configured ${name} for procureflow-enterprise Production (value hidden).`);
}
