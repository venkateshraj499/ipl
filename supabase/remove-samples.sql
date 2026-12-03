-- Removes the people and challenges added by `npm run db:samples`. Run in the Supabase SQL editor.
begin;
update game.reigns r set defences = greatest(0, r.defences - (
  select count(*) from game.matches m where m.reign_id = r.id and m.outcome = 'lost' and starts_with(m.id::text, '5a3b1e00-0000-4000-8000-')));
delete from game.matches where starts_with(id::text, '5a3b1e00-0000-4000-8000-');
delete from game.users where starts_with(id::text, '5a3b1e00-0000-4000-8000-');
commit;
