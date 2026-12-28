'use client';

import dynamic from 'next/dynamic';
const RequestTrackingMap = dynamic(() => import('./TrackingMapClient'), { ssr: false,
  loading: () => <div role="status" className="h-96 p-8 bg-slate-100 rounded-xl">Loading logistics map…</div>,
});
export default RequestTrackingMap;
