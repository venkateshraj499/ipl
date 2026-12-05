-- Who keeps wicket for each side. Null means the XI's specialist keeper.
alter table game.matches add column champion_keeper text, add column challenger_keeper text;
alter table game.reigns add column keeper text;

-- The name a user's XI plays under. Null means "<name>’s XI".
alter table game.users add column team_name text check (char_length(team_name) between 2 and 30);
