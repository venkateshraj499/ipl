"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Attempts } from "@/components/game/Attempts";
import { BallStrip } from "@/components/game/BallStrip";
import { Crown, CrownBadge } from "@/components/game/Crown";
import { PlayerCard } from "@/components/game/PlayerCard";
import { Rating } from "@/components/game/Rating";
import { Scoreboard } from "@/components/game/Scoreboard";
import { XIList } from "@/components/game/XIList";
import { TeamStatus } from "@/components/build/TeamStatus";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Meter } from "@/components/ui/Meter";
import { Sheet } from "@/components/ui/Sheet";
import { Countdown, RingTimer } from "@/components/ui/Timer";
import { Toast } from "@/components/ui/Toast";
import { catalogue } from "@/lib/mock/catalogue";
import type { Ball, Player } from "@/lib/types";

const find = (name: string): Player => {
  const p = catalogue.find((x) => x.name === name);
  if (!p) throw new Error(`No player ${name}`);
  return p;
};
const kohli = find("Virat Kohli");
const abd = find("AB de Villiers");
const bumrah = find("Jasprit Bumrah");
const narine = find("Sunil Narine");

const swatches: [string, string, string][] = [
  ["Ground", "bg-ground border border-rule", "Page"],
  ["Board", "bg-board", "Panels"],
  ["Chalk", "bg-chalk", "Text and numbers"],
  ["Muted", "bg-muted", "Secondary text"],
  ["Crown gold", "bg-crown", "Champion only"],
  ["Ball red", "bg-ball", "Challenger, wickets"],
  ["Boundary", "bg-boundary", "Fours, sixes, rules met"],
  ["Top", "bg-top", "Ratings of 90 and up"],
  ["Elite", "bg-elite", "Ratings in the 80s"],
  ["Star", "bg-star", "Ratings in the 70s"],
  ["Paper", "bg-paper", "Your team"],
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-rule py-8">
      <h2 className="mb-5 text-3xl">{title}</h2>
      {children}
    </section>
  );
}

