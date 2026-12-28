'use client';
import { csvCell } from '@/lib/audit-query';

import { useState, useMemo, useRef, useEffect, useTransition } from 'react';
import Link from 'next/link';
import { 
  Package, 
  CheckCircle2, 
  AlertTriangle, 
  Search, 
  ChevronDown, 
  ChevronLeft, 
  ChevronRight, 
  Plus, 
  Download,
  Check,
  Pencil,
  Sparkles,
  Zap,
  Clock,
  ArrowRight
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { autoRestockItemForClient, autoRestockAllLowStockForClient } from '@/app/actions';
import { formatPeso } from '@/lib/format';
import ReadOnlyBadge from '@/app/_components/ReadOnlyBadge';

export interface InventoryItemData {
  id: string; // SKU
  dbId: string;
  name: string;
  category: string;
  stock: number;
  stockMax: number;
  threshold: number;
  warehouse: string;
  unitCost: number | null;
  status: string; // 'In Stock' | 'Low Stock' | 'Out of Stock'
  pendingRequest?: {
    id: string;
    quantity: number;
    status: string; // PENDING, RETURNED or APPROVED (on the way)
  } | null;
}

interface InventoryClientProps {
  initialItems: InventoryItemData[];
  userRole?: string;
}

const requestState = (status: string) => status === 'PENDING' ? 'Awaiting approval' : status === 'RETURNED' ? 'Needs correction' : 'On the way';

export default function InventoryClient({ initialItems, userRole = 'WAREHOUSE_STAFF' }: InventoryClientProps) {
  const items = initialItems;
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'In Stock' | 'Low Stock' | 'Out of Stock'>('All');
  const [selectedWarehouse, setSelectedWarehouse] = useState('All Warehouses');
  const [selectedCategory, setSelectedCategory] = useState('All Categories');
  const [currentPage, setCurrentPage] = useState(1);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [restockNotice, setRestockNotice] = useState<{ message: string; ok: boolean } | null>(null);
  const router = useRouter();
  const canEdit = userRole === 'ADMIN' || userRole === 'PROCUREMENT_MANAGER';
  const [isPending, startTransition] = useTransition();

  const searchInputRef = useRef<HTMLInputElement>(null);
  const itemsPerPage = 8;

  // Keyboard shortcut: '/' focuses search input
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' && 
        document.activeElement !== searchInputRef.current && 
        !(document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Extract unique warehouses and categories
  const warehouses = useMemo(() => {
    const set = new Set<string>();
    items.forEach(i => { if (i.warehouse) set.add(i.warehouse); });
    return ['All Warehouses', ...Array.from(set)];
  }, [items]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach(i => { if (i.category) set.add(i.category); });
    return ['All Categories', ...Array.from(set)];
  }, [items]);

  // Overall counts
  const totalItemsCount = items.length;
  const inStockCount = items.filter(i => i.status === 'In Stock').length;
  const lowStockCount = items.filter(i => i.status === 'Low Stock').length;
  const outOfStockCount = items.filter(i => i.status === 'Out of Stock').length;

  const lowStockItems = useMemo(() => {
    return items.filter(i => i.status === 'Low Stock' || i.status === 'Out of Stock');
  }, [items]);

  const unrequestedItems = useMemo(() => {
    return lowStockItems.filter(i => !i.pendingRequest);
  }, [lowStockItems]);

  const pendingCount = lowStockItems.length - unrequestedItems.length;

  // Filter items dynamically
  const filteredItems = useMemo(() => {
    return items.filter(item => {
      if (statusFilter !== 'All' && item.status !== statusFilter) {
        return false;
      }
      if (selectedWarehouse !== 'All Warehouses' && item.warehouse !== selectedWarehouse) {
        return false;
      }
      if (selectedCategory !== 'All Categories' && item.category !== selectedCategory) {
        return false;
      }
      if (searchQuery.trim() !== '') {
        const query = searchQuery.toLowerCase();
        const matchesName = item.name.toLowerCase().includes(query);
        const matchesSku = item.id.toLowerCase().includes(query);
        const matchesCat = item.category.toLowerCase().includes(query);
        const matchesWh = item.warehouse.toLowerCase().includes(query);
        if (!matchesName && !matchesSku && !matchesCat && !matchesWh) {
          return false;
        }
      }
      return true;
    });
  }, [items, statusFilter, selectedWarehouse, selectedCategory, searchQuery]);

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / itemsPerPage));
  const paginatedItems = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredItems.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredItems, currentPage, itemsPerPage]);

  // 1-Click Auto Restock single item
  const handleAutoRestock = (dbId: string) => {
    if (userRole === 'AUDITOR') return;
    setRestockNotice(null);
    startTransition(async () => {
      try {
        const result = await autoRestockItemForClient(dbId);
        setRestockNotice(result.ok
          ? { ok: true, message: `Requested ${result.data.quantity} units of ${result.data.itemName}. A manager needs to approve it.` }
          : { ok: false, message: result.error });
        router.refresh();
      } catch {
        setRestockNotice({ ok: false, message: 'The connection was interrupted. Refresh to see whether the request was created.' });
      }
    });
  };

  // Batch Auto Restock all low stock items
  const handleBatchAutoRestock = () => {
    if (userRole === 'AUDITOR') return;
    setRestockNotice(null);
    startTransition(async () => {
      try {
        const result = await autoRestockAllLowStockForClient();
        setRestockNotice(result.ok ? { ok: true, message: result.data.message } : { ok: false, message: result.error });
        router.refresh();
      } catch {
        setRestockNotice({ ok: false, message: 'The connection was interrupted. Refresh to see which requests were created.' });
      }
    });
  };

  // Export CSV handler
  const handleExportCSV = () => {
    const headers = ['Item SKU', 'Item Name', 'Category', 'Current Stock', 'Max Stock', 'Reorder Level', 'Unit Cost (PHP)', 'Warehouse', 'Status', 'Open Request'];
    const rows = filteredItems.map(item => [
      csvCell(item.id),
      csvCell(item.name),
      csvCell(item.category),
      item.stock,
      item.stockMax,
      item.threshold,
      item.unitCost ?? '',
      csvCell(item.warehouse),
      `"${item.status}"`,
      item.pendingRequest ? `"${requestState(item.pendingRequest.status)} (+${item.pendingRequest.quantity} units)"` : '"None"'
    ]);

    const csvContent = [headers.join(','), ...rows.map(e => e.join(','))].join('\r\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const dateStr = new Date().toISOString().split('T')[0];
    link.download = `procureflow_inventory_${statusFilter.toLowerCase().replace(/\s+/g, '_')}_${dateStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setExportNotice(`Exported ${filteredItems.length} item${filteredItems.length === 1 ? '' : 's'}.`);
    setTimeout(() => setExportNotice(null), 3500);
  };

  return (
    <>
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-8 gap-4">
        <div>
          <h2 className="text-3xl font-extrabold text-slate-900 dark:text-white">Inventory Overview</h2>
          <p className="text-slate-600 font-medium mt-1 dark:text-slate-400">Stock levels and restocking across every warehouse</p>
        </div>
        <div className="flex items-center gap-3">
          <button 
            type="button"
            onClick={handleExportCSV}
            disabled={filteredItems.length === 0}
            className="flex items-center gap-2 px-5 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl font-bold shadow-sm transition-all hover:border-slate-300 active:scale-95"
          >
            <Download className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Export CSV
          </button>
          {userRole === 'AUDITOR' ? (
            <ReadOnlyBadge />
          ) : (
            <Link 
              href="/dashboard/inventory/new" 
              className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-md shadow-blue-500/20 transition-all hover:-translate-y-0.5 active:translate-y-0"
            >
              <Plus className="w-5 h-5" /> Add Item
            </Link>
          )}
        </div>
      </div>

      {/* Export notification toast */}
      {exportNotice && (
        <div className="mb-6 p-4 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-xl flex items-center justify-between text-sm font-bold shadow-sm animate-in fade-in">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            {exportNotice}
          </div>
          <button onClick={() => setExportNotice(null)} className="text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 text-xs font-bold">Dismiss</button>
        </div>
      )}

      {/* Restock notification toast */}
      {restockNotice && (
        <div role={restockNotice.ok ? 'status' : 'alert'} className={`mb-6 p-4 border rounded-xl flex items-center justify-between gap-4 text-sm font-semibold ${restockNotice.ok ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300' : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'}`}>
          <span>{restockNotice.message}</span>
          <button onClick={() => setRestockNotice(null)} className="text-xs font-bold underline shrink-0">Dismiss</button>
        </div>
      )}

      {/* Automated Restock Quick Action Banner (When low stock items exist) */}
      {(lowStockCount > 0 || outOfStockCount > 0) && userRole !== 'AUDITOR' && (
        <div className="mb-8 p-5 bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/30 dark:to-orange-950/30 border border-amber-200 dark:border-amber-800/60 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Zap className="w-5 h-5 fill-current" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                {unrequestedItems.length > 0
                  ? `${unrequestedItems.length} low-stock ${unrequestedItems.length === 1 ? 'item has' : 'items have'} no open request`
                  : 'Every low-stock item already has an open request'}
              </h4>
              <p className="text-xs text-amber-900 dark:text-amber-300 mt-0.5">
                {unrequestedItems.length > 0
                  ? `Create requests that refill each one to capacity. ${pendingCount ? `${pendingCount} other low-stock ${pendingCount === 1 ? 'item is' : 'items are'} already in progress.` : ''}`
                  : 'Stock increases when each approved shipment is received.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            {unrequestedItems.length > 0 ? (
              <button
                type="button"
                disabled={isPending}
                onClick={handleBatchAutoRestock}
                className="w-full sm:w-auto px-5 py-2.5 bg-amber-700 hover:bg-amber-800 text-white font-bold text-xs rounded-xl shadow-sm transition-all hover:shadow active:scale-95 flex items-center justify-center gap-2 shrink-0 disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                {isPending ? 'Creating requests…' : `Request ${unrequestedItems.length} ${unrequestedItems.length === 1 ? 'item' : 'items'}`}
              </button>
            ) : (
              <Link
                href={userRole === 'PROCUREMENT_MANAGER' || userRole === 'ADMIN' ? '/dashboard/approvals' : '/dashboard/requests'}
                className="w-full sm:w-auto px-5 py-2.5 bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 shrink-0"
              >
                {userRole === 'PROCUREMENT_MANAGER' || userRole === 'ADMIN' ? 'Open approval queue' : 'View requests'}
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6 mb-8">
        {/* Total Items */}
        <button type="button" aria-pressed={statusFilter === 'All'}
          onClick={() => { setStatusFilter('All'); setCurrentPage(1); }}
          className={`text-left p-6 rounded-2xl shadow-sm border border-l-4 border-l-blue-600 flex justify-between items-center cursor-pointer transition-all hover:shadow-md ${
            statusFilter === 'All' ? 'bg-blue-50/40 dark:bg-blue-950/20 border-blue-200' : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
          }`}
        >
          <div>
            <p className="text-sm font-bold text-slate-600 dark:text-slate-400 mb-1">Total Items</p>
            <h3 className="text-3xl font-extrabold text-slate-900 dark:text-white">{totalItemsCount}</h3>
          </div>
          <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400">
            <Package className="w-6 h-6" />
          </div>
        </button>

        {/* In Stock */}
        <button type="button" aria-pressed={statusFilter === 'In Stock'}
          onClick={() => { setStatusFilter('In Stock'); setCurrentPage(1); }}
          className={`text-left p-6 rounded-2xl shadow-sm border border-l-4 border-l-emerald-500 flex justify-between items-center cursor-pointer transition-all hover:shadow-md ${
            statusFilter === 'In Stock' ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200' : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
          }`}
        >
          <div>
            <p className="text-sm font-bold text-slate-600 dark:text-slate-400 mb-1">In Stock</p>
            <h3 className="text-3xl font-extrabold text-emerald-700 dark:text-emerald-400">{inStockCount}</h3>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </button>

        {/* Low stock */}
        <button type="button" aria-pressed={statusFilter === 'Low Stock'}
          onClick={() => { setStatusFilter('Low Stock'); setCurrentPage(1); }}
          className={`text-left p-6 rounded-2xl shadow-sm border border-l-4 border-l-amber-500 flex justify-between items-center cursor-pointer transition-all hover:shadow-md ${
            statusFilter === 'Low Stock' ? 'bg-amber-50/40 dark:bg-amber-950/20 border-amber-200' : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
          }`}
        >
          <div>
            <p className="text-sm font-bold text-slate-600 dark:text-slate-400 mb-1">Low stock</p>
            <h3 className="text-3xl font-extrabold text-amber-700 dark:text-amber-400">{lowStockCount}</h3>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-900/30 flex items-center justify-center text-amber-700 dark:text-amber-400">
            <AlertTriangle className="w-6 h-6" />
          </div>
        </button>

        {/* Out of Stock */}
        <button type="button" aria-pressed={statusFilter === 'Out of Stock'}
          onClick={() => { setStatusFilter('Out of Stock'); setCurrentPage(1); }}
          className={`text-left p-6 rounded-2xl shadow-sm border border-l-4 border-l-red-500 flex justify-between items-center cursor-pointer transition-all hover:shadow-md ${
            statusFilter === 'Out of Stock' ? 'bg-red-50/40 dark:bg-red-950/20 border-red-200' : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
          }`}
        >
          <div>
            <p className="text-sm font-bold text-slate-600 dark:text-slate-400 mb-1">Out of Stock</p>
            <h3 className="text-3xl font-extrabold text-red-700 dark:text-red-400">{outOfStockCount}</h3>
          </div>
          <div className="w-12 h-12 rounded-xl bg-red-50 dark:bg-red-900/30 flex items-center justify-center text-red-700 dark:text-red-400">
            <AlertTriangle className="w-6 h-6" />
          </div>
        </button>
      </div>

      {/* Main Table Card */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden mb-8">
        {/* Filters Bar */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-700 flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-50/50 dark:bg-slate-800/50">
          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            {/* Search Input with Keyboard Shortcut hint */}
            <div className="relative w-full md:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600 dark:text-slate-400" />
              <input 
                ref={searchInputRef}
                type="text" 
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                aria-label="Search inventory"
                placeholder="Search items, SKU, category" 
                className="w-full pl-9 pr-10 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-mono font-bold text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded pointer-events-none">
                /
              </span>
            </div>

            {/* Warehouse Dropdown */}
            <div className="relative">
              <select 
                value={selectedWarehouse}
                onChange={(e) => { setSelectedWarehouse(e.target.value); setCurrentPage(1); }}
                aria-label="Filter by warehouse"
                className="pl-4 pr-10 py-2.5 appearance-none bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-slate-700 dark:text-slate-300 outline-none cursor-pointer focus:ring-2 focus:ring-blue-500/20"
              >
                {warehouses.map(wh => (
                  <option key={wh} value={wh}>{wh}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600 dark:text-slate-400 pointer-events-none" />
            </div>

            {/* Category Dropdown */}
            <div className="relative">
              <select 
                value={selectedCategory}
                onChange={(e) => { setSelectedCategory(e.target.value); setCurrentPage(1); }}
                aria-label="Filter by category"
                className="pl-4 pr-10 py-2.5 appearance-none bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-slate-700 dark:text-slate-300 outline-none cursor-pointer focus:ring-2 focus:ring-blue-500/20"
              >
                {categories.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600 dark:text-slate-400 pointer-events-none" />
            </div>
          </div>
          
          {/* Status Segmented Buttons */}
          <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-1 w-full md:w-auto overflow-x-auto shadow-sm">
            {(['All', 'In Stock', 'Low Stock', 'Out of Stock'] as const).map((tab) => {
              const isActive = statusFilter === tab;
              return (
                <button 
                  key={tab}
                  type="button"
                  onClick={() => {
                    setStatusFilter(tab);
                    setCurrentPage(1);
                  }}
                  className={`px-4 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap transition-all ${
                    isActive 
                      ? 'bg-blue-600 text-white shadow-sm' 
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>
        </div>

        {/* Data Table */}
        <div className="overflow-x-auto">
          {filteredItems.length === 0 ? (
            <div className="p-12 text-center text-slate-600 dark:text-slate-400">
              <Package className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-400 mb-3" />
              <p className="font-bold text-slate-700 dark:text-slate-300">No inventory items match your current filter.</p>
              <button 
                onClick={() => { setStatusFilter('All'); setSearchQuery(''); setSelectedWarehouse('All Warehouses'); setSelectedCategory('All Categories'); }}
                className="mt-3 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Reset all filters
              </button>
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[900px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                  <th className="px-4 py-4 text-xs font-bold text-slate-900 dark:text-slate-100">Item SKU</th>
                  <th className="px-4 py-4 text-xs font-bold text-slate-900 dark:text-slate-100">Item Name</th>
                  <th className="px-4 py-4 text-xs font-bold text-slate-900 dark:text-slate-100">Current Stock</th>
                  <th className="px-4 py-4 text-xs font-bold text-slate-900 dark:text-slate-100">Reorder level</th>
                  <th className="px-4 py-4 text-xs font-bold text-slate-900 dark:text-slate-100 text-right">Unit cost</th>
                  <th className="px-4 py-4 text-xs font-bold text-slate-900 dark:text-slate-100">Status</th>
                  <th className="px-4 py-4 text-xs font-bold text-slate-900 dark:text-slate-100 text-right">Restocking</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50 bg-white dark:bg-slate-800">
                {paginatedItems.map((item, i) => (
                  <tr key={item.dbId || i} className={`
                    transition-colors
                    ${item.status === 'Low Stock' ? 'bg-amber-50/40 dark:bg-amber-950/10 hover:bg-amber-100/50 dark:hover:bg-amber-950/20' : 
                      item.status === 'Out of Stock' ? 'bg-red-50/40 dark:bg-red-950/10 hover:bg-red-100/50 dark:hover:bg-red-950/20' : 
                      'hover:bg-slate-50/60 dark:hover:bg-slate-800/50'}
                  `}>
                    <td className="px-4 py-4 text-xs font-bold text-slate-600 dark:text-slate-400 font-mono whitespace-nowrap">{item.id}</td>
                    <td className="px-4 py-4 text-sm font-bold text-slate-900 dark:text-slate-100 min-w-[240px]">{canEdit ? <Link href={`/dashboard/inventory/${item.dbId}`} aria-label={`Edit ${item.name}`} className="group inline-flex items-center gap-2 hover:text-blue-700 dark:hover:text-blue-400 hover:underline">{item.name}<Pencil className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400 shrink-0" aria-hidden="true" /></Link> : item.name}
                      <span className="block text-xs font-normal text-slate-600 dark:text-slate-400 mt-0.5">{item.category}, {item.warehouse}</span>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex flex-col gap-1.5 w-28">
                        <span className={`text-xs font-bold ${
                          item.status === 'Out of Stock' ? 'text-red-700 dark:text-red-400 font-extrabold' :
                          item.status === 'Low Stock' ? 'text-amber-700 dark:text-amber-400' :
                          'text-slate-900 dark:text-slate-100'
                        }`}>
                          {item.stock} / {item.stockMax} units
                        </span>
                        <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                          <div 
                            className={`h-full rounded-full transition-all duration-300 ${
                              item.status === 'Out of Stock' ? 'bg-red-500' :
                              item.status === 'Low Stock' ? 'bg-amber-500' :
                              'bg-emerald-500'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(3, (item.stock / Math.max(1, item.stockMax)) * 100))}%` }}
                          ></div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-sm text-slate-600 dark:text-slate-400 font-medium">{item.threshold}</td>
                    <td className="px-4 py-4 text-sm text-slate-900 dark:text-slate-300 text-right whitespace-nowrap">{item.unitCost === null ? <span className="text-slate-600 dark:text-slate-400">Not set</span> : formatPeso(item.unitCost)}</td>
                    <td className="px-4 py-4">
                      <span className={`inline-flex whitespace-nowrap px-3 py-1 rounded-full text-xs font-bold border ${
                        item.status === 'In Stock' ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800' :
                        item.status === 'Low Stock' ? 'bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800' :
                        'bg-red-50 text-red-700 border-red-300 dark:bg-red-950/30 dark:text-red-400 dark:border-red-800'
                      }`}>
                        {item.status}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-right">
                      {item.pendingRequest ? (
                        <Link
                          href={`/dashboard/requests/${item.pendingRequest.id}`}
                          className="inline-flex whitespace-nowrap items-center gap-1.5 px-3 py-1.5 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-lg text-xs font-bold hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors shadow-sm"
                        >
                          <Clock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                          <span>{requestState(item.pendingRequest.status)} (+{item.pendingRequest.quantity})</span>
                        </Link>
                      ) : userRole !== 'AUDITOR' && (item.status === 'Low Stock' || item.status === 'Out of Stock') ? (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleAutoRestock(item.dbId)}
                          className="inline-flex whitespace-nowrap items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition-all shadow-sm active:scale-95 disabled:opacity-50"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          Request {item.stockMax - item.stock}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-600 dark:text-slate-400">{item.status === 'In Stock' ? 'Not needed' : 'No open request'}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        
        {/* Pagination Footer */}
        {filteredItems.length > 0 && (
          <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-700 flex justify-between items-center bg-white dark:bg-slate-800">
            <p className="text-sm text-slate-600 dark:text-slate-400 font-medium">
              Showing <span className="font-bold text-slate-900 dark:text-white">{Math.min(filteredItems.length, (currentPage - 1) * itemsPerPage + 1)}</span> to{' '}
              <span className="font-bold text-slate-900 dark:text-white">{Math.min(filteredItems.length, currentPage * itemsPerPage)}</span> of{' '}
              <span className="font-bold text-slate-900 dark:text-white">{filteredItems.length}</span> items
            </p>
            <div className="flex gap-2">
              <button 
                type="button"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-40 disabled:pointer-events-none"
              >
                <ChevronLeft className="w-4 h-4" aria-label="Previous page" />
              </button>
              {Array.from({ length: totalPages }).map((_, idx) => {
                const pageNum = idx + 1;
                return (
                  <button 
                    key={pageNum}
                    type="button"
                    onClick={() => setCurrentPage(pageNum)}
                    className={`w-8 h-8 flex items-center justify-center rounded-lg text-xs font-bold transition-all ${
                      currentPage === pageNum 
                        ? 'bg-blue-600 text-white shadow-sm' 
                        : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}
              <button 
                type="button"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-40 disabled:pointer-events-none"
              >
                <ChevronRight className="w-4 h-4" aria-label="Next page" />
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
