-- A new champion's setup has two stages: first they pick a ground, then they can change a few players.
-- When they picked their ground. Null while they're still picking it.
alter table game.reigns add column ground_at timestamptz;