export function Styleguide() {
  const [role, setRole] = useState("All");
  const [picked, setPicked] = useState(false);
  const [toast, setToast] = useState(false);
  const [runs, setRuns] = useState(142);
  const [balls, setBalls] = useState(93);
  const [over, setOver] = useState<Ball[]>(["1", ".", "4"]);
  const [ends, setEnds] = useState<{ shield: number; ring: number } | null>(null);

  useEffect(() => {
    const id = setTimeout(() => setEnds({ shield: Date.now() + 45 * 60_000, ring: Date.now() + 10_000 }), 0);
    return () => clearTimeout(id);
  }, []);

  function bowl() {
    const outcomes: Ball[] = ["1", "4", ".", "6", "2"];
    const b = outcomes[balls % outcomes.length] ?? ".";
    setRuns(runs + (b === "." ? 0 : Number(b)));
    setBalls(balls + 1);
    setOver(over.length === 6 ? [b] : [...over, b]);
  }

  const target = 187;
  const need = target - runs;
  const left = 120 - balls;
  const done = need <= 0 || left <= 0;
  const status = need <= 0 ? "Ravi takes the crown" : left <= 0 ? "Crown defended" : `Need ${need} off ${left}. Required rate ${((need * 6) / left).toFixed(2)}`;

  return (
    <main className="mx-auto max-w-5xl px-4 pb-20 sm:px-6">
      <header className="flex items-center justify-between py-5">
        <span className="flex items-center gap-2 font-display text-2xl font-bold"><Crown className="size-5 text-chalk" />Cricket Crown</span>
        <Attempts left={4} />
      </header>
      <h1 className="pb-8 pt-4 text-5xl sm:text-6xl">Styleguide</h1>

      <Section title="Champion">
        <div className="grid gap-6 rounded-md bg-board p-5 md:grid-cols-2">
          <div className="flex flex-col items-start gap-5">
            <p className="flex items-center gap-2 text-crown"><Crown />Current No. 1</p>
            <h3 className="text-4xl sm:text-5xl">Arjun’s Invincibles</h3>
            <CrownBadge defences={8} />
            <Button full>Challenge for the crown</Button>
            <Button full variant="secondary">Practise first</Button>
          </div>
          <div>
            <p className="mb-2 text-muted">Batting order (first four)</p>
            <XIList side="champion" players={[kohli, narine, abd, bumrah]} />
          </div>
        </div>
      </Section>

      <Section title="Scoreboard">
        <div className="flex flex-col gap-4">
          <Scoreboard
            status={status}
            sides={[
              { name: "Arjun", role: "champion", batting: false, score: { runs: 186, wickets: 5, balls: 120 } },
              { name: "Ravi", role: "challenger", batting: true, score: { runs, wickets: 4, balls } },
            ]}
          />
          <div className="flex flex-wrap items-center justify-between gap-4">
            <BallStrip balls={over} />
            <Button variant="secondary" onClick={bowl} disabled={done}>Bowl a ball</Button>
          </div>
          <div>
            <p className="mb-2 text-muted">Every ball type</p>
            <BallStrip balls={[".", "1", "2", "3", "4", "6", "W", "wd", "nb"]} />
          </div>
        </div>
      </Section>

      <Section title="Team building">
        <div className="flex flex-col gap-4">
          <div className="paper max-w-md rounded-md"><TeamStatus xi={[kohli, abd, bumrah, narine]} /></div>
          <div className="flex flex-wrap gap-4">{[96, 87, 77, 64, 48].map((v) => <Rating key={v} label="Bat" value={v} />)}</div>
          <div className="flex gap-2 overflow-x-auto p-1">
            {["All", "Batters", "Keepers", "All-rounders", "Bowlers"].map((r) => <Chip key={r} label={r} selected={role === r} onClick={() => setRole(r)} />)}
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            <PlayerCard opponent="the champion" player={kohli} availability={{ state: picked ? "picked" : "open" }} onToggle={() => { setPicked(!picked); setToast(true); }} onOpen={() => {}} />
            <PlayerCard opponent="the champion" player={bumrah} availability={{ state: "champion" }} onToggle={() => {}} onOpen={() => {}} />
            <PlayerCard opponent="the champion" player={abd} availability={{ state: "blocked", reason: "You already have 4 overseas players" }} onToggle={() => {}} onOpen={() => {}} />
            <PlayerCard opponent="the champion" player={narine} availability={{ state: "blocked", reason: "₹2.0cr over your budget" }} onToggle={() => {}} onOpen={() => {}} />
          </div>
          <Sheet trigger={<Button variant="secondary" className="self-start">Open player sheet</Button>} title="Virat Kohli" description="Batter, India, right-handed">
            <div className="flex flex-col gap-3">
              <Meter label="Batting" value={94} />
              <Meter label="Powerplay" value={88} />
              <Meter label="Middle overs" value={91} />
              <Meter label="Death overs" value={84} />
              <p className="mt-3">Strong against pace. Slower against left-arm spin.</p>
            </div>
          </Sheet>
        </div>
      </Section>

      <Section title="Buttons and timers">
        <div className="flex flex-wrap items-center gap-4">
          <Button>Play for the crown</Button>
          <Button variant="secondary">View XI</Button>
          <Button variant="quiet">Clear XI</Button>
          <Button disabled>No attempts left</Button>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-8">
          <div><p className="text-muted">Shield ends in</p><Countdown label="Shield ends in" endsAt={ends?.shield ?? null} /></div>
          <RingTimer endsAt={ends?.ring ?? null} totalMs={10_000} />
          <Button variant="quiet" onClick={() => setEnds((e) => e && { ...e, ring: Date.now() + 10_000 })}>Restart ring</Button>
        </div>
      </Section>

      <Section title="Colour">
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-7">
          {swatches.map(([name, cls, use]) => (
            <li key={name}>
              <div className={`h-16 rounded-md ${cls}`} />
              <p className="mt-2 font-semibold">{name}</p>
              <p className="text-sm text-muted">{use}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Type">
        <p className="font-display text-7xl font-bold">186/5</p>
        <p className="mt-3 font-display text-4xl font-semibold">Dethroned!</p>
        <p className="mt-3 max-w-prose">Body text is Barlow at 16px. Build your XI, beat the champion and take the crown.</p>
        <p className="mt-1 text-sm text-muted">Secondary text is 14px in the muted colour.</p>
      </Section>

      <Toast open={toast} onOpenChange={setToast} message={picked ? "Virat Kohli added" : "Virat Kohli removed"} action={{ label: "Undo", onClick: () => setPicked(!picked) }} />
    </main>
  );
}
