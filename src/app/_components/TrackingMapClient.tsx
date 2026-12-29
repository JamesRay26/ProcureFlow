'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { CheckCircle2, Clock, Navigation, ScanBarcode } from 'lucide-react';
import { scanShipmentCheckpointForClient } from '@/app/actions';
import { LOGISTICS_CHECKPOINTS } from '@/lib/logistics';
import { formatDateTime } from '@/lib/format';
import Barcode from './Barcode';

export interface SavedScan { checkpointStep: number; scannedAt: string; scannedBy: string }

interface TrackingMapClientProps {
  requestId: string;
  itemName: string;
  itemSku: string;
  incomingQty: number;
  currentStock: number;
  threshold: number;
  warehouseName: string;
  currentCheckpoint: number;
  estimatedArrival: string | null;
  approvedAt: string | null;
  scans: SavedScan[];
  userRole: string;
}

// Custom Leaflet Icons using SVG HTML (No emojis, sleek enterprise markers)
const createCustomIcon = (svgPath: string, bgClass: string, isPulse: boolean = false) => {
  return L.divIcon({
    className: 'custom-leaflet-marker',
    html: `
      <div style="position: relative; display: flex; align-items: center; justify-content: center;">
        ${isPulse ? '<div style="position: absolute; width: 44px; height: 44px; border-radius: 9999px; background-color: rgba(37, 99, 235, 0.35); animation: ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>' : ''}
        <div style="width: 36px; height: 36px; border-radius: 9999px; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06); border: 2px solid white; color: white; ${bgClass}">
          ${svgPath}
        </div>
      </div>
    `,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -20]
  });
};

const warehouseIcon = createCustomIcon(
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/></svg>', 
  'background: #3b82f6;'
);
const hubIcon = createCustomIcon(
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/></svg>', 
  'background: #6366f1;'
);
const destinationIcon = createCustomIcon(
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/></svg>', 
  'background: #10b981;'
);
const truckIcon = createCustomIcon(
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>', 
  'background: #2563eb;', 
  true
);

// Component to smoothly pan the map when current step changes
function MapRecenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) map.setView([lat, lng], 13);
    else map.flyTo([lat, lng], 13, { duration: 1.2 });
  }, [lat, lng, map]);
  return null;
}

