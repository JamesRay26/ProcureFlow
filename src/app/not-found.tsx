import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="min-h-[70vh] grid place-content-center text-center p-8">
      <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">404</p>
      <h1 className="text-3xl font-bold text-slate-900 dark:text-white mt-2">We could not find that page</h1>
      <p className="text-slate-600 dark:text-slate-400 mt-3 max-w-md">The link may be old, or the record may belong to a different workspace.</p>
      <div className="mt-6"><Link href="/dashboard" className="inline-block px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold">Go to the dashboard</Link></div>
    </main>
  );
}
