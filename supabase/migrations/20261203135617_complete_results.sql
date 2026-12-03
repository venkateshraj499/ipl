-- A result is all there or not there at all.
alter table game.matches add constraint matches_complete_result
  check (num_nulls(winner, margin, champion_score, challenger_score) in (0, 4));
