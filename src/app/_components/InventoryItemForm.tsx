'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Save } from 'lucide-react';
import { createInventoryItemForClient, updateInventoryItemForClient } from '@/app/actions';

export interface EditableItem {
  id: string; name: string; sku: string; category: string; stock: number; maxStock: number; threshold: number; warehouse: string; unitCost: number | null;
}

const input = 'w-full px-4 py-3 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20';
const label = 'block text-sm font-bold text-slate-900 dark:text-slate-100 mb-2';

export default function InventoryItemForm({ item, categories, warehouses }: { item?: EditableItem; categories: string[]; warehouses: string[] }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [stock, setStock] = useState(String(item?.stock ?? 0));
  const stockChanged = !!item && Number(stock) !== item.stock;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true); setError('');
    try {
      const result = item ? await updateInventoryItemForClient(item.id, form) : await createInventoryItemForClient(form);
      if (!result.ok) { setError(result.error); return; }
      router.push('/dashboard/inventory'); router.refresh();
    } catch {
      setError('The connection was interrupted. Check the inventory list before trying again.');
    } finally { setSaving(false); }
  };

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-6 text-sm font-medium text-slate-600 dark:text-slate-400">
        <Link href="/dashboard/inventory" className="hover:text-blue-700 hover:underline">Inventory</Link>
        <span className="mx-2" aria-hidden="true">/</span>
        <span aria-current="page" className="text-slate-900 dark:text-white">{item ? item.sku : 'New item'}</span>
      </nav>
      <header className="mb-8">
        <h2 className="text-3xl font-extrabold text-slate-900 dark:text-white">{item ? 'Edit inventory item' : 'Add inventory item'}</h2>
        <p className="text-slate-600 mt-1 dark:text-slate-400">{item ? 'Every change is recorded in the audit trail.' : 'Register a product so your team can request and track it.'}</p>
      </header>

      <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm p-5 sm:p-8 max-w-3xl">
        {error && <div role="alert" className="mb-6 p-4 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 rounded-xl text-sm font-semibold border border-red-200 dark:border-red-900">{error}</div>}
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label htmlFor="item-name" className={label}>Item name</label>
              <input id="item-name" required maxLength={100} name="name" defaultValue={item?.name} className={input} placeholder="Ergonomic office chair" />
            </div>
            <div>
              <label htmlFor="item-sku" className={label}>SKU</label>
              <input id="item-sku" required maxLength={50} name="sku" defaultValue={item?.sku} readOnly={!!item} aria-describedby={item ? 'item-sku-help' : undefined} className={`${input} ${item ? 'opacity-70' : ''}`} placeholder="FUR-CHR-001" />
              {item && <p id="item-sku-help" className="text-xs text-slate-600 dark:text-slate-400 mt-1.5">The SKU cannot change after an item is created.</p>}
            </div>
            <div>
              <label htmlFor="item-category" className={label}>Category</label>
              <input id="item-category" required maxLength={50} name="category" list="item-categories" defaultValue={item?.category} className={input} placeholder="Choose or type a category" />
              <datalist id="item-categories">{categories.map(value => <option key={value} value={value} />)}</datalist>
            </div>
            <div>
              <label htmlFor="item-warehouse" className={label}>Warehouse</label>
              <input id="item-warehouse" required maxLength={150} name="warehouse" list="item-warehouses" defaultValue={item?.warehouse} className={input} placeholder="Choose or type a warehouse" />
              <datalist id="item-warehouses">{warehouses.map(value => <option key={value} value={value} />)}</datalist>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label htmlFor="item-stock" className={label}>{item ? 'Stock on hand' : 'Opening stock'}</label>
              <input id="item-stock" required type="number" step={1} min={0} name="stock" value={stock} onChange={event => setStock(event.target.value)} className={input} />
              {item && <input type="hidden" name="originalStock" value={item.stock} />}
            </div>
            <div>
              <label htmlFor="item-max" className={label}>Maximum capacity</label>
              <input id="item-max" required type="number" step={1} min={1} name="maxStock" defaultValue={item?.maxStock ?? 100} className={input} />
            </div>
            <div>
              <label htmlFor="item-threshold" className={label}>Reorder level</label>
              <input id="item-threshold" required type="number" step={1} min={0} name="threshold" defaultValue={item?.threshold ?? 10} className={input} />
            </div>
            <div>
              <label htmlFor="item-cost" className={label}>Unit cost in PHP (optional)</label>
              <input id="item-cost" type="number" step="0.01" min={0} name="unitCost" defaultValue={item?.unitCost ?? ''} aria-describedby="item-cost-help" className={input} />
              <p id="item-cost-help" className="text-xs text-slate-600 dark:text-slate-400 mt-1.5">Used to show managers the estimated cost of a request.</p>
            </div>
          </div>
          {stockChanged && (
            <div>
              <label htmlFor="item-reason" className={label}>Reason for the stock adjustment</label>
              <input id="item-reason" required maxLength={300} name="stockReason" className={input} placeholder="Cycle count on 16 December found 2 damaged units" />
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-4 mt-8 pt-6 border-t border-slate-200 dark:border-slate-700">
          <Link href="/dashboard/inventory" className="text-sm font-bold text-slate-600 dark:text-slate-300 hover:underline">Cancel</Link>
          <button type="submit" disabled={saving} className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold transition-colors disabled:opacity-50">
            <Save className="w-4 h-4" aria-hidden="true" /> {saving ? 'Saving…' : item ? 'Save changes' : 'Add item'}
          </button>
        </div>
      </form>
    </>
  );
}
