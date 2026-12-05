import { groundOf } from "@/lib/match/grounds";
import { shortNames, xiOf } from "@/lib/names";
import { matchStars, scoreText } from "@/lib/match/summary";
import { byMargin } from "@/lib/match/view";
import { formatOvers, type Match, type Side } from "@/lib/types";

export type Format = "square" | "wide";
export const FORMATS: Record<Format, { name: string; width: number; height: number }> = {
  square: { name: "Square", width: 1080, height: 1080 },
  wide: { name: "Wide", width: 1200, height: 630 },
};

const C = { ground: "#0e1b17", board: "#17291f", rule: "#35493d", chalk: "#f3eddc", muted: "#9db0a4", crown: "#e8b23f", ball: "#d8432f" };
const display = (px: number, weight = 700) => `${weight} ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`;
const body = (px: number, weight = 500) => `${weight} ${px}px "Barlow", system-ui, sans-serif`;

export function shareHeadline(m: Match): { title: string; line: string } {
  const r = m.log!.result!;
  const won = r.winner === "challenger";
  const by = byMargin(r.margin);
  if (m.kind === "practice") return { title: won ? "Practice win" : "Practice match", line: `${m[r.winner].name} beat ${m[won ? "champion" : "challenger"].name.replace(/^You$/, "you")} ${by}` };
  if (m.outcome === "exhibition") return { title: "Exhibition", line: `${m[r.winner].name} won ${by}` };
  const at = m.ground ? ` at the ${groundOf(m.ground).name}` : "";
  if (won) return { title: "Dethroned!", line: `${m.challenger.name} beat ${m.champion.name}${at} ${by} and took the crown` };
  const n = m.defencesBefore + 1;
  return { title: "Crown defended", line: `${m.champion.name} defended the ${m.ground ? groundOf(m.ground).name : "crown"}, beating ${m.challenger.name} ${by}. ${n} title ${n === 1 ? "defence" : "defences"}` };
}

function crown(c: CanvasRenderingContext2D, x: number, y: number, w: number, fill: string) {
  c.save();
  c.translate(x, y);
  c.scale(w / 24, w / 24);
  c.fillStyle = fill;
  c.fill(new Path2D("M1 3l6 5 5-8 5 8 6-5-2.5 12h-17zM3.5 17h17v3h-17z"));
  c.restore();
}

function fit(c: CanvasRenderingContext2D, text: string, max: number, font: (px: number) => string, px: number) {
  let size = px;
  c.font = font(size);
  while (size > 18 && c.measureText(text).width > max) c.font = font(--size);
  return size;
}

function scoreRow(c: CanvasRenderingContext2D, m: Match, side: Side, x: number, y: number, w: number, h: number) {
  const inn = m.log!.innings.find((i) => i.batting === side && !i.superOver)!;
  c.fillStyle = C.board;
  c.fillRect(x, y, w, h);
  c.fillStyle = side === "champion" ? C.crown : C.ball;
  c.fillRect(x, y, 10, h);
  c.fillStyle = C.chalk;
  c.textAlign = "left";
  c.textBaseline = "middle";
  let nx = x + 34;
  if (side === "champion" && m.kind === "title") {
    crown(c, nx, y + h / 2 - 18, 40, C.crown);
    nx += 54;
  }
  fit(c, m[side].name, w * 0.46, (p) => display(p, 600), 48);
  c.fillText(m[side].name, nx, y + h / 2);
  c.textAlign = "right";
  c.font = body(26);
  c.fillStyle = C.muted;
  const overs = `${formatOvers(inn.score.balls)} ov`;
  c.fillText(overs, x + w - 28, y + h / 2 + 4);
  const ow = c.measureText(overs).width;
  c.font = display(h * 0.62);
  c.fillStyle = C.chalk;
  c.fillText(scoreText(inn.score), x + w - 46 - ow, y + h / 2);
}

