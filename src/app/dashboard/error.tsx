'use client';

import { useEffect } from 'react';
import { AlertTriangle, RefreshCcw } from 'lucide-react';

export default function ErrorBoundary({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error('Dashboard error', error.digest || error.name); }, [error]);
  return (
    <div role="alert" className="flex flex-col items-center justify-center min-h-[400px] bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-8 text-center">
      <div className="w-14 h-14 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-400 flex items-center justify-center rounded-2xl mb-5">
        <AlertTriangle className="w-7 h-7" aria-hidden="true" />
      </div>
      <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">This page could not load</h2>
      <p className="text-slate-600 dark:text-slate-300 mb-6 max-w-md">Your saved records are not affected. Try again, and contact your administrator if it keeps happening.</p>
      {error.digest && <p className="text-xs font-mono text-slate-600 dark:text-slate-400 mb-6">Reference: {error.digest}</p>}
      <button onClick={() => reset()} className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold">
        <RefreshCcw className="w-4 h-4" aria-hidden="true" /> Try again
      </button>
    </div>
  );
}
