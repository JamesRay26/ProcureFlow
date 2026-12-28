'use client';

import { Search, Send, Check, AlertTriangle, Minus, Plus as PlusIcon } from 'lucide-react';
import Link from 'next/link';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createRequestForClient } from '@/app/actions';

interface RequestItemOption {
  id: string;
  name: string;
  sku: string;
  stock?: number;
  threshold?: number;
  maxStock?: number;
  warehouse?: string;
}

export default function NewRequestClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  const [priority, setPriority] = useState('Medium');
  const [quantity, setQuantity] = useState<number | ''>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  
  const [items, setItems] = useState<RequestItemOption[]>([]);
  const [selectedItem, setSelectedItem] = useState<RequestItemOption | null>(null);

  useEffect(() => {
    fetch('/api/inventory').then(res => { if (!res.ok) throw new Error('Inventory unavailable'); return res.json(); })
      .then(data => setItems(data.items || [])).catch(() => setError('Inventory could not be loaded. Refresh this page to retry or sign in again.'));
  }, []);

  const filteredItems = items.filter(item => 
    item.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    item.sku.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedItem) {
      setError('Choose an item from the list.');
      document.getElementById('request-item')?.focus();
      return;
    }
    
    setLoading(true);
    setError('');
    
    try {
      const formData = new FormData(e.currentTarget);
      const result = await createRequestForClient(formData);
      if (!result.ok) { setError(result.error); setLoading(false); return; }
      // A committed request must leave the form even when a mobile-prefetched
      // App Router payload is stale after server-side revalidation.
      window.location.assign('/dashboard/requests');
    } catch {
      setError('The connection was interrupted. Check your requests before trying again.');
      setLoading(false);
    }
  };

  return (
    <>
      <div className="mb-6 flex items-center text-sm font-medium text-slate-600 dark:text-slate-400">
        <Link href="/dashboard" className="hover:text-blue-600 transition-colors">Dashboard</Link>
        <span className="mx-2">&gt;</span>
        <Link href="/dashboard/requests" className="hover:text-blue-600 transition-colors">Requests</Link>
        <span className="mx-2">&gt;</span>
        <span className="text-blue-600 dark:text-blue-400 font-bold">New Request</span>
      </div>

      <header className="mb-8">
        <h2 className="text-3xl font-extrabold text-slate-900 dark:text-white">New Restocking Request</h2>
        <p className="text-slate-600 font-medium mt-1 dark:text-slate-400">A Procurement Manager will review it before anything is ordered</p>
      </header>

      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
        {error && (
          <div role="alert" className="m-8 mb-0 p-4 bg-red-50 text-red-700 dark:text-red-400 rounded-xl text-sm font-bold border border-red-100">
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="p-4 sm:p-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-12 gap-y-10 mb-10">
            {/* Left Column */}
            <div className="space-y-8">
              {/* Item Name with Autocomplete */}
              <div className="relative">
                <label htmlFor="request-item" className="block text-sm font-bold text-slate-900 dark:text-slate-100 mb-2">Item Name</label>
                <div className="relative">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-600 dark:text-slate-400" />
                  <input 
                    type="text" 
                    id="request-item" role="combobox" aria-expanded={isDropdownOpen} aria-controls="request-item-options" aria-autocomplete="list"
                    onKeyDown={event => {
                      if (event.key === 'Escape') setIsDropdownOpen(false);
                      if (event.key === 'ArrowDown') { event.preventDefault(); document.getElementById('request-item-options')?.querySelector('button')?.focus(); }
                    }}
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setSelectedItem(null);
                      setIsDropdownOpen(true);
                    }}
                    onFocus={() => setIsDropdownOpen(true)}
                    placeholder="Search inventory items..."
                    className="w-full pl-11 pr-4 py-3 bg-white dark:bg-slate-900 border border-blue-500 rounded-xl text-sm text-slate-900 dark:text-slate-100 outline-none shadow-[0_0_0_3px_rgba(59,130,246,0.1)] transition-all"
                  />
                </div>
                
                {isDropdownOpen && filteredItems.length > 0 && (
                  <div id="request-item-options" role="listbox" aria-label="Inventory items" className="absolute z-10 w-full mt-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg overflow-hidden max-h-60 overflow-y-auto">
                    {filteredItems.map(item => (
                      <button type="button" role="option" aria-selected={selectedItem?.id === item.id}
                        key={item.id}
                        onClick={() => {
                          setSelectedItem(item);
                          setSearchQuery(item.name);
                          setIsDropdownOpen(false);
                        }}
                        className="w-full text-left p-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/50 flex items-center gap-3 border-b border-slate-100 dark:border-slate-700 last:border-0 transition-colors"
                      >
                        <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-slate-700 flex items-center justify-center shrink-0 text-blue-600 dark:text-blue-400">
                          <Check className={`w-4 h-4 ${selectedItem?.id === item.id ? 'opacity-100' : 'opacity-0'}`} />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{item.name}</p>
                          <p className="text-xs text-slate-600 dark:text-slate-400">SKU: {item.sku} &bull; Stock: {item.stock}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Quantity */}
              <div>
                <label htmlFor="request-quantity" className="block text-sm font-bold text-slate-900 dark:text-slate-100 mb-2">Quantity Needed</label>
                <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden bg-white dark:bg-slate-900 focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-blue-500 transition-all">
                  <button type="button" aria-label="Decrease quantity" onClick={() => setQuantity(Math.max(1, Number(quantity) - 1))} className="w-12 h-12 shrink-0 flex items-center justify-center bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors border-r border-slate-200 dark:border-slate-700">
                    <Minus className="w-4 h-4 font-bold" />
                  </button>
                  <input 
                    type="number" 
                    id="request-quantity" required min={1} max={1000000} step={1}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="0"
                    className="w-full min-w-0 flex-1 text-center py-3 font-bold text-slate-900 dark:text-slate-100 bg-transparent outline-none"
                  />
                  <button type="button" aria-label="Increase quantity" onClick={() => setQuantity(Number(quantity) + 1)} className="w-12 h-12 shrink-0 flex items-center justify-center bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors border-l border-slate-200 dark:border-slate-700">
                    <PlusIcon className="w-4 h-4 font-bold" />
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column */}
            <div className="space-y-8">
              {/* Priority Level */}
              <div>
                <p className="block text-sm font-bold text-slate-900 dark:text-slate-100 mb-2">Priority Level</p>
                <div role="group" aria-label="Priority level" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button type="button" aria-pressed={priority === 'Low'} onClick={() => setPriority('Low')} className={`flex items-center justify-between px-4 py-3 rounded-xl border transition-all ${priority === 'Low' ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-900/10' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300'}`}>
                    <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-emerald-500"></div><span className="text-sm font-bold text-slate-700 dark:text-slate-200">Low</span></div>
                    {priority === 'Low' && <Check className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
                  </button>
                  <button type="button" aria-pressed={priority === 'Medium'} onClick={() => setPriority('Medium')} className={`flex items-center justify-between px-4 py-3 rounded-xl border-2 transition-all ${priority === 'Medium' ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-900/10 shadow-[0_0_0_2px_rgba(59,130,246,0.2)]' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300'}`}>
                    <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-amber-500"></div><span className="text-sm font-bold text-slate-900 dark:text-slate-100">Medium</span></div>
                    {priority === 'Medium' && <div className="w-5 h-5 rounded-full bg-blue-600 flex items-center justify-center"><Check className="w-3 h-3 text-white" /></div>}
                  </button>
                  <button type="button" aria-pressed={priority === 'High'} onClick={() => setPriority('High')} className={`flex items-center justify-between px-4 py-3 rounded-xl border transition-all ${priority === 'High' ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-900/10' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300'}`}>
                    <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-red-500"></div><span className="text-sm font-bold text-slate-700 dark:text-slate-200">High</span></div>
                    {priority === 'High' && <Check className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
                  </button>
                </div>
              </div>

              {/* Justification */}
              <div>
                <label htmlFor="request-justification" className="block text-sm font-bold text-slate-900 dark:text-slate-100 mb-2">Justification</label>
                <textarea id="request-justification" name="justification" required maxLength={2000} rows={4} placeholder="Explain why this restock is necessary..." className="w-full px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-700 dark:text-slate-300 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all resize-none"></textarea>
              </div>

              {/* Alert Box */}
              {selectedItem && (
                <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 rounded-xl p-4 flex gap-4 items-start">
                  <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">{selectedItem.stock} units in stock</h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">Reorder level is {selectedItem.threshold} at {selectedItem.warehouse}.{selectedItem.maxStock !== undefined && selectedItem.stock !== undefined ? ` There is room for ${Math.max(0, selectedItem.maxStock - selectedItem.stock)} more.` : ''}</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          <input type="hidden" name="itemId" value={selectedItem?.id || ''} />
          <input type="hidden" name="quantity" value={quantity} />
          <input type="hidden" name="priority" value={priority} />

          <div className="flex items-center justify-between pt-6 border-t border-slate-200 dark:border-slate-700">
            <button type="button" onClick={() => router.push('/dashboard/requests')} className="text-sm font-bold text-slate-600 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 transition-colors">
              Cancel
            </button>
            <div className="flex items-center gap-4">
              <button type="submit" disabled={loading} className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold shadow-sm transition-colors disabled:opacity-50">
                <Send className="w-4 h-4" /> {loading ? 'Submitting...' : 'Submit Request'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </>
  );
}
