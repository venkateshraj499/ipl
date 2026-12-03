import catalogueJson from "@/data/catalogue.json";
import type { Player } from "@/lib/types";

/** Built by `npm run data` from Cricsheet ball-by-ball records. */
export const catalogue = catalogueJson as Player[];
const byId = new Map(catalogue.map((p) => [p.id, p]));

export const isPlayer = (id: string) => byId.has(id);

export const playersOf = (ids: string[]): Player[] =>
  ids.map((id) => {
    const p = byId.get(id);
    if (!p) throw new Error(`Unknown player ${id}`);
    return p;
  });
