import type { Ball, Wicket } from "@/lib/types";

type Ctx = { batter: string; bowler: string; fielder: string | null; out: string; spin: boolean; ball: Ball; runs?: number; wicket: Wicket | null; u: number };

const DOT = ["No run, straight to the fielder.", "{b} defends.", "{b} can’t get it away.", "Back of a length, no run.", "Full, and {b} digs it out.", "{b} misses.", "Driven hard, but straight to cover.", "Good length, {b} stays in the crease.", "{b} looks for a single, sent back.", "Punched to mid-off. No run.", "Tucked to square leg, they stay put.", "Dot ball. {w} on the money."];
const DOT_PACE = ["Quick, and past the outside edge.", "Short ball, {b} lets it go.", "Yorker from {w}, kept out.", "Slower ball, {b} is early on the shot.", "Bouncer, {b} ducks under it.", "Swings back in, {b} gets bat on it just in time."];
const DOT_SPIN = ["{w} beats {b} in the flight.", "Turns past the edge.", "Quicker one from {w}, defended.", "Darted in flat, {b} blocks.", "{b} comes down, {w} drags it short. No run.", "Tossed up, driven to short cover."];
const ONE = ["{b} pushes to long-on for one.", "Worked to midwicket for a single.", "{b} drops it and runs.", "Guided to third for one.", "Driven to the sweeper, one run.", "Nudged off the hip, a single.", "{b} taps it to point and scampers through.", "Cut to deep point, they take one.", "Clipped to deep square leg for one.", "Swept to short fine, a quick single.", "Pushed to long-off, one more.", "{b} works it around the corner for one."];
const TWO = ["{b} finds the gap and comes back for two.", "Clipped into the leg side, two runs.", "Hard running gets {b} two."];
const THREE = ["Cut off just inside the rope, three runs.", "{b} places it and they run three."];
const FOUR = ["{b} drives through extra cover.", "{b} pulls it past midwicket.", "{b} cuts it past point.", "Over the infield and away.", "{b} sweeps it fine.", "Edged, and it beats short third.", "{b} drives straight back past {w}.", "Flicked off the pads to the rope."];
const SIX = ["{b} launches it over long-on.", "{b} pulls it into the stand.", "{b} goes downtown.", "{b} clears deep midwicket.", "Over extra cover, all the way.", "{b} scoops it over fine leg."];
const SIX_SPIN = ["{b} steps out and lifts {w} over long-off.", "{b} slog-sweeps it into the crowd."];
const WIDE = ["Wide down the leg side.", "Wide outside off."];
const WIDE_PACE = ["Too high, wide called.", "Bouncer sails over the batter’s head. Wide."];
const WIDE_SPIN = ["Fired down the leg side, wide.", "Drifts too far outside off, wide."];
const BOWLED = ["{w} knocks over the stumps.", "Through the gate, {o} is bowled.", "{o} misses, {w} hits."];
const LBW = ["Trapped in front, {o} is lbw.", "{w} hits the pad and the finger goes up."];
const CAUGHT = ["{o} finds {f} in the deep.", "Skied, and {f} takes it.", "{o} chips it to {f}.", "{f} holds on at the boundary."];
const BEHIND = ["Edged and taken by {f} behind the stumps.", "Thin edge, {f} does the rest."];
const CAUGHT_BOWLED = ["{w} takes the return catch.", "Straight back to {w}, who holds on."];
const STUMPED = ["{o} is out of the crease and {f} whips off the bails.", "{o} charges, misses, stumped by {f}."];
const RUN_OUT = ["Mix-up, and {o} is run out by {f}.", "Direct hit from {f}, {o} is short."];

const pick = (xs: string[], u: number) => xs[Math.min(xs.length - 1, Math.floor(u * xs.length))]!;

function template({ ball, runs = 1, wicket, spin, u, bowler, fielder }: Ctx, behind: boolean): string {
  if (wicket) {
    if (wicket.kind === "bowled") return pick(BOWLED, u);
    if (wicket.kind === "lbw") return pick(LBW, u);
    if (wicket.kind === "stumped") return pick(STUMPED, u);
    if (wicket.kind === "run out") return pick(RUN_OUT, u);
    return pick(fielder === bowler ? CAUGHT_BOWLED : behind ? BEHIND : CAUGHT, u);
  }
  switch (ball) {
    case ".": return pick([...DOT, ...(spin ? DOT_SPIN : DOT_PACE)], u);
    case "1": return pick(ONE, u);
    case "2": return pick(TWO, u);
    case "3": return pick(THREE, u);
    case "4": return pick(FOUR, u);
    case "6": return pick(spin ? [...SIX, ...SIX_SPIN] : SIX, u);
    case "wd":
      if (runs === 5) return "Wide, and it beats the keeper too. Five wides.";
      if (runs === 2) return "Wide, and they scamper a bye as well.";
      return pick([...WIDE, ...(spin ? WIDE_SPIN : WIDE_PACE)], u);
    case "b": return runs === 4 ? "Through the keeper and away. Four byes." : runs === 2 ? "Past the keeper, and they come back for two byes." : "Past everyone, they steal a bye.";
    case "lb": return runs === 4 ? "Off the pads and away to the fine-leg rope. Four leg byes." : runs === 2 ? "Off the pads, and they run two leg byes." : "Off the pads for a leg bye.";
    case "nb": return "No-ball. Free hit next.";
    case "nb4": return "No-ball, and {b} hits it for four. Free hit next.";
    case "nb6": return "No-ball, and {b} hits it for six. Free hit next.";
    default: return `No-ball, and they run ${ball[2]}. Free hit next.`;
  }
}

/** One line of commentary. `behind` marks a catch by the wicketkeeper. */
export function describe(c: Ctx, behind = false): string {
  return template(c, behind).replaceAll("{b}", c.batter).replaceAll("{w}", c.bowler).replaceAll("{f}", c.fielder ?? "").replaceAll("{o}", c.out);
}
