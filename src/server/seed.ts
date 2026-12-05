import { catalogue } from "@/lib/players";
import { autoLineup } from "@/lib/rules/lineup";
import { ARJUN } from "@/lib/starters";
import type { Sql } from "./db";

/** Loads the catalogue, and the first champion if there is none yet. Safe to run again. */
export async function seed(sql: Sql): Promise<{ players: number; reigns: number }> {
  return sql.begin(async (tx) => {
    const rows = catalogue.map((p) => ({
      id: p.id, name: p.name, role: p.role, country: p.country, overseas: p.overseas, keeper: p.keeper, bowling: p.bowling, bat: p.bat, bowl: p.bowl, price_cr: p.priceCr,
    }));
    await tx`
      insert into players ${tx(rows)} on conflict (id) do update set name = excluded.name, role = excluded.role, country = excluded.country, overseas = excluded.overseas,
        keeper = excluded.keeper, bowling = excluded.bowling, bat = excluded.bat, bowl = excluded.bowl, price_cr = excluded.price_cr, active = true, updated_at = now()`;
    await tx`update players set active = false where active and id <> all(${rows.map((r) => r.id)})`;
    const [any] = await tx`select 1 from reigns limit 1`;
    if (any) return { players: rows.length, reigns: 0 };
    const l = autoLineup(ARJUN.xi);
    await tx`insert into reigns (id, name, team_name, batting, overs, strength, started_at, ground) values (${ARJUN.id}, ${ARJUN.name}, ${ARJUN.teamName}, ${l.order}, ${l.overs}, ${ARJUN.strength}, now(), ${ARJUN.ground})`;
    return { players: rows.length, reigns: 1 };
  });
}
