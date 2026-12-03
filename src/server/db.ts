import postgres from "postgres";
import { SUPABASE_CA } from "./ca";

export type Sql = postgres.Sql;
/** Either the pool or an open transaction. */
export type Db = postgres.Sql | postgres.TransactionSql;

export function connect(url: string, max = 8): Sql {
  return postgres(url, {
    max,
    idle_timeout: 30,
    connect_timeout: 10,
    // The pooler hands out a different connection per transaction, so prepared statements can't be reused.
    prepare: false,
    // It also loses the second of two queries sent back to back on one connection, which then waits forever.
    max_pipeline: 1,
    ssl: { ca: SUPABASE_CA, rejectUnauthorized: true },
    onnotice: () => {},
  });
}

const kept = globalThis as { cricketCrownDb?: Sql };

/** The game database. Kept between reloads in development. */
export function db(): Sql {
  if (!kept.cricketCrownDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL isn't set. See supabase/README.md.");
    kept.cricketCrownDb = connect(url);
  }
  return kept.cricketCrownDb;
}
