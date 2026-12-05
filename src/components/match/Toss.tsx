"use client";

import { useEffect, useRef, useState } from "react";
import { groundLine } from "@/components/game/Ground";
import { Button } from "@/components/ui/Button";
import { groundOf } from "@/lib/match/grounds";
import { useGame } from "@/lib/api/GameProvider";
import { verb } from "@/lib/match/view";
import type { Coin, Match } from "@/lib/types";

const FLIP_MS = 1250;

function CoinFace({ face, flipping }: { face: Coin | null; flipping: boolean }) {
  return (
    <div className={`grid size-36 place-items-center rounded-full border-4 border-chalk bg-board-raised ${flipping ? "coin-flip" : ""}`} aria-hidden>
      <div className="grid size-28 place-items-center rounded-full border border-control">
        <span className="font-display text-5xl font-bold">{flipping || !face ? "?" : face === "heads" ? "H" : "T"}</span>
      </div>
    </div>
  );
}

export function Toss({ match, onChange, onDone }: { match: Match; onChange: (m: Match) => void; onDone: () => void }) {
  const { api } = useGame();
  const [flipping, setFlipping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const headline = useRef<HTMLHeadingElement>(null);
  const { toss, champion, challenger } = match;
  const landed = toss.face !== null && !flipping;

  useEffect(() => {
    if (!flipping) return;
    const t = setTimeout(() => setFlipping(false), FLIP_MS);
    return () => clearTimeout(t);
  }, [flipping]);
  // The result replaces the buttons that had focus.
  useEffect(() => {
    if (landed) headline.current?.focus();
  }, [landed]);

  async function act(run: () => Promise<Match>, flip: boolean) {
    setBusy(true);
    setFailed(false);
    try {
      const m = await run();
      if (flip) setFlipping(true);
      onChange(m);
      if (!flip) onDone();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const won = toss.winner === "challenger";
  const ground = match.ground ? groundOf(match.ground) : null;
  const title = !toss.call ? "Call the toss" : flipping ? "In the air" : won ? "You won the toss" : `${champion.name} won the toss`;

  return (
    <div className="mx-auto flex min-h-[80dvh] max-w-md flex-col items-center justify-center gap-8 text-center">
      <div>
        <p className="text-lg text-muted">{champion.name} v {challenger.name}</p>
        <p className="text-muted">{groundLine(match.ground)}</p>
      </div>
      <CoinFace key={flipping ? "up" : "down"} face={toss.face} flipping={flipping} />
      <div className="flex flex-col gap-2">
        <h1 ref={headline} tabIndex={-1} className="text-5xl outline-none">{title}</h1>
        <p className="min-h-7 text-lg" role="status">
          {landed && (won ? `It’s ${toss.face}. What will you do?` : `It’s ${toss.face}. ${champion.name} ${verb(champion.name, "chooses", "choose")} to ${toss.choice}.`)}
          {!toss.call && "Win it and you choose to bat or bowl first."}
        </p>
      </div>
      {ground && landed && match.stage === "choose" && <p className="rounded-md border border-rule bg-board px-4 py-3">{ground.tossTip}</p>}
      {failed && <p role="alert" className="text-ball-text">That didn’t go through. Try again.</p>}
      {!toss.call ? (
        <div className="flex w-full gap-3">
          {(["heads", "tails"] as const).map((c) => (
            <Button key={c} variant="secondary" className="flex-1" disabled={busy} onClick={() => act(() => api.callToss(match.id, c), true)}>{c === "heads" ? "Heads" : "Tails"}</Button>
          ))}
        </div>
      ) : !landed ? (
        <div className="h-12" />
      ) : match.stage === "choose" ? (
        <div className="flex w-full gap-3">
          <Button className="flex-1" disabled={busy} onClick={() => act(() => api.chooseInnings(match.id, "bat"), false)}>Bat first</Button>
          <Button className="flex-1" disabled={busy} onClick={() => act(() => api.chooseInnings(match.id, "bowl"), false)}>Bowl first</Button>
        </div>
      ) : (
        <Button full onClick={onDone}>Start the match</Button>
      )}
    </div>
  );
}
