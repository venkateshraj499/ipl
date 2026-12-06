"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PlayerCard } from "@/components/game/PlayerCard";
import { SignInSheet } from "@/components/shell/SignInSheet";
import { LoadError, LoadingRows, OpenMatch } from "@/components/ui/States";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Sheet } from "@/components/ui/Sheet";
import { Toast } from "@/components/ui/Toast";
import { possessive } from "@/lib/names";
import { useBuild, useGame } from "@/lib/api/GameProvider";
import { withVs } from "@/lib/routes";
import { BANDS, bandOf, MARQUEE } from "@/lib/tiers";
import { availability, changesMade, changesNeeded, contextOf, fillXI, RULES, tally, teamIssues } from "@/lib/rules/team";
import { SetupClock } from "@/components/defend/SetupClock";
import { TITLE_RULES } from "@/lib/rules/title";
import { PitchIcon } from "@/components/game/Ground";
import { helps } from "@/lib/match/fit";
import { groundOf } from "@/lib/match/grounds";
import { type BuildState, DEFEND, type HomeState, type Player } from "@/lib/types";
import { FilterFields, selectClass } from "./FilterFields";
import { activeCount, applyFilters, NO_FILTERS, type Filters } from "./filters";
import { PlayerDetails } from "./PlayerDetails";
import { TeamPanel } from "./TeamPanel";
import { TeamMessage, TeamStatus } from "./TeamStatus";

const ROLES: [Filters["role"], string][] = [["ALL", "All"], ["BAT", "Batters"], ["WK", "Keepers"], ["AR", "All-rounders"], ["BOWL", "Bowlers"]];
const PAGE = 30;

export function Builder({ vs }: { vs: string | null }) {
  const { home, reload: reloadHome } = useGame();
  const { state: build, reload } = useBuild(vs);

  if (home.status === "error" || build.status === "error") {
    return <LoadError title="The players didn’t load" onRetry={() => { reloadHome(); reload(); }} error={build.status === "error" ? build.error : null} />;
  }
  if (home.status === "loading" || build.status === "loading") return <LoadingRows label="Loading players" rows={6} />;
  if (vs === null && home.data.activeMatch) return <OpenMatch id={home.data.activeMatch} />;
  const stage = home.data.viewerIsChampion ? home.data.champion.setupStage : null;
  if ((vs === null && home.data.viewerIsChampion) || (vs === DEFEND && stage !== "squad")) {
    return (
      <div className="flex flex-col items-start gap-5 py-16">
        <h1 className="text-5xl">{home.data.viewerIsChampion ? "You hold the crown" : "Only the champion builds a defence"}</h1>
        <p className="max-w-prose text-muted">
          {stage === "ground"
            ? `Pick your ground first. Then you can change up to ${TITLE_RULES.squadChanges} players in your XI.`
            : stage === "squad"
              ? "Choose the XI you defend with before your time runs out."
              : home.data.viewerIsChampion ? "Your XI defends the title as it is. You can build a new one to challenge with if you lose it." : "Win the crown and you’ll choose the XI to defend it with."}
        </p>
        {stage ? <ButtonLink href="/defend">{stage === "ground" ? "Pick your ground" : "Choose your XI"}</ButtonLink> : <ButtonLink href="/" variant="secondary">Back to Home</ButtonLink>}
      </div>
    );
  }
  return <BuilderReady home={home.data} build={build.data} vs={vs} />;
}

