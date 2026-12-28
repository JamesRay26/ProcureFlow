import { code128 } from '@/lib/code128';

export default function Barcode({ value }: { value: string }) {
  const QUIET = 10;
  let x = QUIET;
  const bars: { x: number; width: number }[] = [];
  code128(value).forEach((width, index) => { if (index % 2 === 0) bars.push({ x, width }); x += width; });
  const total = x + QUIET;
  // Two whole pixels per module keeps every bar exact, which readers depend on.
  return (
    <svg width={total * 2} height={64} viewBox={`0 0 ${total} 50`} preserveAspectRatio="none" shapeRendering="crispEdges" role="img" aria-label={`Barcode ${value}`} className="bg-white shrink-0">
      {bars.map(bar => <rect key={bar.x} x={bar.x} y={4} width={bar.width} height={42} fill="#000" />)}
    </svg>
  );
}
