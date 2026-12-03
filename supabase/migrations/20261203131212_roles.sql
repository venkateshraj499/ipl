-- Logins and schemas. Passwords are set separately and are never stored in this repo.

-- The game's tables live here. This schema isn't part of the public data API.
create schema game;
-- Tests create and drop their own copies of the tables here.
create schema game_test;

create role game_server nologin;
create role game_tester nologin;

alter role game_server set search_path = game;
alter role game_tester set search_path = game_test;
alter role game_server set statement_timeout = '10s';
alter role game_server set idle_in_transaction_session_timeout = '15s';

grant usage on schema game to game_server;
grant usage, create on schema game_test to game_tester;

-- New tables in public are open to anyone with the public key by default. Close that.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
