import AuthPortal from '@/app/_components/AuthPortal';
export const dynamic = 'force-dynamic';

// Sample sign-ins appear only for "npm run demo" on this computer, never on a public address.
function demoEnabled() {
  if (process.env.DEMO_MODE !== 'true' || process.env.VERCEL) return false;
  try { return ['localhost', '127.0.0.1'].includes(new URL(process.env.NEXTAUTH_URL || '').hostname); } catch { return false; }
}
export default function Page() {
  return <AuthPortal googleEnabled={!!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)} demoEnabled={demoEnabled()} registrationEnabled={process.env.ALLOW_PUBLIC_REGISTRATION === 'true'} />;
}
