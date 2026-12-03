-- Gives the crown back to Arjun and clears the one real title match played while testing, before friends join. Run in the Supabase SQL editor,
-- then run `npm run db:seed` and `npm run db:samples`. Stops without changing anything if more than one real match has been played.
begin;
do $$
begin
  if (select count(*) from game.matches where not starts_with(id::text, '5a3b1e00-0000-4000-8000-')) <> 1 then
    raise exception 'Expected exactly one real match. Nothing was changed.';
  end if;
  if (select count(*) from game.reigns where user_id is not null) <> 1 then
    raise exception 'Expected exactly one real reign. Nothing was changed.';
  end if;
end $$;
delete from game.matches where not starts_with(id::text, '5a3b1e00-0000-4000-8000-');
delete from game.reigns where user_id is not null;
update game.reigns set ended_at = null, shield_until = null where id = 'arjun';
update game.users set attempts = 5, next_attempt_at = null where not starts_with(id::text, '5a3b1e00-0000-4000-8000-');
-- Tells open browsers to load the new state.
update public.live set version = version + 1, updated_at = now() where id = 1;
commit;