function BuilderReady({ home, build, vs }: { home: HomeState; build: BuildState; vs: string | null }) {
  const { api } = useGame();
  const router = useRouter();
  const opponent = build.opponent;
  const next = withVs("/setup", vs);
  const byId = useMemo(() => new Map(build.players.map((p) => [p.id, p])), [build.players]);
  const [ids, setIds] = useState<string[]>(() => build.draft.filter((id) => byId.has(id)));
  const [seenDraft, setSeenDraft] = useState(build.draft);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<Player | null>(null);
  const [showIssues, setShowIssues] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [toast, setToast] = useState<{ message: string; undo: string[] | null }>({ message: "", undo: null });
  const [toastOpen, setToastOpen] = useState(false);
  const [xiSheet, setXiSheet] = useState(false);

  // A different draft arriving from the API (for example another account) replaces this one.
  if (seenDraft !== build.draft) {
    setSeenDraft(build.draft);
    setIds(build.draft.filter((id) => byId.has(id)));
  }

  const xi = useMemo(() => ids.flatMap((id) => byId.get(id) ?? []), [ids, byId]);
  const ctx = useMemo(() => contextOf(build), [build]);
  const t = tally(xi);
  const issues = teamIssues(xi, ctx);
  const taken = xi.filter((p) => ctx.locked.has(p.id));
  const toChange = changesNeeded(ids, build.lostXIs);
  const ground = build.ground ? groundOf(build.ground) : null;
  const defending = vs === DEFEND;
  const keep = ctx.keep;
  const made = changesMade(ids, ctx);
  const shown = useMemo(() => applyFilters(build.players, filters, (p) => availability(p, xi, ctx).state === "open", build.ground), [build.players, filters, xi, ctx, build.ground]);

  function save(next: string[]) {
    setIds(next);
    if (showIssues && teamIssues(next.flatMap((id) => byId.get(id) ?? []), ctx).length === 0) setShowIssues(false);
    api.saveDraft(next, vs).then(() => setSaveFailed(false), () => setSaveFailed(true));
  }
  function say(message: string, undo: string[] | null = null) {
    setXiSheet(false); // The toast must be reachable.
    setToast({ message, undo });
    setToastOpen(true);
  }
  function toggle(p: Player) {
    const a = availability(p, xi, ctx);
    if (a.state === "picked") save(ids.filter((id) => id !== p.id));
    else if (a.state === "open") save([...ids, p.id]);
  }
  function clear() {
    const before = ids;
    // A new champion starts again from the XI they won with.
    save(keep ? [...keep.from] : []);
    say(keep ? "Back to your winning XI" : "XI cleared", before);
  }
  function fill() {
    const before = ids;
    const full = fillXI(xi, build.players, ctx);
    if (!full) {
      say("These players can’t be completed within the rules. Remove one and try again.");
      return;
    }
    save(full.map((p) => p.id));
    say(`${full.length - xi.length} ${full.length - xi.length === 1 ? "player" : "players"} added`, before);
  }
  function dropTaken() {
    const before = ids;
    save(ids.filter((id) => !ctx.locked.has(id)));
    say(`${possessive(opponent.name)} players removed`, before);
  }
  function change(f: Filters) {
    setFilters(f);
    setLimit(PAGE);
  }
  function proceed() {
    if (issues.length) {
      setShowIssues(true);
      // Phone and desktop each have a copy; focus the one on screen.
      requestAnimationFrame(() => [...document.querySelectorAll<HTMLElement>("[data-issues]")].find((e) => e.getClientRects().length > 0)?.focus());
      return;
    }
    if (vs === null && !home.viewer) setSignIn(true);
    else router.push(next);
  }

  const card = (p: Player, marquee: boolean, grouped: boolean) => (
    <li key={p.id} className={marquee ? "last:odd:col-span-2" : undefined}>
      <PlayerCard
        player={p} marquee={marquee} grouped={grouped} opponent={vs === null ? "the champion" : opponent.name} availability={availability(p, xi, ctx)} onToggle={() => toggle(p)} onOpen={() => setOpen(p)}
        suits={ground && helps(p, ground.id) ? ground.name : null}
      />
    </li>
  );
  // Price order is split into bands, so the big names stand apart. Any other order is one plain list.
  const page = shown.slice(0, limit);
  const banded = !filters.query && (filters.sort === "price" || filters.sort === "cheap");
  const groups = banded
    ? (filters.sort === "price" ? BANDS : BANDS.toReversed()).map((b) => ({ name: b.name as string | null, range: b.range as string, marquee: b.from === MARQUEE, players: page.filter((p) => bandOf(p.priceCr) === b) })).filter((g) => g.players.length > 0)
    : [{ name: null, range: "", marquee: false, players: page }];

  const active = activeCount(filters);
  const status = <TeamStatus xi={xi} />;
  const message = <TeamMessage xi={xi} issues={issues} />;
  const ready = issues.length === 0;
  const issueList = showIssues && issues.length > 0 && (
    <div data-issues tabIndex={-1} role="alert" className="rounded-md border border-ball-text bg-ground p-3">
      <p className="font-semibold">Before you continue</p>
      <ul className="mt-1 list-disc pl-5">{issues.map((i) => <li key={i}>{i}</li>)}</ul>
    </div>
  );
  const need = (role: Filters["role"]) => {
    setXiSheet(false);
    change({ ...NO_FILTERS, sort: filters.sort, role, available: true });
  };
  const panel = <TeamPanel xi={xi} opponent={opponent} onRemove={toggle} onOpen={setOpen} onNeed={need} />;
  const tools = (
    <div className="flex gap-2">
      <Button variant="secondary" compact className="flex-1" onClick={fill} disabled={t.count >= RULES.size || taken.length > 0}>{t.count ? "Fill the rest" : "Pick for me"}</Button>
      {keep ? (
        <Button variant="secondary" compact className="flex-1" onClick={clear} disabled={made === 0 && t.count === RULES.size}>Undo changes</Button>
      ) : (
        <Button variant="secondary" compact className="flex-1" onClick={clear} disabled={t.count === 0}>Clear XI</Button>
      )}
    </div>
  );

  return (
    <div className="pb-40 lg:pb-8">
      <div className="flex flex-col gap-x-6 gap-y-1 pb-4 pt-5 lg:flex-row lg:items-baseline">
        <h1 className="text-4xl lg:text-5xl">{defending ? "Build your defending XI" : "Build your XI"}</h1>
        <p className="text-muted">
          {defending && keep
            ? `Change up to ${keep.changes} players from the XI you won with. The same ₹${RULES.budget}cr and rules apply.`
            : vs === null
              ? `Pick 11 players to beat ${opponent.name}’s team. Everyone gets the same ₹${RULES.budget}cr.`
              : `Practise against ${opponent.teamName}. It’s free, and the crown isn’t at stake.`}
        </p>
      </div>
      {defending && <SetupClock className="mb-4" />}
      {keep && (
        <p role="status" className="mb-4 rounded-md border border-rule bg-board p-4">
          {made === 0 && t.count === RULES.size ? "This is the XI you won with. Remove a player to make a change." : `${made} of ${keep.changes} changes made.`}
        </p>
      )}
      {ground && (
        <p className="mb-4 flex items-start gap-2 rounded-md border border-rule bg-board p-3">
          <PitchIcon className="mt-1 size-4 shrink-0 text-muted" />
          <span>
            <strong className="font-semibold">{defending ? `You defend at the ${ground.name}.` : vs === null ? `${possessive(opponent.name)} ground: the ${ground.name}.` : `Practice starts at the ${ground.name}.`}</strong> {ground.about} It helps {ground.helps}.
          </span>
        </p>
      )}

      {taken.length > 0 && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-crown bg-board p-4">
          <p>
            <strong className="font-semibold">{vs === null ? `New champion: ${opponent.name}.` : `${opponent.teamName} has some of your players.`}</strong> {taken.length} of your players {taken.length === 1 ? "is" : "are"} {vs === null ? "now " : ""}locked: {taken.map((p) => p.name).join(", ")}.
          </p>
          <Button variant="secondary" onClick={dropTaken}>Remove {taken.length === 1 ? "this player" : "these players"}</Button>
        </div>
      )}
      {build.lostXIs.length > 0 && toChange > 0 && (
        <p role="status" className="mb-4 rounded-md border border-rule bg-board p-4">
          Change {toChange} more {toChange === 1 ? "player" : "players"} from your losing XI to challenge again.
        </p>
      )}
      {saveFailed && <p role="status" className="mb-4 text-ball-text">Your XI isn’t being saved on this device. It will be lost if you close the page.</p>}

      <div className="sticky top-0 z-20 -mx-4 bg-ground px-4 py-2 sm:-mx-6 sm:px-6 lg:hidden"><div className="paper rounded-md">{status}</div></div>

      <div className="grid gap-8 lg:grid-cols-[12rem_minmax(0,1fr)_22rem]">
        <aside aria-label="Filters" className="hidden lg:block">
          <div className="sticky top-4 flex flex-col gap-4">
            <h2 className="text-2xl">Filters</h2>
            <FilterFields value={filters} onChange={change} idPrefix="rail" />
            {active > 0 && <Button variant="quiet" className="self-start" onClick={() => change({ ...NO_FILTERS, query: filters.query, role: filters.role, sort: filters.sort })}>Clear filters</Button>}
          </div>
        </aside>

        <section aria-labelledby="players" className="min-w-0 pt-2 lg:pt-0">
          <div className="flex flex-col gap-3 pb-3">
            <div className="flex gap-2">
              <label htmlFor="search" className="sr-only">Search players</label>
              <input id="search" type="search" value={filters.query} onChange={(e) => change({ ...filters, query: e.target.value })} placeholder="Search players" className="min-h-11 min-w-0 flex-1 rounded-md border border-control bg-ground px-4 placeholder:text-muted" />
              <div className="lg:hidden">
                <Sheet trigger={<Button variant="secondary" compact className="min-h-11">Filters{active > 0 && ` (${active})`}</Button>} title="Filters" description={`${shown.length} players match`}>
                  <FilterFields value={filters} onChange={change} idPrefix="sheet" />
                  {active > 0 && <Button variant="quiet" className="mt-4" onClick={() => change({ ...NO_FILTERS, query: filters.query, role: filters.role, sort: filters.sort })}>Clear filters</Button>}
                </Sheet>
              </div>
            </div>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-1" role="group" aria-label="Role">
              {ROLES.map(([r, name]) => <Chip key={r} label={name} selected={filters.role === r} onClick={() => change({ ...filters, role: r })} />)}
              {ground && <Chip label={`Suits the ${ground.name}`} selected={filters.suits} onClick={() => change({ ...filters, suits: !filters.suits })} />}
            </div>
            <div className="flex items-center justify-between gap-3">
              <h2 id="players" className="text-xl"><span aria-live="polite">{shown.length} {shown.length === 1 ? "player" : "players"}</span></h2>
              <div className="flex items-center gap-2">
                <label htmlFor="sort" className="text-sm text-muted">Sort</label>
                <select id="sort" value={filters.sort} onChange={(e) => change({ ...filters, sort: e.target.value as Filters["sort"] })} className={selectClass}>
                  <option value="price">Highest price</option>
                  <option value="cheap">Lowest price</option>
                  <option value="bat">Batting rating</option>
                  <option value="bowl">Bowling rating</option>
                  <option value="matches">Most matches</option>
                </select>
              </div>
            </div>
          </div>
          {shown.length === 0 ? (
            <div className="flex flex-col items-start gap-3 rounded-md bg-board p-5">
              <p>No players match.</p>
              <Button variant="secondary" onClick={() => change({ ...NO_FILTERS, sort: filters.sort })}>Clear search and filters</Button>
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              {groups.map((g) => (
                <div key={g.name ?? "all"}>
                  {g.name && (
                    <h3 className="mb-2 flex items-baseline gap-2 text-2xl">
                      {g.name} <span className="font-body text-sm font-normal text-muted">{g.range}</span>
                    </h3>
                  )}
                  <ul className={g.marquee ? "grid grid-cols-2 gap-2" : "flex flex-col gap-1.5"}>{g.players.map((p) => card(p, g.marquee, g.name !== null))}</ul>
                </div>
              ))}
            </div>
          )}
          {shown.length > limit && <Button variant="secondary" full className="mt-3" onClick={() => setLimit(limit + PAGE)}>Show more ({shown.length - limit} left)</Button>}
        </section>

        <aside aria-label="Your team" className="hidden lg:block">
          <div className="sticky top-2 flex max-h-[calc(100dvh-1rem)] flex-col gap-2">
            <div className="paper min-h-32 overflow-y-auto rounded-md">{status}{panel}</div>
            {message}
            {issueList}
            <Button full variant={ready ? "primary" : "secondary"} onClick={proceed}>Continue</Button>
            {tools}
          </div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 flex flex-col gap-2 border-t border-rule bg-board px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 lg:hidden">
        {!showIssues && message}
        {issueList}
        <div className="flex gap-2">
          <Sheet open={xiSheet} onOpenChange={setXiSheet} trigger={<Button variant="secondary" compact className="flex-1">View XI ({t.count})</Button>} title="Your XI" description={`₹${t.left.toFixed(1)}cr left`}>
            <div className="flex flex-col gap-3"><div className="paper rounded-md">{panel}</div>{tools}</div>
          </Sheet>
          {t.count < RULES.size && taken.length === 0 && <Button variant="secondary" compact className="flex-1" onClick={fill}>{t.count ? "Fill the rest" : "Pick for me"}</Button>}
          <Button variant={ready ? "primary" : "secondary"} compact className="flex-1" onClick={proceed}>Continue</Button>
        </div>
      </div>

      <PlayerDetails player={open} opponent={vs === null ? "the champion" : opponent.name} availability={open ? availability(open, xi, ctx) : { state: "open" }} onClose={() => setOpen(null)} onToggle={toggle} />
      <SignInSheet open={signIn} onOpenChange={setSignIn} next={next} />
      <Toast open={toastOpen} onOpenChange={setToastOpen} message={toast.message} action={toast.undo ? { label: "Undo", onClick: () => save(toast.undo ?? []) } : undefined} />
    </div>
  );
}
