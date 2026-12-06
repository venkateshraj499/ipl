"use client";

import { ButtonLink } from "@/components/ui/Button";
import { Countdown } from "@/components/ui/Timer";
import { useGame } from "@/lib/api/GameProvider";
import type { Champion } from "@/lib/types";

/** The new champion's setup, if the viewer is in it. */
function useSetup(): Champion | null {
  const { home } = useGame();
  return home.status === "ready" && home.data.viewerIsChampion && home.data.champion.setupStage ? home.data.champion : null;
}

/** Time the new champion has left to pick their ground, or to lock in their XI. Nothing for anyone else. */
export function SetupClock({ className = "" }: { className?: string }) {
  const { refresh } = useGame();
  const c = useSetup();
  if (!c) return null;
  const ground = c.setupStage === "ground";
  return (
    <div className={`flex max-w-md items-center justify-between gap-4 rounded-md border border-crown bg-board px-4 py-3 ${className}`}>
      <span className="font-medium">{ground ? "Pick your ground within" : "Lock in your XI within"}</span>
      <Countdown key={c.setupUntil} endsAt={c.setupUntil} label={ground ? "Time left to pick your ground" : "Time left to lock in your XI"} onEnd={refresh} />
    </div>
  );
}

/** Where the new champion goes next, while their setup lasts. */
export function SetupLink({ variant = "primary" }: { variant?: "primary" | "secondary" }) {
  const c = useSetup();
  if (!c) return null;
  return <ButtonLink href="/defend" variant={variant}>{c.setupStage === "ground" ? "Pick your ground" : "Choose your XI"}</ButtonLink>;
}
