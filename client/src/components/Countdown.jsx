/**
 * A bar and a number counting down a play-together table's clock. `clock` is
 * { until, total } in this device's own time (see TablePage), or null.
 */
import { useEffect, useState } from 'react';

export function Countdown({ clock, className = '' }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!clock) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [clock]);
  if (!clock) return null;
  const left = Math.max(0, Math.min(clock.total, clock.until - now));
  const part = left / clock.total;
  return (
    <div className={`flex items-center gap-2 ${className}`} role="timer">
      <div className="flex-1 h-2.5 rounded-full bg-white/15 overflow-hidden">
        <div className={`h-full rounded-full transition-[width] duration-200 ${part > 0.5 ? 'bg-primary-500' : part > 0.25 ? 'bg-amber-500' : 'bg-game-red'}`} style={{ width: `${part * 100}%` }} />
      </div>
      <span className="text-white/80 text-sm font-bold tabular-nums w-8 text-right">{Math.ceil(left / 1000)}</span>
    </div>
  );
}
