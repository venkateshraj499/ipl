-- Browsers refresh when a champion locks in their ground or XI.
create trigger reigns_bump_live after update of ground, setup_until, batting on game.reigns
  for each row execute function game.bump_live();
