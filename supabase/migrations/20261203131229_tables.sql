-- The game's data. Tests run this file too, with "game." replaced by "game_test.".

create table game.users (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 20),
  -- Set when this person signs in with Google.
  auth_id uuid unique,
  attempts smallint not null default 5 check (attempts between 0 and 5),
  next_attempt_at timestamptz,
  ads_day date,
  ads_used smallint not null default 0 check (ads_used >= 0),
  created_at timestamptz not null default now(),
  check ((attempts = 5) = (next_attempt_at is null))
);

create table game.sessions (
  -- SHA-256 of the cookie, so the table can't be used to sign in as someone.
  token_hash bytea primary key,
  user_id uuid not null references game.users on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_user on game.sessions (user_id);

-- The catalogue. Full ratings stay with the match engine; prices are read from here.
create table game.players (
  id text primary key,
  name text not null,
  role text not null check (role in ('BAT', 'WK', 'AR', 'BOWL')),
  country text not null,
  overseas boolean not null,
  keeper boolean not null,
  bowling text,
  bat smallint not null,
  bowl smallint,
  price_cr numeric(4, 1) not null check (price_cr > 0),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table game.drafts (
  user_id uuid primary key references game.users on delete cascade,
  xi text[] not null default '{}' check (cardinality(xi) <= 11),
  lineup jsonb,
  updated_at timestamptz not null default now()
);

create table game.reigns (
  id text primary key default gen_random_uuid()::text,
  number integer generated always as identity unique,
  -- Null for the champions the game started with.
  user_id uuid references game.users,
  name text not null,
  team_name text not null,
  batting text[] not null check (cardinality(batting) = 11),
  overs text[] not null check (cardinality(overs) = 20),
  defences integer not null default 0 check (defences >= 0),
  strength smallint not null default 45,
  started_at timestamptz not null default now(),
  shield_until timestamptz,
  ended_at timestamptz check (ended_at >= started_at)
);
create index reigns_user on game.reigns (user_id);
-- There is only ever one champion.
create unique index reigns_one_champion on game.reigns ((true)) where ended_at is null;

-- Title matches. Practice is played in the browser and isn't stored here.
create table game.matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references game.users,
  -- The reign being challenged.
  reign_id text not null references game.reigns,
  mode text not null check (mode in ('full', 'tactical')),
  -- Every ball comes from this. It never leaves the server.
  secret bytea not null,
  champion_name text not null,
  champion_order text[] not null check (cardinality(champion_order) = 11),
  champion_overs text[] not null check (cardinality(champion_overs) = 20),
  challenger_name text not null,
  team_name text not null,
  challenger_order text[] not null check (cardinality(challenger_order) = 11),
  challenger_overs text[] not null check (cardinality(challenger_overs) = 20),
  defences_before integer not null,
  face text not null check (face in ('heads', 'tails')),
  call text check (call in ('heads', 'tails')),
  toss_winner text check (toss_winner in ('champion', 'challenger')),
  batting_first text check (batting_first in ('champion', 'challenger')),
  every_bowler boolean not null default false,
  decisions jsonb not null default '[]',
  started_at timestamptz not null default now(),
  played_at timestamptz,
  -- Set once the result is known. due_at is when it counts.
  due_at timestamptz,
  winner text check (winner in ('champion', 'challenger')),
  champion_score text,
  challenger_score text,
  margin text,
  log jsonb,
  outcome text check (outcome in ('won', 'lost', 'exhibition')),
  settled_at timestamptz,
  shield_until timestamptz,
  check ((batting_first is null) = (played_at is null)),
  check ((winner is null) = (due_at is null)),
  check ((winner is null) = (log is null)),
  check ((outcome is null) = (settled_at is null)),
  check (outcome is null or winner is not null),
  check (not (champion_order && challenger_order))
);
-- One title match at a time.
create unique index matches_one_open on game.matches (user_id) where outcome is null;
-- Only one challenger can ever take a given reign.
create unique index matches_one_win on game.matches (reign_id) where outcome = 'won';
create index matches_open on game.matches (due_at, started_at) where outcome is null;
create index matches_recent on game.matches (settled_at desc) where outcome in ('won', 'lost');
create index matches_user on game.matches (user_id, started_at desc);
create index matches_reign on game.matches (reign_id);
