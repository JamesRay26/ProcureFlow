'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

export default function DashboardShell({ sidebar, children }: { sidebar: React.ReactNode; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null); const [open, setOpen] = useState(false); const path = usePathname();
  useEffect(() => { dialog.current?.close(); setOpen(false); }, [path]);
  return <div className="min-h-screen bg-slate-50 dark:bg-slate-900 flex font-sans">
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:z-[100] focus:p-3 focus:bg-white focus:text-blue-700">Skip to content</a>
    <div className="hidden md:flex w-60 shrink-0 sticky top-0 h-screen overflow-y-auto">{sidebar}</div>
    <button type="button" aria-label="Open workspace navigation" aria-expanded={open} aria-controls="mobile-navigation" className="md:hidden fixed z-40 top-3 left-3 p-2 border rounded-lg bg-white text-slate-900" onClick={() => { dialog.current?.showModal(); setOpen(true); }}>Menu</button>
    <dialog id="mobile-navigation" ref={dialog} aria-label="Workspace navigation" onClose={() => setOpen(false)} className="fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none w-72 max-w-[90vw] p-0 border-0 bg-white dark:bg-slate-950 backdrop:bg-black/50">
      <button type="button" autoFocus onClick={() => dialog.current?.close()} className="m-3 p-2 border rounded text-slate-900 dark:text-white">Close navigation</button>
      <div onClick={event => { if ((event.target as HTMLElement).closest('a')) dialog.current?.close(); }}>{sidebar}</div>
    </dialog>
    {children}
  </div>;
}
