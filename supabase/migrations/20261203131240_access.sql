-- Who can touch what. Only the game server can use the game tables.

alter table game.users enable row level security;
alter table game.sessions enable row level security;
alter table game.players enable row level security;
alter table game.drafts enable row level security;
alter table game.reigns enable row level security;
alter table game.matches enable row level security;

create policy server on game.users to game_server using (true) with check (true);
create policy server on game.sessions to game_server using (true) with check (true);
create policy server on game.players to game_server using (true) with check (true);
create policy server on game.drafts to game_server using (true) with check (true);
create policy server on game.reigns to game_server using (true) with check (true);
create policy server on game.matches to game_server using (true) with check (true);

grant select, insert, update on game.users, game.players, game.drafts, game.reigns, game.matches to game_server;
grant select, insert, delete on game.sessions to game_server;

-- Browsers watch this one row to learn that the title picture changed. It holds nothing else.
create table public.live (
  id smallint primary key check (id = 1),
  version bigint not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.live (id) values (1);
alter table public.live enable row level security;
create policy anyone_can_watch on public.live for select to anon, authenticated using (true);
grant select on public.live to anon, authenticated;
alter publication supabase_realtime add table public.live;

create function game.bump_live() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.live set version = version + 1, updated_at = now() where id = 1;
  return null;
end $$;
revoke all on function game.bump_live() from public;
create trigger matches_bump_live after update of outcome on game.matches
  for each row when (old.outcome is null and new.outcome in ('won', 'lost')) execute function game.bump_live();
