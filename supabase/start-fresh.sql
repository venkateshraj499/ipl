-- Starts the game again: Arjun is champion with no defences, nobody else has ever held the crown, and no title match has been played.
-- People keep their accounts and saved teams, and get their attempts back. Sample people are removed. This can't be undone.
-- Run in the Supabase SQL editor. Stops without changing anything if real people have played more title matches than `expected`.
begin;
do $$
declare
  expected constant int := 0;
  played int;
begin
  select count(*) into played from game.matches where not starts_with(id::text, '5a3b1e00-0000-4000-8000-');
  if played > expected then
    raise exception '% real title matches would be lost. If that is fine, set expected to %. Nothing was changed.', played, played;
  end if;
end $$;
delete from game.matches;
delete from game.reigns where id <> 'arjun';
update game.reigns set defences = 0, started_at = now(), ended_at = null, shield_until = null, ground = 'belter', won_on = null, setup_until = null, ground_at = null where id = 'arjun';
delete from game.users where starts_with(id::text, '5a3b1e00-0000-4000-8000-');
update game.users set attempts = 5, next_attempt_at = null;
-- Tells open browsers to load the new state.
update public.live set version = version + 1, updated_at = now() where id = 1;
commit;
