import { catalogue } from "@/lib/players";
import { autoLineup } from "@/lib/rules/lineup";
import { ARJUN, pastDates, pastReigns } from "@/lib/starters";
import type { Sql } from "./db";

/** Loads the catalogue, and the starting champions if there are none yet. Safe to run again. */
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

    const now = Date.now();
    const dates = new Map(pastDates(now).map((d) => [d.id, d]));
    for (const r of pastReigns) {
      const l = autoLineup(r.xi);
      const d = dates.get(r.id)!;
      await tx`insert into reigns (id, name, team_name, batting, overs, defences, strength, started_at, ended_at) values (${r.id}, ${r.name}, ${r.teamName}, ${l.order}, ${l.overs}, ${r.defences}, ${r.strength}, ${new Date(d.from)}, ${new Date(d.to)})`;
    }
    // The first champion's defences are counted from real challenges only.
    const l = autoLineup(ARJUN.xi);
    await tx`insert into reigns (id, name, team_name, batting, overs, strength, started_at) values ('arjun', ${ARJUN.name}, ${ARJUN.teamName}, ${l.order}, ${l.overs}, ${ARJUN.strength}, ${new Date(now)})`;
    return { players: rows.length, reigns: pastReigns.length + 1 };
  });
}
