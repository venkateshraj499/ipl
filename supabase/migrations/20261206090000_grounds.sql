-- Grounds. Each reign is defended on one ground, which the new champion picks in a short setup window.
-- Null ground: from before grounds, played as a neutral one.
alter table game.reigns
  add column ground text check (ground in ('belter', 'dust', 'green', 'big', 'dew')),
  -- The ground of the title match this champion won. They must defend on a different one.
  add column won_on text check (won_on in ('belter', 'dust', 'green', 'big', 'dew')),
  -- Until then the champion is choosing their ground and XI, and nobody can challenge.
  add column setup_until timestamptz;

alter table game.matches add column ground text check (ground in ('belter', 'dust', 'green', 'big', 'dew'));
