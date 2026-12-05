"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useGame } from "@/lib/api/GameProvider";

type Props = { name: string; current: string | null; open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void };

/** Names the user's XI. Left empty, it plays as "<name>’s XI". */
export function TeamNameSheet({ name, current, open, onOpenChange, onDone }: Props) {
  const { api } = useGame();
  const [value, setValue] = useState(current ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const clean = value.replace(/\s+/g, " ").trim();
    if (clean.length === 1) return setError("Enter at least 2 characters, or leave it empty.");
    setBusy(true);
    try {
      await api.setTeamName(clean || null);
      onOpenChange(false);
      onDone();
    } catch {
      setError("Your team name didn’t change. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Name your team" description="It shows on the scoreboard, your share card and the Hall of Fame. Reigns already over keep their old name.">
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        <label htmlFor="team-name" className="font-medium">Team name</label>
        <input
          id="team-name" value={value} onChange={(e) => { setValue(e.target.value); setError(null); }} maxLength={30} placeholder={`${name}’s XI`} autoComplete="off"
          aria-invalid={error !== null} aria-describedby={error ? "team-name-error" : "team-name-hint"} className="min-h-12 rounded-md border border-control bg-ground px-4"
        />
        {error ? <p id="team-name-error" role="alert" className="text-ball-text">{error}</p> : <p id="team-name-hint" className="text-sm text-muted">Up to 30 characters. Leave it empty to play as {name}’s XI.</p>}
        <Button full type="submit" disabled={busy}>{busy ? "Saving…" : "Save team name"}</Button>
      </form>
    </Sheet>
  );
}
