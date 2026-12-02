"use client";

import { useId, useState } from "react";
import type { InningsLog, Side } from "@/lib/types";

type Line = { side: Side; name: string; points: { ball: number; runs: number; wicket: boolean }[]; total: number };

const W = 400, H = 210, L = 34, R = 42, T = 12, B = 26;

/** Runs scored ball by ball for the two main innings. Gold is always the champion's side, red the challenger's. */
export function Worm({ innings, names }: { innings: InningsLog[]; names: Record<Side, string> }) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const lines: Line[] = innings.filter((i) => !i.superOver && i.balls.length > 0).map((i) => {
    const points = [{ ball: 0, runs: 0, wicket: false }];
    for (const b of i.balls) {
      const last = points.at(-1)!;
      // Extras that aren't legal balls add to the same point.
      if (last.ball === b.score.balls && last.ball > 0) { last.runs = b.score.runs; last.wicket ||= b.wicket !== null; }
      else points.push({ ball: b.score.balls, runs: b.score.runs, wicket: b.wicket !== null });
    }
    return { side: i.batting, name: names[i.batting], points, total: points.at(-1)!.runs };
  });
  const top = Math.max(120, ...lines.map((l) => l.total));
  const yMax = Math.ceil(top / 40) * 40;
  const x = (ball: number) => L + (ball / 120) * (W - L - R);
  const y = (runs: number) => T + (1 - runs / yMax) * (H - T - B);
  const at = (l: Line, ball: number) => l.points.filter((p) => p.ball <= ball).at(-1)!;
  const colour = (s: Side) => (s === "champion" ? "var(--color-crown)" : "var(--color-ball)");
  // End labels are pushed apart when the totals are close.
  const ends = lines.map((l) => ({ l, y: y(l.total) }));
  if (ends.length === 2 && Math.abs(ends[0]!.y - ends[1]!.y) < 18) {
    const [hi, lo] = ends[0]!.y <= ends[1]!.y ? [ends[0]!, ends[1]!] : [ends[1]!, ends[0]!];
    const mid = (hi.y + lo.y) / 2;
    hi.y = mid - 9;
    lo.y = mid + 9;
  }
  const over = hover === null ? null : Math.round(hover / 6);

  return (
    <section aria-labelledby={id} className="rounded-md bg-board p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id={id} className="text-2xl">Runs</h2>
        <ul className="flex gap-4 text-sm">
          {lines.map((l) => (
            <li key={l.side} className="flex items-center gap-2">
              <svg width="18" height="4" aria-hidden><line x1="0" x2="18" y1="2" y2="2" stroke={colour(l.side)} strokeWidth="3" /></svg>
              {l.name}
            </li>
          ))}
        </ul>
      </div>
      <div className="relative max-w-2xl pt-2">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full touch-pan-y"
          role="img"
          aria-label={lines.length ? lines.map((l) => `${l.name} ${l.total} runs after ${Math.floor(l.points.at(-1)!.ball / 6)} overs`).join(". ") : "No balls bowled yet"}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const ball = (((e.clientX - box.left) / box.width) * W - L) / (W - L - R) * 120;
            setHover(ball < -3 || ball > 123 ? null : Math.round(Math.min(120, Math.max(0, ball)) / 6) * 6);
          }}
          onPointerLeave={() => setHover(null)}
        >
          {[0, 1, 2, 3, 4].filter((k) => (k * yMax) / 4 % 10 === 0).map((k) => (
            <g key={k}>
              <line x1={L} x2={W - R} y1={y((k * yMax) / 4)} y2={y((k * yMax) / 4)} stroke="var(--color-rule)" />
              <text x={L - 8} y={y((k * yMax) / 4) + 4} textAnchor="end" fontSize="13" fill="var(--color-muted)">{(k * yMax) / 4}</text>
            </g>
          ))}
          {[0, 5, 10, 15, 20].map((o) => <text key={o} x={x(o * 6)} y={H - 8} textAnchor="middle" fontSize="13" fill="var(--color-muted)">{o}</text>)}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="var(--color-control)" />}
          {lines.map((l) => (
            <g key={l.side}>
              <polyline points={l.points.map((p) => `${x(p.ball)},${y(p.runs)}`).join(" ")} fill="none" stroke={colour(l.side)} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              {l.points.filter((p) => p.wicket).map((p) => <circle key={p.ball} cx={x(p.ball)} cy={y(p.runs)} r="4.5" fill={colour(l.side)} stroke="var(--color-board)" strokeWidth="2" />)}
            </g>
          ))}
          {ends.map(({ l, y: ly }) => (
            <text key={l.side} x={x(l.points.at(-1)!.ball) + 9} y={ly + 5} fontSize="15" fontWeight="600" fill="var(--color-chalk)">{l.total}</text>
          ))}
        </svg>
        {over !== null && lines.length > 0 && (
          <div className="pointer-events-none absolute left-12 top-3 rounded-md border border-rule bg-ground px-3 py-2 text-sm">
            <p className="text-muted">{over === 0 ? "Start" : `After ${over} ${over === 1 ? "over" : "overs"}`}</p>
            {lines.map((l) => (
              <p key={l.side} className="flex items-center gap-2">
                <svg width="12" height="4" aria-hidden><line x1="0" x2="12" y1="2" y2="2" stroke={colour(l.side)} strokeWidth="3" /></svg>
                <span className="font-semibold">{l.points.at(-1)!.ball < over * 6 && l.points.at(-1)!.ball < 120 && l === lines.at(-1) ? "–" : at(l, over * 6).runs}</span>
                <span className="text-muted">{l.name}</span>
              </p>
            ))}
          </div>
        )}
      </div>
      <p className="text-sm text-muted">Dots are wickets. The Overs tab has every over as a table.</p>
    </section>
  );
}
