"use client";

import Link from "next/link";
import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import { Attempts } from "@/components/game/Attempts";
import { Crown } from "@/components/game/Crown";
import { XIList } from "@/components/game/XIList";
import { HowSheet } from "@/components/shell/HowSheet";
import { SignInSheet } from "@/components/shell/SignInSheet";
import { TeamNameSheet } from "@/components/shell/TeamNameSheet";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { LoadError, LoadingRows } from "@/components/ui/States";
import { Countdown } from "@/components/ui/Timer";
import { Toast } from "@/components/ui/Toast";
import { Rivals } from "./Rivals";
import type { GameApi } from "@/lib/api/GameApi";
import { useGame, useLoad } from "@/lib/api/GameProvider";
import { LIVE } from "@/lib/backend";
import { byMargin } from "@/lib/match/view";
import { TITLE_RULES } from "@/lib/rules/title";
import { DECISION_TIMES, useSettings } from "@/lib/settings";
import { play } from "@/lib/sound";
import { formatAgo, formatHeld, type MatchSummary, type Profile as ProfileData } from "@/lib/types";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="pb-3 text-3xl">{title}</h2>
      {children}
    </section>
  );
}

export function Profile() {
  const fetch = useCallback((api: GameApi) => api.getProfile(), []);
  const { state, reload } = useLoad(fetch);
  if (state.status === "error") return <LoadError title="Your profile didn’t load" onRetry={reload} />;
  if (state.status === "loading") return <LoadingRows label="Loading your profile" />;
  return <Ready p={state.data} reload={reload} />;
}

