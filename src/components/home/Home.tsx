"use client";

import { useCallback, useEffect, useState } from "react";
import { HowSheet } from "@/components/shell/HowSheet";
import { SignInSheet } from "@/components/shell/SignInSheet";
import { Button } from "@/components/ui/Button";
import { Toast } from "@/components/ui/Toast";
import { useGame } from "@/lib/api/GameProvider";
import { LIVE } from "@/lib/backend";
import { TITLE_RULES } from "@/lib/rules/title";
import type { HomeState } from "@/lib/types";
import { ChallengePanel } from "./ChallengePanel";
import { ChampionBoard } from "./ChampionBoard";
import { HowItWorks } from "./HowItWorks";
import { RecentChallenges } from "./RecentChallenges";
import { TableTop } from "./TableTop";

function headline({ champion: c, viewerIsChampion }: HomeState): [string, string] {
  if (viewerIsChampion && c.setupStage === "ground") return ["You hold the crown", "Pick the ground you’ll defend on. If you don’t in time, one is picked for you and you keep your winning XI."];
  if (viewerIsChampion && c.setupStage === "squad") return ["You hold the crown", `Keep your winning XI or change up to ${TITLE_RULES.squadChanges} players. Challenges open when you lock it in.`];
  if (viewerIsChampion) return ["You hold the crown", "Your team plays every challenge for you. You stay No. 1 until someone beats it."];
  if (c.setupStage === "ground") return [`${c.name} just took the crown`, "They’re picking the ground to defend on, then their XI. Challenges open in a few minutes."];
  if (c.setupStage === "squad") return [`${c.name} just took the crown`, "Their ground is picked and they’re choosing their XI. Challenges open as soon as they lock it in."];
  if (c.protectedUntil) return [`${c.name} just took the crown`, "New champions get a short shield. You can challenge as soon as it ends."];
  return [`${c.name} holds the crown`, `Pick 11 players, beat ${c.name}’s team in one T20 match, and you become No. 1.`];
}

const INTRO = "cricket-crown-intro";

function Skeleton() {
  return (
    <div role="status" className="grid gap-8 py-10 lg:grid-cols-2 lg:gap-16 lg:py-16">
      <span className="sr-only">Loading the champion</span>
      <div className="flex flex-col gap-4">
        <div className="h-24 rounded-md bg-board" />
        <div className="h-12 rounded-md bg-board" />
        <div className="h-12 rounded-md bg-board" />
      </div>
      <div className="h-40 rounded-md bg-board lg:h-[36rem]" />
    </div>
  );
}

export function Home() {
  const { api, home, refresh, reload } = useGame();
  const [signIn, setSignIn] = useState(false);
  const [adBusy, setAdBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [toastOpen, setToastOpen] = useState(false);
  const [intro, setIntro] = useState(false);

  // First visit only.
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        if (localStorage.getItem(INTRO)) return;
        localStorage.setItem(INTRO, "seen");
        setIntro(true);
      } catch {
        // Storage blocked: the same three steps are on the page.
      }
    }, 600);
    return () => clearTimeout(t);
  }, []);

  const say = useCallback((m: string) => {
    setToast(m);
    setToastOpen(true);
  }, []);
  const viewerIsChampion = home.status === "ready" && home.data.viewerIsChampion;
  const onShieldEnd = useCallback(() => {
    say(viewerIsChampion ? "Your shield has ended. Challengers can play you now." : "Challenges are open again.");
    refresh();
  }, [say, refresh, viewerIsChampion]);
  const onSetupEnd = useCallback(() => {
    say(viewerIsChampion ? "Your ground and XI are locked in. Challengers can play you now." : "Challenges are open.");
    refresh();
  }, [say, refresh, viewerIsChampion]);
  const onAttemptReady = useCallback(() => {
    say("You have a new attempt.");
    refresh();
  }, [say, refresh]);

  async function onAd() {
    setAdBusy(true);
    try {
      await api.claimAdAttempt();
      say("1 attempt added. The preview skips the ad.");
    } catch {
      say("That attempt couldn’t be added. Try again.");
    } finally {
      setAdBusy(false);
    }
  }

  if (home.status === "error") {
    return (
      <div className="flex flex-col items-start gap-5 py-16">
        <h1 className="text-5xl">The champion didn’t load</h1>
        <p className="text-muted">Check your connection, then try again.</p>
        <Button onClick={reload}>Try again</Button>
      </div>
    );
  }

  const data = home.status === "ready" ? home.data : null;
  const [title, text] = data ? headline(data) : ["", ""];

  return (
    <>
      {data ? (
        <div className="grid gap-8 py-8 lg:grid-cols-2 lg:gap-16 lg:py-10">
          <div className="flex flex-col gap-6 lg:justify-center lg:pb-10">
            <h1 className="text-6xl font-bold leading-[0.95] sm:text-7xl lg:text-8xl">{title}</h1>
            <p className="max-w-md text-lg">{text}</p>
            <div className="max-w-md">
              <ChallengePanel data={data} onSignIn={() => setSignIn(true)} onShieldEnd={onShieldEnd} onSetupEnd={onSetupEnd} onAttemptReady={onAttemptReady} onAd={onAd} adBusy={adBusy} />
            </div>
          </div>
          <ChampionBoard champion={data.champion} />
        </div>
      ) : (
        <Skeleton />
      )}

      <div className="flex flex-col gap-14 pt-4">
        <HowItWorks />
        {data && (
          <div className="grid gap-14 lg:grid-cols-2 lg:gap-16">
            <TableTop />
            <RecentChallenges items={data.recent} now={data.now} />
          </div>
        )}
        <p className="text-sm text-muted">
          {LIVE ? "Beta version. Some champions and challenges are samples." : "Preview version. Users and results are samples."} Player ratings use ball-by-ball data from <a className="underline underline-offset-4" href="https://cricsheet.org">Cricsheet</a> (<a className="underline underline-offset-4" href="https://opendatacommons.org/licenses/by/1-0/">ODC-BY</a>) and player facts from <a className="underline underline-offset-4" href="https://en.wikipedia.org">Wikipedia</a>.
        </p>
      </div>

      <SignInSheet open={signIn} onOpenChange={setSignIn} next="/build" />
      <HowSheet open={intro} onOpenChange={setIntro} />
      <Toast open={toastOpen} onOpenChange={setToastOpen} message={toast ?? ""} />
    </>
  );
}
