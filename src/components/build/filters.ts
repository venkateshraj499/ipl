import { searchKey } from "@/lib/rules/team";
import { helps } from "@/lib/match/fit";
import type { GroundId, Player, Role } from "@/lib/types";

export type Filters = {
  query: string;
  role: "ALL" | Role;
  origin: "all" | "india" | "overseas";
  price: "any" | "low" | "mid" | "high";
  bowling: "any" | "pace" | "spin";
  phase: "any" | "0" | "1" | "2";
  available: boolean;
  /** Only players the match's ground helps. */
  suits: boolean;
  sort: "price" | "cheap" | "bat" | "bowl" | "matches";
};
export const NO_FILTERS: Filters = { query: "", role: "ALL", origin: "all", price: "any", bowling: "any", phase: "any", available: false, suits: false, sort: "price" };

export const activeCount = (f: Filters) => [f.origin !== "all", f.price !== "any", f.bowling !== "any", f.phase !== "any", f.available].filter(Boolean).length;

const spin = (p: Player) => /spin/i.test(p.bowling ?? "");
const bestAt = (p: Player, k: number) => Math.max(p.role !== "BOWL" ? p.batPhase[k]! : 0, p.bowlPhase && !p.partTime ? p.bowlPhase[k]! : 0);

export function applyFilters(players: Player[], f: Filters, isOpen: (p: Player) => boolean, ground: GroundId | null = null): Player[] {
  const q = searchKey(f.query);
  const out = players.filter(
    (p) =>
      (f.role === "ALL" || p.role === f.role) &&
      (!q || searchKey(`${p.name} ${p.country}`).includes(q)) &&
      (f.origin === "all" || p.overseas === (f.origin === "overseas")) &&
      (f.price === "any" || (f.price === "low" ? p.priceCr < 5 : f.price === "mid" ? p.priceCr >= 5 && p.priceCr < 10 : p.priceCr >= 10)) &&
      (f.bowling === "any" || (p.bowl !== null && !p.partTime && spin(p) === (f.bowling === "spin"))) &&
      (f.phase === "any" || bestAt(p, Number(f.phase)) >= 82) &&
      (!f.available || isOpen(p)) &&
      (!f.suits || !ground || helps(p, ground)),
  );
  const key: Record<Filters["sort"], (p: Player) => number> = {
    price: (p) => -p.priceCr,
    cheap: (p) => p.priceCr,
    bat: (p) => -p.bat,
    bowl: (p) => -(p.bowl ?? 0),
    matches: (p) => -p.career.matches,
  };
  return out.sort((a, b) => key[f.sort](a) - key[f.sort](b) || b.rating - a.rating || a.name.localeCompare(b.name));
}