function xiColumn(c: CanvasRenderingContext2D, m: Match, side: Side, x: number, y: number, w: number, step: number, px: number) {
  const names = new Map(m.players.map((p) => [p.id, p.name]));
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  c.fillStyle = side === "champion" ? C.crown : C.ball;
  c.fillRect(x, y, 5, step * 12);
  c.fillStyle = C.muted;
  c.font = body(px * 0.92);
  c.fillText(xiOf(m[side].name).replace("You’s", "Your"), x + 20, y + step * 0.75);
  m[side].order.forEach((id, i) => {
    c.fillStyle = C.chalk;
    fit(c, names.get(id)!, w - 24, (p) => body(p), px);
    c.fillText(names.get(id)!, x + 20, y + step * (i + 1.75));
  });
}

/** Draws the share image. Everything on it is text and shapes: no photos or logos. `site` is the address printed at the bottom. */
export async function drawShareCard(canvas: HTMLCanvasElement, m: Match, format: Format, site = location.host) {
  await Promise.all(['700 80px "Barlow Condensed"', '600 48px "Barlow Condensed"', '500 26px "Barlow"'].map((f) => document.fonts.load(f)));
  const { width, height } = FORMATS[format];
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d")!;
  c.fillStyle = C.ground;
  c.fillRect(0, 0, width, height);
  const head = shareHeadline(m);
  const won = m.kind === "title" && m.outcome !== "exhibition" && m.log!.result!.winner === "challenger";
  const square = format === "square";
  const pad = square ? 60 : 48;
  const main = square ? width - pad * 2 : 620;

  crown(c, pad, pad - 6, 38, C.chalk);
  c.fillStyle = C.chalk;
  c.textAlign = "left";
  c.textBaseline = "middle";
  c.font = display(38);
  c.fillText("Cricket Crown", pad + 52, pad + 10);

  const top = square ? 150 : 112;
  c.textBaseline = "top";
  const size = fit(c, head.title, main, display, square ? 150 : 112);
  c.fillStyle = won ? C.crown : C.chalk;
  c.fillText(head.title, pad - 4, top);
  c.fillStyle = C.chalk;
  fit(c, head.line, main, (p) => body(p), square ? 36 : 28);
  c.fillText(head.line, pad, top + size + 10);

  const y = top + size + (square ? 90 : 74);
  const h = square ? 110 : 96;
  const first = m.log!.innings[0]!.batting;
  const second: Side = first === "champion" ? "challenger" : "champion";
  scoreRow(c, m, first, pad, y, main, h);
  scoreRow(c, m, second, pad, y + h + 8, main, h);
  const so = m.log!.innings.slice(2);
  c.textAlign = "left";
  c.textBaseline = "top";
  let below = y + h * 2 + 22;
  if (so.length) {
    const last = so.slice(-2);
    c.font = body(26);
    c.fillStyle = C.muted;
    c.fillText(`Super Over: ${last.map((i) => `${m[i.batting].name} ${scoreText(i.score)}`).join(", ")}`, pad, below);
    below += 40;
  }
  const names = shortNames(m.players);
  const stars = matchStars(m.log!.innings, (i) => m[i.batting].order, (id) => names.get(id) ?? id);
  c.fillStyle = C.chalk;
  fit(c, stars, main, (p) => body(p, 600), 28);
  c.fillText(stars, pad, below);
  below += 44;
  // Where to play, so a friend who gets the image can find the game.
  c.textBaseline = "alphabetic";
  c.fillStyle = C.muted;
  c.font = body(square ? 26 : 22);
  c.textAlign = square ? "right" : "left";
  c.fillText(`Play at ${site}`, square ? width - pad : pad, height - (square ? 24 : 26));
  c.textAlign = "left";
  c.textBaseline = "top";
  if (square) {
    const cy = below;
    const step = Math.min(34, (height - cy - 56) / 12);
    xiColumn(c, m, first, pad, cy, main / 2 - 20, step, step * 0.76);
    xiColumn(c, m, second, pad + main / 2 + 10, cy, main / 2 - 20, step, step * 0.76);
  } else {
    const x = pad + main + 44;
    const w = (width - x - pad) / 2;
    xiColumn(c, m, first, x, 64, w - 6, 42, 22);
    xiColumn(c, m, second, x + w + 6, 64, w - 6, 42, 22);
  }
}
