import Link from 'next/link';
import { ShieldAlert, ArrowLeft } from 'lucide-react';

/** Shown when a signed-in role opens a page it is not permitted to use. */
export default function AccessRestricted({ title, message, backHref = '/dashboard', backLabel = 'Return to dashboard' }: {
  title: string; message: string; backHref?: string; backLabel?: string;
}) {
  return (
    <div className="max-w-xl mx-auto mt-12 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm p-8 text-center">
      <div className="w-14 h-14 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-400 flex items-center justify-center mx-auto mb-5">
        <ShieldAlert className="w-7 h-7" aria-hidden="true" />
      </div>
      <p className="text-sm font-semibold text-red-700 dark:text-red-400 mb-2">Access restricted (403)</p>
      <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-3">{title}</h2>
      <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed mb-6">{message}</p>
      <Link href={backHref} className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg text-sm transition-colors">
        <ArrowLeft className="w-4 h-4" aria-hidden="true" /> {backLabel}
      </Link>
    </div>
  );
}