export default function TrackingMapClient({
  requestId, itemName, itemSku, incomingQty, currentStock, threshold, warehouseName,
  currentCheckpoint, estimatedArrival, approvedAt, scans, userRole,
}: TrackingMapClientProps) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ message: string; ok: boolean } | null>(null);

  // The final stop is the warehouse that ordered the stock.
  const checkpoints = LOGISTICS_CHECKPOINTS.map(point => point.step === 4 ? { ...point, location: warehouseName } : point);
  const step = Math.min(4, Math.max(1, currentCheckpoint));
  const active = checkpoints[step - 1];
  const next = step < 4 ? checkpoints[step] : null;
  const delivered = step === 4;
  const trackingCode = `PF-TRK-${requestId.slice(0, 8).toUpperCase()}`;
  const canScan = userRole !== 'AUDITOR';
  const afterDelivery = delivered ? currentStock : currentStock + incomingQty;
  const scanAt = (number: number) => scans.find(scan => scan.checkpointStep === number);

  const recordArrival = async () => {
    if (!next) return;
    setSaving(true); setStatus(null);
    try {
      const result = await scanShipmentCheckpointForClient({ requestId, checkpointStep: next.step });
      setStatus(result.ok ? { ok: true, message: `Saved: ${next.title}.` } : { ok: false, message: result.error });
      router.refresh();
    } catch {
      setStatus({ ok: false, message: 'The connection was interrupted. Refresh to see whether the scan was saved.' });
    } finally { setSaving(false); }
  };

  const figure = (title: string, value: string, tone = 'text-slate-900 dark:text-white') => (
    <div>
      <dt className="text-xs text-slate-600 dark:text-slate-400">{title}</dt>
      <dd className={`text-xl font-extrabold mt-0.5 ${tone}`}>{value}</dd>
    </div>
  );

  return (
    <div className="space-y-6">
      <section aria-label="Stock outlook" className="p-5 rounded-2xl border bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 shadow-sm">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h4 className="text-base font-extrabold text-slate-900 dark:text-white">{itemName}</h4>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{itemSku} at {warehouseName}</p>
          </div>
          <span className={`px-3 py-1 rounded-full text-xs font-bold border shrink-0 ${delivered ? 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800' : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'}`}>
            {delivered ? 'Received into stock' : 'On the way'}
          </span>
        </div>
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {figure('In stock now', `${currentStock}`, currentStock <= threshold ? 'text-red-700 dark:text-red-400' : undefined)}
          {figure(delivered ? 'Received' : 'Arriving', `+${incomingQty}`, 'text-blue-700 dark:text-blue-400')}
          {figure(delivered ? 'Stock level' : 'After delivery', `${afterDelivery}`, afterDelivery > threshold ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400')}
          {figure('Reorder level', `${threshold}`)}
        </dl>
        {!delivered && afterDelivery <= threshold && <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 mt-4">Stock will still be at or below the reorder level after this delivery. Consider another request.</p>}
      </section>

      <section aria-label="Shipment route" className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-700">
          <h4 className="font-extrabold text-slate-900 dark:text-white text-base flex items-center gap-2">
            <Navigation className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" /> {active.title}
          </h4>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            {delivered ? `Delivered ${scanAt(4) ? formatDateTime(scanAt(4)!.scannedAt) : ''}` : estimatedArrival ? `Estimated arrival ${formatDateTime(estimatedArrival)}` : 'Arrival time not available'}
          </p>
        </div>
        <div className="h-80 w-full relative z-0">
          <MapContainer center={[active.lat, active.lng]} zoom={12} scrollWheelZoom={false} className="h-full w-full">
            <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <Polyline positions={checkpoints.map(point => [point.lat, point.lng] as [number, number])} pathOptions={{ color: '#2563eb', weight: 5, dashArray: '10, 8', opacity: 0.85 }} />
            {checkpoints.filter(point => point.step !== step).map(point => (
              <Marker key={point.step} position={[point.lat, point.lng]} icon={point.step === 1 ? warehouseIcon : point.step === 4 ? destinationIcon : hubIcon} title={point.title}>
                <Popup><strong>{point.title}</strong><br />{point.location}</Popup>
              </Marker>
            ))}
            <Marker position={[active.lat, active.lng]} icon={truckIcon} zIndexOffset={1000} title={`Last recorded position: ${active.title}`}>
              <Popup><strong>{active.title}</strong><br />{active.location}</Popup>
            </Marker>
            <MapRecenter lat={active.lat} lng={active.lng} />
          </MapContainer>
        </div>
        <p className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400 border-t border-slate-200 dark:border-slate-700">The marker shows the last checkpoint scan, not a live GPS position.</p>

        <div className="p-5 border-t border-slate-200 dark:border-slate-700 flex flex-col 2xl:flex-row gap-5 2xl:items-center">
          <figure className="self-center flex flex-col items-center rounded-xl border border-slate-200 bg-white p-3 max-w-full overflow-hidden">
            <Barcode value={requestId.slice(0, 8).toUpperCase()} />
            <figcaption className="font-mono text-sm font-bold text-slate-900 dark:text-white mt-1">{trackingCode}</figcaption>
          </figure>
          <div className="flex-1 w-full">
            {next ? <>
              <p className="text-sm text-slate-700 dark:text-slate-300 mb-3">Next stop: <strong className="text-slate-900 dark:text-white">{next.location}</strong></p>
              {canScan
                ? <button type="button" onClick={recordArrival} disabled={saving} className="w-full py-2.5 px-4 rounded-lg text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2">
                    <ScanBarcode className="w-4 h-4" aria-hidden="true" /> {saving ? 'Saving…' : next.step === 4 ? 'Receive into stock' : `Record arrival at stop ${next.step}`}
                  </button>
                : <p className="text-xs text-slate-600 dark:text-slate-400">Auditors can follow shipments but cannot record scans.</p>}
            </> : <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300 flex items-start gap-2"><CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" /> {incomingQty} units were received at {warehouseName} and added to stock.</p>}
            <p role="status" className={`text-sm font-semibold mt-3 ${status?.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>{status?.message}</p>
          </div>
        </div>
      </section>

      <section aria-label="Checkpoint timeline" className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm">
        <h4 className="text-base font-extrabold text-slate-900 dark:text-white mb-5">Checkpoints</h4>
        <ol className="relative pl-7 space-y-6 before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
          {checkpoints.map(point => {
            const reached = point.step <= step;
            const scan = scanAt(point.step);
            const when = scan ? `${formatDateTime(scan.scannedAt)} by ${scan.scannedBy}` : point.step === 1 && approvedAt ? `${formatDateTime(approvedAt)}, on approval` : reached ? 'Recorded' : 'Not reached yet';
            return (
              <li key={point.step} className="relative" aria-current={point.step === step ? 'step' : undefined}>
                <span aria-hidden="true" className={`absolute -left-7 top-0.5 w-5 h-5 rounded-full border-2 border-white dark:border-slate-800 flex items-center justify-center ${point.step === step ? 'bg-blue-600 text-white' : reached ? 'bg-emerald-700 text-white' : 'bg-slate-300 dark:bg-slate-600'}`}>
                  {reached && <CheckCircle2 className="w-3 h-3" />}
                </span>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{point.title}</p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{point.location}</p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{when}</p>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
