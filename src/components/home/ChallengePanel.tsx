"use client";

import { Button, ButtonLink } from "@/components/ui/Button";
import { Countdown } from "@/components/ui/Timer";
import type { HomeState } from "@/lib/types";

type Props = {
  data: HomeState;
  onSignIn: () => void;
  onShieldEnd: () => void;
  onSetupEnd: () => void;
  onAttemptReady: () => void;
  onAd: () => void;
  adBusy: boolean;
};

function Clock({ text, label, endsAt, onEnd }: { text: string; label: string; endsAt: number; onEnd: () => void }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-md border border-rule bg-board px-4 py-3">
      <span className="font-medium">{text}</span>
      <Countdown endsAt={endsAt} label={label} onEnd={onEnd} />
    </div>
  );
}

type BlockedProps = Omit<Props, "onSignIn">;

/** Why the crown can't be challenged right now, with what to do instead. Null when it can. */
export function ChallengeBlocked({ data, onShieldEnd, onSetupEnd, onAttemptReady, onAd, adBusy }: BlockedProps) {
  const { champion: c, attempts: a, viewerIsChampion } = data;

  if (c.setupUntil) {
    return (
      <div className="flex flex-col gap-3">
        <Clock
          key={c.setupUntil}
          text={c.setupStage === "ground" ? (viewerIsChampion ? "Pick your ground within" : "Groundstaff preparing. Ground picked within") : viewerIsChampion ? "Lock in your XI within" : "Groundstaff preparing. Challenges open within"}
          label={c.setupStage === "ground" ? "Time left to pick a ground" : "Setup time left"}
          endsAt={c.setupUntil}
          onEnd={onSetupEnd}
        />
        {viewerIsChampion ? <ButtonLink href="/defend" full>{c.setupStage === "ground" ? "Pick your ground" : "Choose your XI"}</ButtonLink> : <ButtonLink href="/practice" full>Practise while you wait</ButtonLink>}
      </div>
    );
  }

  if (viewerIsChampion || c.protectedUntil) {
    return (
      <div className="flex flex-col gap-3">
        {c.protectedUntil && (
          <Clock
            key={c.protectedUntil}
            text={viewerIsChampion ? "Your title is protected for" : "Challenges reopen in"}
            label="Shield time left"
            endsAt={c.protectedUntil}
            onEnd={onShieldEnd}
          />
        )}
        <ButtonLink href="/practice" full>{viewerIsChampion ? "Practise another XI" : "Practise while you wait"}</ButtonLink>
      </div>
    );
  }
  if (a.left === 0) {
    return (
      <div className="flex flex-col gap-3">
        {a.nextAt && <Clock key={a.nextAt} text="No attempts left. Next one in" label="Time to next attempt" endsAt={a.nextAt} onEnd={onAttemptReady} />}
        <Button full onClick={onAd} disabled={adBusy || a.adsLeft === 0}>
          {a.adsLeft === 0 ? "No more ad attempts today" : adBusy ? "Adding attempt…" : "Watch an ad for 1 attempt"}
        </Button>
        <ButtonLink href="/practice" full variant="secondary">Practise meanwhile</ButtonLink>
      </div>
    );
  }
  return null;
}

/** What the viewer can do about the crown right now. */
export function ChallengePanel({ onSignIn, ...props }: Props) {
  const { attempts: a, viewer, viewerIsChampion, activeMatch, champion: c } = props.data;
  if (activeMatch) {
    return (
      <div className="flex flex-col gap-3">
        <ButtonLink href={`/match/${activeMatch}`} full>Return to your match</ButtonLink>
        <p className="text-sm text-muted">Your title match is still going.</p>
      </div>
    );
  }
  if (viewerIsChampion || c.protectedUntil || c.setupUntil || a.left === 0) return <ChallengeBlocked {...props} />;
  return (
    <div className="flex flex-col gap-3">
      {viewer ? <ButtonLink href="/build" full>Challenge for the crown</ButtonLink> : <Button full onClick={onSignIn}>Challenge for the crown</Button>}
      <ButtonLink href="/practice" full variant="secondary">Practise first</ButtonLink>
      <p className="text-sm text-muted">
        {!viewer
          ? "Challenging needs a sign-in. Practice doesn’t."
          : a.limited
            ? `A challenge uses 1 of your ${a.left} ${a.left === 1 ? "attempt" : "attempts"}. Practice is free.`
            : "Challenge as often as you like. If you lose, change at least 3 players first."}
      </p>
    </div>
  );
}
