"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSettings } from "@/lib/settings";
import type { BallEvent, InningsLog, MatchLog } from "@/lib/types";

/** One moment shown to the viewer. `break` follows every innings but the last; `end` follows the result. */
export type Step = { kind: "ball"; innings: number; index: number } | { kind: "break"; innings: number } | { kind: "end" };

export function stepsOf(log: MatchLog): Step[] {
  const steps: Step[] = [];
  log.innings.forEach((inn, i) => {
    inn.balls.forEach((_, index) => steps.push({ kind: "ball", innings: i, index }));
    const more = i < log.innings.length - 1 || log.pending?.innings === i + 1;
    if (inn.complete && more) steps.push({ kind: "break", innings: i });
  });
  if (log.result) steps.push({ kind: "end" });
  return steps;
}

/** How long a ball stays up at normal speed, in ms. */
function hold(b: BallEvent, inn: InningsLog) {
  const over = b.legal === 6 ? 260 : 0;
  const base = b.wicket ? 1700 : b.milestone ? 1500 : b.batRuns === 6 ? 1150 : b.batRuns === 4 ? 900 : 470;
  const left = (inn.superOver ? 6 : 120) - b.score.balls;
  const tense = inn.superOver || (inn.target !== null && left <= 6 && inn.target - b.score.runs <= 20);
  return (base + over) * (tense ? 1.9 : 1);
}
export const BREAK_MS = 5000;
export const SPEEDS = [1, 2, 4] as const;

export const playbackKey = (id: string) => `cricket-crown-play-${id}`;

/** Where the viewer is in a match. Survives a reload in the same tab. */
export function usePlayback(id: string, log: MatchLog, startAtEnd: boolean) {
  const steps = useMemo(() => stepsOf(log), [log]);
  const [pos, setPos] = useState(() => {
    const start = startAtEnd ? steps.length : 0;
    try {
      const saved = sessionStorage.getItem(playbackKey(id));
      return saved === null ? start : Math.min(Number(saved) || 0, steps.length);
    } catch {
      return start;
    }
  });
  const speed = useSettings((s) => s.speed);
  const setSettings = useSettings((s) => s.set);
  const setSpeed = useCallback((n: number) => setSettings({ speed: n }), [setSettings]);
  const [paused, setPaused] = useState(false);

  const go = useCallback((n: number) => {
    setPos(n);
    try {
      sessionStorage.setItem(playbackKey(id), String(n));
    } catch {
      // Storage blocked: a reload starts the match again.
    }
  }, [id]);

  const atEnd = pos >= steps.length;
  const step = steps[pos - 1] ?? null;

  useEffect(() => {
    if (paused || atEnd) return;
    const inn = step?.kind === "ball" ? log.innings[step.innings]! : null;
    const ms = step === null ? 1500 : step.kind === "break" ? BREAK_MS : step.kind === "ball" ? hold(inn!.balls[step.index]!, inn!) : 0;
    // A break is for reading, so it doesn't shrink as much as play does.
    const t = setTimeout(() => go(pos + 1), step?.kind === "break" ? Math.max(2500, ms / speed) : ms / speed);
    return () => clearTimeout(t);
  }, [paused, atEnd, step, log, pos, speed, go]);

  return {
    step, pos, steps, atEnd, speed, paused,
    setSpeed, setPaused,
    next: () => go(Math.min(pos + 1, steps.length)),
    skip: () => go(steps.length),
    restart: () => go(0),
    waiting: atEnd && log.pending !== null,
    finished: step?.kind === "end",
  };
}
export type Playback = ReturnType<typeof usePlayback>;
