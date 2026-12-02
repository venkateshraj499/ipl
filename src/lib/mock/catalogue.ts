import catalogueJson from "@/data/catalogue.json";
import championsJson from "@/data/champions.json";
import type { Player } from "@/lib/types";

/** Built by `npm run data` from Cricsheet ball-by-ball records. */
export const catalogue = catalogueJson as Player[];
const byId = new Map(catalogue.map((p) => [p.id, p]));

function xi(ids: string[]): Player[] {
  return ids.map((id) => {
    const p = byId.get(id);
    if (!p) throw new Error(`Unknown player ${id}`);
    return p;
  });
}

export const championXIs = {
  arjun: xi(championsJson.arjun),
  meera: xi(championsJson.meera),
  ravi: xi(championsJson.ravi),
};
