'use client';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';

function RefreshSession() {
  const search = useSearchParams(); const returnTo = search.get('returnTo') || '/dashboard';
  const [message, setMessage] = useState('Renewing your session…');
  useEffect(() => {
    let active = true;
    async function renew() {
      try {
        for (let retry = 0; retry < 4; retry++) {
          const response = await fetch('/api/auth/refresh', { method: 'POST', body: new URLSearchParams({ returnTo }) });
          if (!active) return;
          if (response.status === 409) { await new Promise(resolve => setTimeout(resolve, 500)); continue; }
          if (!response.ok) { window.location.replace('/?error=session_expired'); return; }
          const result: { redirect: string } = await response.json(); window.location.replace(result.redirect); return;
        }
        setMessage('Another tab is renewing your session. Reload this page to retry.');
      } catch { if (active) setMessage('Connection failed. Reload to retry, or sign in again.'); }
    }
    void renew(); return () => { active = false; };
  }, [returnTo]);
  return <main className="min-h-screen grid place-content-center p-8"><h1 className="text-2xl font-bold mb-4">Session renewal</h1><p role="status">{message}</p><Link href="/" className="underline mt-4">Return to sign in</Link></main>;
}
export default function Page() { return <Suspense fallback={<p>Loading…</p>}><RefreshSession /></Suspense>; }
