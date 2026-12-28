'use client';
import Link from 'next/link';
import { useState } from 'react';

export default function PasswordRecoveryForm({ token }: { token?: string }) {
  const [message, setMessage] = useState(''); const [pending, setPending] = useState(false); const [success, setSuccess] = useState(false);
  const reset = token !== undefined;
  return <main className="min-h-screen bg-slate-50 flex justify-center items-center p-6 text-slate-900">
    <section className="w-full max-w-md bg-white p-8 rounded-2xl border shadow-sm">
      <h1 className="text-2xl font-bold mb-3">{reset ? 'Choose a new password' : 'Recover your account'}</h1>
      <p className="text-sm text-slate-600 mb-6">{reset ? 'This link is single-use and expires after one hour.' : 'We will email a recovery link if this address has an account.'}</p>
      {!success && <form className="space-y-4" onSubmit={async event => {
        event.preventDefault(); const body = new FormData(event.currentTarget); setPending(true); setMessage('');
        try {
          const response = await fetch(reset ? '/api/auth/reset-password' : '/api/auth/forgot-password', { method: 'POST', body });
          const result: { message?: string; error?: string } = await response.json(); setMessage(result.message || result.error || 'Request failed.');
          if (response.ok) setSuccess(true);
        } catch { setMessage('Connection failed. Please try again.'); } finally { setPending(false); }
      }}>
        {reset ? <>
          <input type="hidden" name="token" value={token} />
          <label htmlFor="new-password" className="block text-sm font-semibold">New password</label>
          <input id="new-password" name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password" className="w-full border rounded-lg p-3" />
          <label htmlFor="confirm-password" className="block text-sm font-semibold">Confirm password</label>
          <input id="confirm-password" name="confirmPassword" type="password" required minLength={12} maxLength={72} autoComplete="new-password" className="w-full border rounded-lg p-3" />
        </> : <>
          <label htmlFor="recovery-email" className="block text-sm font-semibold">Email address</label>
          <input id="recovery-email" type="email" name="email" required autoComplete="email" className="w-full border rounded-lg p-3" />
        </>}
        <button disabled={pending} className="w-full rounded-lg bg-blue-600 text-white p-3 disabled:opacity-50">{pending ? 'Submitting…' : reset ? 'Reset password' : 'Send recovery link'}</button>
      </form>}
      <p role="status" className="mt-4 text-sm">{message}</p>
      <Link href="/" className="inline-block mt-6 underline text-blue-700">Back to sign in</Link>
    </section>
  </main>;
}
