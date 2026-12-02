import type { Ball } from "@/lib/types";

const names: Record<Ball, string> = {
  ".": "dot", "1": "1 run", "2": "2 runs", "3": "3 runs", "4": "four", "6": "six", W: "wicket", wd: "wide", b: "1 bye", lb: "1 leg bye",
  nb: "no-ball", nb1: "no-ball and 1 run", nb2: "no-ball and 2 runs", nb3: "no-ball and 3 runs", nb4: "no-ball and four", nb6: "no-ball and six",
};

function tone(b: Ball) {
  if (b === "W") return "bg-ball-fill text-chalk";
  if (b === "6" || b === "nb6") return "bg-boundary text-ground";
  if (b === "4" || b === "nb4") return "border-2 border-boundary text-boundary";
  return "border border-rule text-chalk";
}

export function BallMark({ ball: b }: { ball: Ball }) {
  return (
    <span className={`grid size-9 shrink-0 place-items-center rounded-full font-display font-semibold ${b.length > 2 ? "text-sm" : "text-lg"} ${tone(b)}`}>
      <span aria-hidden>{b === "." ? "•" : b.startsWith("nb") && b.length > 2 ? `n${b[2]}` : b}</span>
      <span className="sr-only">{names[b]}</span>
    </span>
  );
}

export function BallStrip({ balls, slots = 6 }: { balls: Ball[]; slots?: number }) {
  const empty = Math.max(0, slots - balls.filter((b) => b !== "wd" && !b.startsWith("nb")).length);
  return (
    <ol className="flex flex-wrap gap-2" aria-label="This over">
      {balls.map((b, i) => <li key={i}><BallMark ball={b} /></li>)}
      {Array.from({ length: empty }, (_, i) => (
        <li key={`e${i}`} aria-hidden className="size-9 rounded-full border border-dashed border-rule" />
      ))}
    </ol>
  );
}
