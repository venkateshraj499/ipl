"use client";

import { useId, useState } from "react";
import { percent, type Moment } from "@/lib/match/review";
import type { ChancePoint, Side } from "@/lib/types";

const W = 400, H = 210, L = 42, R = 14, T = 16, B = 30;

type Props = { chances: ChancePoint[]; moments: Moment[]; battingFirst: Side; opponent: string };

/** The challenger's chance of winning, over by over. Numbered dots are the moments described beside it. */
export function WinChart({ chances, moments, battingFirst, opponent }: Props) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const superOver = chances.at(-1)!.innings === 2;
  const span = superOver ? 43 : 40;
  const at = (p: ChancePoint) => (p.innings === 2 ? 43 : p.innings * 20 + p.over);
  const x = (over: number) => L + (over / span) * (W - L - R);
  const y = (chance: number) => T + (1 - chance) * (H - T - B);
  const bats = (s: Side) => (s === "challenger" ? "You bat" : `${opponent} bats`);
  const [first, second] = battingFirst === "challenger" ? ["challenger", "champion"] as const : ["champion", "challenger"] as const;
  const p = hover === null ? null : chances[hover]!;
  const when = (c: ChancePoint, i: number) =>
    i === chances.length - 1 ? "Result" : i === 0 ? "Start" : c.over === 0 ? "Between innings" : superOver && i === chances.length - 2 ? "Scores level" : `After ${c.over} ${c.over === 1 ? "over" : "overs"}, ${bats(c.innings === 0 ? first : second).toLowerCase().replace(opponent.toLowerCase(), opponent)}`;

  return (
    <section aria-labelledby={id} className="rounded-md bg-board p-4">
      <h3 id={id} className="text-2xl">Your chance of winning</h3>
      <div className="relative max-w-2xl pt-2">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full touch-pan-y"
          role="img"
          aria-label={`Your chance started at ${percent(chances[0]!.chance)}. ${moments.map((m) => `It went from ${percent(m.before)} to ${percent(m.after)}`).join(". ")}${moments.length ? "." : ""} The table under See the numbers has every over.`}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const over = ((((e.clientX - box.left) / box.width) * W - L) / (W - L - R)) * span;
            setHover(over < -1 || over > span + 1 ? null : chances.reduce((near, c, i) => (Math.abs(at(c) - over) < Math.abs(at(chances[near]!) - over) ? i : near), 0));
          }}
          onPointerLeave={() => setHover(null)}
        >
          {[0, 0.5, 1].map((k) => (
            <g key={k}>
              <line x1={L} x2={W - R} y1={y(k)} y2={y(k)} stroke={k === 0.5 ? "var(--color-control)" : "var(--color-rule)"} />
              <text x={L - 8} y={y(k) + 4} textAnchor="end" fontSize="13" fill="var(--color-muted)">{k * 100}%</text>
            </g>
          ))}
          <line x1={x(20)} x2={x(20)} y1={T} y2={H - B} stroke="var(--color-rule)" />
          <text x={x(10)} y={H - 8} textAnchor="middle" fontSize="13" fill="var(--color-muted)">{bats(first)}</text>
          <text x={x(30)} y={H - 8} textAnchor="middle" fontSize="13" fill="var(--color-muted)">{bats(second)}</text>
          {p && <line x1={x(at(p))} x2={x(at(p))} y1={T} y2={H - B} stroke="var(--color-control)" />}
          <polyline points={chances.map((c) => `${x(at(c))},${y(c.chance)}`).join(" ")} fill="none" stroke="var(--color-ball)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
          {p && <circle cx={x(at(p))} cy={y(p.chance)} r="4.5" fill="var(--color-ball)" stroke="var(--color-board)" strokeWidth="2" />}
          {moments.map((m, i) => {
            const c = chances[m.to]!;
            return (
              <g key={m.from}>
                <circle cx={x(at(c))} cy={y(c.chance)} r="10" fill="var(--color-chalk)" stroke="var(--color-board)" strokeWidth="2" />
                <text x={x(at(c))} y={y(c.chance) + 4.5} textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--color-ground)">{i + 1}</text>
              </g>
            );
          })}
        </svg>
        {p && (
          <div className="pointer-events-none absolute left-14 top-4 rounded-md border border-rule bg-ground px-3 py-2 text-sm">
            <p className="text-muted">{when(p, hover!)}</p>
            <p className="font-semibold">{percent(p.chance)}</p>
          </div>
        )}
      </div>
    </section>
  );
}
