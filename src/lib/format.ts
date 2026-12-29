// One business time zone, so dates do not change with the hosting region (Vercel runs in UTC).
export const TIME_ZONE = 'Asia/Manila';

export const formatDate = (value: Date | string) =>
  new Date(value).toLocaleDateString('en-US', { timeZone: TIME_ZONE, month: 'short', day: 'numeric', year: 'numeric' });

export const formatDateTime = (value: Date | string) =>
  new Date(value).toLocaleString('en-US', { timeZone: TIME_ZONE, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export const formatPeso = (value: number) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: Number.isInteger(value) ? 0 : 2 }).format(value);

/** Midnight today in the business time zone. Manila has no daylight saving time. */
export function startOfToday(now = new Date()) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now);
  return new Date(`${day}T00:00:00+08:00`);
}

export function timeAgo(value: Date, now = Date.now()) {
  const minutes = Math.floor((now - value.getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return days < 30 ? `${days} day${days === 1 ? '' : 's'} ago` : formatDate(value);
}

const ROLES: Record<string, string> = {
  ADMIN: 'Administrator', SYSTEM_ADMIN: 'Administrator', PROCUREMENT_MANAGER: 'Procurement Manager',
  WAREHOUSE_STAFF: 'Warehouse Staff', AUDITOR: 'Auditor',
};
const sentence = (code: string) => code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' ');
export const roleLabel = (role: string) => ROLES[role] || sentence(role);
/** "SHIPMENT_SCAN" becomes "Shipment scan". */
export const codeLabel = sentence;
