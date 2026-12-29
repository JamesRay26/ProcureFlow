import { Shield } from 'lucide-react';

export default function ReadOnlyBadge() {
  return (
    <span className="inline-flex items-center gap-2 px-4 py-2.5 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 rounded-xl text-xs font-bold">
      <Shield className="w-4 h-4" aria-hidden="true" /> Read-only access
    </span>
  );
}