function Ready({ p, reload }: { p: ProfileData; reload: () => void }) {
  const { api } = useGame();
  const [signIn, setSignIn] = useState(false);
  const [rename, setRename] = useState(false);
  const [team, setTeam] = useState(false);
  const [how, setHow] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [toast, setToast] = useState({ open: false, message: "" });
  const [adBusy, setAdBusy] = useState(false);
  const say = (message: string) => setToast({ open: true, message });
  const showShield = TITLE_RULES.shieldMinutes > 0 || Boolean(p.reign?.protectedUntil);

  async function onAd() {
    setAdBusy(true);
    await api.claimAdAttempt().then(() => say("1 attempt added. The preview skips the ad."), () => say("That attempt couldn’t be added. Try again."));
    setAdBusy(false);
  }

  async function signOut() {
    await api.signOut().then(() => setLeaving(false), () => say("You’re still signed in. Try again."));
  }

  return (
    <div className="flex flex-col gap-10 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          {p.reign && <p className="flex items-center gap-2 font-medium text-crown"><Crown className="size-5 text-crown" />Champion</p>}
          <h1 className="text-5xl sm:text-6xl">{p.viewer ? p.viewer.name : "Guest"}</h1>
          {p.viewer && <p className="text-lg text-muted">Plays as <span className="text-chalk">{p.viewer.teamName ?? `${p.viewer.name}’s XI`}</span></p>}
          {!p.viewer && <p className="max-w-prose text-lg">Sign in to challenge for the crown and keep your record.</p>}
        </div>
        {p.viewer ? (
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => setTeam(true)}>{p.viewer.teamName ? "Change team name" : "Name your team"}</Button>
            <Button variant="secondary" onClick={() => setRename(true)}>Change name</Button>
          </div>
        ) : <Button onClick={() => setSignIn(true)}>Sign in</Button>}
      </div>

      {p.reign && (
        <Section id="reign" title="Your reign">
          <dl className={`grid gap-px overflow-hidden rounded-md bg-rule ${showShield ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
            <div className="bg-board p-4"><dt className="text-muted">Title defences</dt><dd className="font-display text-5xl font-bold text-crown">{p.reign.defences}</dd></div>
            <div className="bg-board p-4"><dt className="text-muted">At No. 1 for</dt><dd className="font-display text-4xl font-semibold">{formatHeld(p.now - p.reign.since)}</dd></div>
            {showShield && <div className="bg-board p-4">
              <dt className="text-muted">Shield</dt>
              <dd>{p.reign.protectedUntil ? <Countdown endsAt={p.reign.protectedUntil} label="Shield time left" onEnd={reload} /> : <span className="font-display text-4xl font-semibold">Ended</span>}</dd>
            </div>}
          </dl>
        </Section>
      )}

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-12">
        <div className="flex flex-col gap-10">
          <Section id="record" title="Record">
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md bg-rule sm:grid-cols-4">
              {([["Title wins", p.titleWins, ""], ["Best reign", p.bestReign, p.bestReign === 1 ? "defence" : "defences"], ["Matches", p.played, ""], ["Won", p.won, ""]] as const).map(([k, v, unit]) => (
                <div key={k} className="bg-board p-4">
                  <dt className="text-muted">{k}</dt>
                  <dd className="font-display text-4xl font-semibold">{v}{unit && <span className="pl-1.5 font-body text-base font-normal text-muted">{unit}</span>}</dd>
                </div>
              ))}
            </dl>
          </Section>

          {p.viewer && <Rivals />}

          <Section id="history" title="Matches">
            {p.history.length === 0 ? (
              <div className="flex flex-col items-start gap-3 rounded-md bg-board p-5">
                <p>No matches yet. Practice is free and needs no sign-in.</p>
                <ButtonLink href="/practice" variant="secondary">Play a practice match</ButtonLink>
              </div>
            ) : (
              <ul className="border-y border-rule">{p.history.map((m) => <HistoryRow key={m.id} m={m} now={p.now} />)}</ul>
            )}
          </Section>
        </div>

        <div className="flex flex-col gap-10">
          {p.viewer && p.attempts.limited && (
            <Section id="attempts" title="Attempts">
              <div className="flex flex-col gap-3 rounded-md bg-board p-4">
                <div className="flex items-center justify-between gap-4">
                  <Attempts left={p.attempts.left} max={p.attempts.max} />
                  {p.attempts.nextAt && <span className="flex items-center gap-3 text-sm text-muted">Next in <Countdown key={p.attempts.nextAt} endsAt={p.attempts.nextAt} label="Time to next attempt" onEnd={reload} /></span>}
                </div>
                <Button variant="secondary" full onClick={onAd} disabled={adBusy || p.attempts.adsLeft === 0 || p.attempts.left >= p.attempts.max}>
                  {p.attempts.left >= p.attempts.max ? "Attempts are full" : p.attempts.adsLeft === 0 ? "No more ad attempts today" : adBusy ? "Adding attempt…" : `Watch an ad for 1 attempt (${p.attempts.adsLeft} left today)`}
                </Button>
              </div>
            </Section>
          )}
          {p.lastLostXI && (
            <Section id="lost" title="Last losing XI">
              <details className="rounded-md bg-board p-4">
                <summary className="min-h-11 cursor-pointer font-semibold">Change at least 3 of these to challenge again</summary>
                <XIList players={p.lastLostXI} side="challenger" compact />
              </details>
            </Section>
          )}
          <SettingsPanel />
          <Section id="about" title="About">
            <div className="flex flex-col items-start gap-1">
              <Button variant="quiet" onClick={() => setHow(true)}>How it works</Button>
              {p.viewer && <Button variant="quiet" onClick={() => (LIVE ? setLeaving(true) : void signOut())}>Sign out</Button>}
              <p className="pt-2 text-sm text-muted">
                Ratings use ball-by-ball data from <a className="underline underline-offset-4" href="https://cricsheet.org">Cricsheet</a> (<a className="underline underline-offset-4" href="https://opendatacommons.org/licenses/by/1-0/">ODC-BY</a>) and player facts from <a className="underline underline-offset-4" href="https://en.wikipedia.org">Wikipedia</a>. Cricket Crown isn’t linked to the IPL, its teams or its players.
              </p>
            </div>
          </Section>
        </div>
      </div>

      <SignInSheet open={signIn} onOpenChange={setSignIn} />
      <HowSheet open={how} onOpenChange={setHow} />
      <Sheet open={leaving} onOpenChange={setLeaving} title="Sign out for good?" description="Your account stays in this browser until Google sign-in arrives. If you sign out, you can’t get back into it.">
        <div className="flex flex-col gap-3">
          <Button full onClick={signOut}>Sign out</Button>
          <Button full variant="secondary" onClick={() => setLeaving(false)}>Stay signed in</Button>
        </div>
      </Sheet>
      {p.viewer && <TeamNameSheet key={`team-${p.viewer.teamName}`} name={p.viewer.name} current={p.viewer.teamName} open={team} onOpenChange={setTeam} onDone={() => { say("Team name saved"); reload(); }} />}
      {p.viewer && <RenameSheet key={p.viewer.name} name={p.viewer.name} open={rename} onOpenChange={setRename} onDone={() => say("Name changed")} />}
      <Toast open={toast.open} onOpenChange={(open) => setToast({ ...toast, open })} message={toast.message} />
    </div>
  );
}

function HistoryRow({ m, now }: { m: MatchSummary; now: number }) {
  const what = m.outcome === "won" ? "Beat" : m.outcome === "lost" ? "Lost to" : "Exhibition v";
  return (
    <li className="border-b border-rule last:border-b-0">
      <Link href={`/result/${m.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 px-2 py-3 hover:bg-board">
        <span className="flex items-center gap-2 font-medium">
          {m.kind === "title" && m.outcome === "won" && <Crown className="size-4 shrink-0 text-crown" />}
          {what} {m.opponent}{m.outcome !== "exhibition" && ` ${byMargin(m.margin)}`}
        </span>
        <span className="text-right font-display text-2xl font-semibold"><span className="sr-only">You </span>{m.myScore}<span className="px-2 text-base font-medium text-muted">v</span><span className="sr-only">Opponent </span>{m.theirScore}</span>
        <span className="text-sm text-muted">{m.kind === "title" ? "Title match" : "Practice"}</span>
        <span className="text-right text-sm text-muted">{formatAgo(m.at, now)}</span>
      </Link>
    </li>
  );
}

function SettingsPanel() {
  const { sound, reducedMotion, decisionSeconds, set } = useSettings();
  const check = "flex min-h-12 cursor-pointer items-center justify-between gap-4 border-b border-rule";
  return (
    <Section id="settings" title="Settings">
      <div className="rounded-md bg-board px-4 pb-4">
        <label className={check}>
          Match sounds
          <input type="checkbox" className="size-5 accent-chalk" checked={sound} onChange={(e) => { set({ sound: e.target.checked }); if (e.target.checked) play("four"); }} />
        </label>
        <label className={check}>
          Reduce motion
          <input type="checkbox" className="size-5 accent-chalk" checked={reducedMotion} onChange={(e) => set({ reducedMotion: e.target.checked })} />
        </label>
        <fieldset className="pt-3">
          <legend className="float-left pb-2">Time for tactical calls</legend>
          <div className="clear-both flex rounded-md border border-control">
            {DECISION_TIMES.map((s) => (
              <label key={s} className={`grid min-h-11 flex-1 cursor-pointer place-items-center rounded-sm font-semibold has-focus-visible:outline-3 has-focus-visible:outline-chalk ${decisionSeconds === s ? "bg-chalk text-ground" : "hover:bg-board-raised"}`}>
                <input type="radio" name="decision" className="sr-only" checked={decisionSeconds === s} onChange={() => set({ decisionSeconds: s })} />
                {s === 0 ? "No limit" : `${s} sec`}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </Section>
  );
}

function RenameSheet({ name, open, onOpenChange, onDone }: { name: string; open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const { api } = useGame();
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const clean = value.trim();
    if (clean.length < 2) return setError("Enter at least 2 characters.");
    setBusy(true);
    try {
      await api.rename(clean);
      onOpenChange(false);
      onDone();
    } catch {
      setError("Your name didn’t change. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Change name" description="Other players see this name when you challenge or hold the crown.">
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        <label htmlFor="rename" className="font-medium">Display name</label>
        <input id="rename" value={value} onChange={(e) => { setValue(e.target.value); setError(null); }} maxLength={20} autoComplete="nickname" aria-invalid={error !== null} aria-describedby={error ? "rename-error" : undefined} className="min-h-12 rounded-md border border-control bg-ground px-4" />
        {error && <p id="rename-error" role="alert" className="text-ball-text">{error}</p>}
        <Button full type="submit" disabled={busy}>{busy ? "Saving…" : "Save name"}</Button>
      </form>
    </Sheet>
  );
}
