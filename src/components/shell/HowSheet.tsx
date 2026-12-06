"use client";

import { steps } from "@/components/home/HowItWorks";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { TITLE_RULES } from "@/lib/rules/title";

const minutes = (n: number) => `${n} ${n === 1 ? "minute" : "minutes"}`;

const rules = [
  "₹100cr, 11 players, at most 4 from overseas, at least 1 keeper and 5 who can bowl.",
  TITLE_RULES.limitAttempts ? "5 attempts. One comes back every 15 minutes. Practice never uses one." : "Challenge as often as you like. Practice is free too.",
  "Lose with an XI and you change at least 3 players before challenging again.",
  `A new champion has ${minutes(TITLE_RULES.groundMinutes)} to pick one of five grounds to defend on, not the one they won on. Then ${minutes(TITLE_RULES.squadMinutes)} to change up to ${TITLE_RULES.squadChanges} players in their XI.`,
  TITLE_RULES.shieldMinutes > 0 ? `A new champion gets a ${TITLE_RULES.shieldMinutes}-minute shield. Ties go to a Super Over.` : "Ties go to a Super Over.",
];

export function HowSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="How to take the crown" description="One match decides who is No. 1.">
      <ol className="flex flex-col gap-5">
        {steps.map(([name, text], i) => (
          <li key={name} className="flex gap-4">
            <span aria-hidden className="w-7 font-display text-5xl font-bold leading-none text-muted">{i + 1}</span>
            <div>
              <h3 className="text-2xl">{name}</h3>
              <p className="mt-1 text-muted">{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <h3 className="mt-6 text-2xl">The rules</h3>
      <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">{rules.map((r) => <li key={r}>{r}</li>)}</ul>
      <Button full className="mt-6" onClick={() => onOpenChange(false)}>Got it</Button>
    </Sheet>
  );
}
