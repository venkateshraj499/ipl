# Backend

The game runs on our own server (Next.js) and a Supabase Postgres database in Mumbai, project `cricket-crown-dev`.

```
Browser  ──POST /api/game──▶  Game server  ──game_server login──▶  Supabase, schema "game"
   ▲                                                                      │
   └────────────── live updates: "the title picture changed" ◀── public.live
```

- **Title matches, accounts, reigns and attempts** are decided on the server. The browser only sends choices.
- **Practice** is played and kept in the browser, so guests need no account.
- **Balls in a title match** come from a secret stored with the match, so they can't be predicted or chosen.

## Tables

In the Supabase Table Editor, change the schema from `public` to `game`.

| Table | Holds |
|---|---|
| `users` | People: name, attempts, ad attempts used |
| `sessions` | Sign-in cookies, hashed |
| `players` | The catalogue and today's prices |
| `drafts` | The team each person is building |
| `reigns` | Every champion. The one with no `ended_at` is No. 1 |
| `matches` | Every title match, its decisions, scorecard and result |

`public.live` has one row with a counter. Browsers watch it to know when to refresh.

## Rules the database itself enforces

- One champion at a time (`reigns_one_champion`).
- One challenger can win a given reign (`matches_one_win`).
- One open title match per person (`matches_one_open`).
- Champion and challenger share no players.
- Attempts stay between 0 and 5.

Settling takes a lock, so matches are settled one at a time in the order they fell due.

## Who can reach what

| Who | Can do |
|---|---|
| Anyone with the public key | Read `public.live`. Nothing else |
| `game_server` (our server) | Use the game tables. Can't delete matches or users, or change tables |
| `game_tester` (tests) | Use `game_test` only |

## Settings

`.env.local` (never committed) needs:

| Name | What it is |
|---|---|
| `NEXT_PUBLIC_BACKEND` | `live` for the database (also when missing), `mock` for a browser-only preview with state controls |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | For live updates. Safe to be public |
| `DATABASE_URL` | The `game_server` login, through the transaction pooler |
| `TEST_DATABASE_URL` | The `game_tester` login |

On Vercel, add all of these except `TEST_DATABASE_URL` to the project's environment variables, then redeploy: the `NEXT_PUBLIC_` ones are fixed when the site is built. `vercel.json` runs the server in Mumbai, next to the database.

To change a password: make a new one, run `alter role game_server password '…'` in the SQL editor, and update `.env.local`.

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Runs the app |
| `npm run db:seed` | Loads players and prices. Adds the starting champions only if there are none. Safe to repeat |
| `npm run db:samples` | Adds sample people and challenges, and sets the starting champions to their current teams. Safe to repeat, and refuses once real matches exist |
| `npm test` | Rules and match engine |
| `npm run e2e` | Every screen, on the mock |
| `npm run test:server` | Game rules against the database |
| `npm run test:live` | The whole app against the database |

`test:server` and `test:live` use the same test tables, so run one at a time.

## Sample records

The past champions, and the challenges Arjun has seen off, are made up so the game doesn't start empty. Sample people can't sign in. Their matches were played by the real engine and kept because Arjun won.

To give the crown back to Arjun after a single test win, run [reset-crown.sql](reset-crown.sql) in the SQL editor, then `npm run db:seed` and `npm run db:samples`.

To remove the sample people before launch, run [remove-samples.sql](remove-samples.sql) in the SQL editor. It leaves the past champions, whose records are also made up; change those in `src/lib/starters.ts`.

## Changing the database

Add a new file to `migrations/` and apply it to the project. Never edit one that has been applied.

After `npm run data`, run `npm run db:seed`. It replaces prices. Finished matches keep the scorecard they were saved with.

## Not done yet

- Google sign-in. Until then an account is a name and a cookie, kept in one browser. `src/server/users.ts` is the only file to change, and `users.auth_id` is ready for it.
- Limits on how fast someone can create accounts. Add before sharing a public link.
- Rewarded ads are a stub: the button gives the attempt straight away, 3 a day.
- Monthly repricing.
