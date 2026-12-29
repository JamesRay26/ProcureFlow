'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { allocateInventoryForClient } from '@/app/actions';

export default function AllocateStockForm({ items }: { items: { id: string; name: string; stock: number }[] }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState<{ key: string; itemId: string; quantity: number } | null>(null);
  return <section className="mb-8 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm">
    <h2 className="font-extrabold text-slate-900 dark:text-white">Allocate stock</h2>
    <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5 mb-4">Issue units out of the warehouse. Two people allocating at once can never take more than is available.</p>
    <form className="flex flex-wrap gap-3" onSubmit={async event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const itemId = String(form.get('itemId')); const quantity = Number(form.get('quantity'));
      const key = attempt?.itemId === itemId && attempt.quantity === quantity ? attempt.key : crypto.randomUUID();
      setAttempt({ key, itemId, quantity }); setPending(true); setMessage('');
      try {
        const result = await allocateInventoryForClient({ itemId, quantity, idempotencyKey: key });
        if (!result.ok) throw new Error(result.error);
        setMessage(`Allocation recorded. Reference ${result.data.allocationId.slice(0, 8).toUpperCase()}.`); setAttempt(null); router.refresh();
      } catch (error) { setMessage(error instanceof Error ? error.message : 'Allocation failed. Retry with the same values.'); }
      finally { setPending(false); }
    }}>
      <select required name="itemId" aria-label="Item to allocate" className="border border-slate-300 dark:border-slate-600 px-3 py-2.5 rounded-lg text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 max-w-full">
        {items.map(item => <option key={item.id} value={item.id}>{item.name} ({item.stock} available)</option>)}
      </select>
      <input required type="number" name="quantity" min={1} max={1000000} step={1} aria-label="Allocation quantity" placeholder="Quantity" className="border border-slate-300 dark:border-slate-600 px-3 py-2.5 rounded-lg text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 max-w-full" />
      <button disabled={pending} className="bg-blue-600 disabled:opacity-50 text-white text-sm font-bold rounded-lg px-5 py-2.5">{pending ? 'Allocating…' : 'Allocate stock'}</button>
    </form>
    <p role="status" className="text-sm mt-2">{message}</p>
  </section>;
}
