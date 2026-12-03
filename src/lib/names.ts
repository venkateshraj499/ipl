import type { Player } from "@/lib/types";

// Family names shared by so many players that people use the first name instead.
const COMMON = new Set(["Singh", "Kumar", "Khan", "Sharma", "Yadav", "Patel", "Pandya", "Pathan", "Ahmed", "Ahmad", "Ali", "Chahar", "Iyer", "Hasan", "Rahman", "Krishna", "Deep", "Teja", "Bansal"]);

function short(name: string) {
  const w = name.split(" ");
  if (w.length === 1) return name;
  if (COMMON.has(w.at(-1)!)) return /^[A-Z][a-zé]{2,}/.test(w[0]!) ? w[0]! : name;
  // Keep particles: AB de Villiers, Rassie van der Dussen.
  const i = w.findIndex((x, k) => k > 0 && /^[a-z]/.test(x));
  return i > 0 ? w.slice(i).join(" ") : w.at(-1)!;
}

/** Scoreboard names, unique among these players. */
export function shortNames(players: Pick<Player, "id" | "name">[]): Map<string, string> {
  const count = new Map<string, number>();
  for (const p of players) count.set(short(p.name), (count.get(short(p.name)) ?? 0) + 1);
  return new Map(players.map((p) => [p.id, count.get(short(p.name))! > 1 ? p.name : short(p.name)]));
}

export const possessive = (name: string) => `${name}${name.endsWith("s") ? "’" : "’s"}`;
/** "Arjun’s XI", but a practice side already called an XI keeps its name. */
export const xiOf = (name: string) => (name.endsWith(" XI") ? name : `${possessive(name)} XI`);
