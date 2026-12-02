"use client";

import { useEffect, useState } from "react";

function useRemaining(endsAt: number | null) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 250);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  return now === null || endsAt === null ? null : Math.max(0, endsAt - now);
}

/** mm:ss until `endsAt` (epoch ms). */
export function Countdown({ endsAt, label, onEnd }: { endsAt: number | null; label: string; onEnd?: () => void }) {
  const left = useRemaining(endsAt);
  const ended = left === 0;
  useEffect(() => {
    if (ended) onEnd?.();
  }, [ended, onEnd]);
  const s = left === null ? null : Math.ceil(left / 1000);
  const text = s === null ? "--:--" : `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  return (
    <span role="timer" aria-label={label} className="font-display text-4xl font-bold">
      {text}
    </span>
  );
}

/** Ring for tactical decisions. */
export function RingTimer({ endsAt, totalMs, onEnd }: { endsAt: number | null; totalMs: number; onEnd?: () => void }) {
  const remaining = useRemaining(endsAt);
  const left = remaining ?? totalMs;
  const ended = remaining === 0;
  useEffect(() => {
    if (ended) onEnd?.();
  }, [ended, onEnd]);
  const r = 20;
  const c = 2 * Math.PI * r;
  return (
    <span role="timer" aria-label="Time to decide" className="relative grid size-12 place-items-center">
      <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="24" cy="24" r={r} fill="none" strokeWidth="4" className="stroke-rule" />
        <circle cx="24" cy="24" r={r} fill="none" strokeWidth="4" className="stroke-chalk" strokeDasharray={c} strokeDashoffset={c * (1 - left / totalMs)} />
      </svg>
      <span className="font-display text-xl font-bold">{Math.ceil(left / 1000)}</span>
    </span>
  );
}
