const missing = [];
for (const key of ['DATABASE_URL', 'DIRECT_URL', 'NEXTAUTH_SECRET', 'NEXTAUTH_URL', 'CRON_SECRET']) if (!process.env[key]) missing.push(key);
if (missing.length) throw new Error(`Missing production variables: ${missing.join(', ')}`);
if (process.env.NEXTAUTH_SECRET.length < 32) throw new Error('NEXTAUTH_SECRET must contain at least 32 random characters');
if (process.env.CRON_SECRET.length < 32) throw new Error('CRON_SECRET must contain at least 32 random characters');
if (!process.env.NEXTAUTH_URL.startsWith('https://')) throw new Error('NEXTAUTH_URL must be your exact public HTTPS origin');
if (new URL(process.env.NEXTAUTH_URL).pathname !== '/') throw new Error('NEXTAUTH_URL must be an origin without a path');
for (const key of ['DATABASE_URL', 'DIRECT_URL']) {
  const url = new URL(process.env[key]);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error(`${key} must use PostgreSQL`);
  if (!['require', 'verify-full', 'verify-ca'].includes(url.searchParams.get('sslmode'))) throw new Error(`${key} must require TLS`);
}
if (new URL(process.env.DIRECT_URL).hostname.includes('-pooler')) throw new Error('DIRECT_URL must use the direct, unpooled Neon endpoint');
if (process.env.ALLOW_PUBLIC_REGISTRATION === 'true') throw new Error('Public production must be invite-only; disable ALLOW_PUBLIC_REGISTRATION');
if (process.env.DEMO_MODE === 'true') throw new Error('DEMO_MODE must not be set in production');
if (!(process.env.SMTP_EMAIL && process.env.SMTP_PASSWORD) && !(process.env.RESEND_API_KEY && process.env.EMAIL_FROM)) throw new Error('Configure SMTP or Resend for invitations and password recovery');
if (!!process.env.GOOGLE_CLIENT_ID !== !!process.env.GOOGLE_CLIENT_SECRET) throw new Error('Set both Google OAuth variables or neither');
console.log('Production environment checks passed. No credentials were printed.');
