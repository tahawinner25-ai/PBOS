-- Tests for 0037_agent_settings.sql: each creator sees and changes only their own agent settings and notes.
\set ON_ERROR_STOP on
\set QUIET on

insert into public.creator_profile (id, user_id, name) values
  ('5a5a5a5a-5a5a-455a-8a5a-5a5a5a5a5a5a', 'user_2iIiIiIiIiIiIiIiIiIiIiIiIiI', 'Creator G'),
  ('5b5b5b5b-5b5b-455b-8b5b-5b5b5b5b5b5b', 'user_2jJjJjJjJjJjJjJjJjJjJjJjJjJ', 'Creator H');
insert into public.agent_settings (creator_id, prefs) values ('5b5b5b5b-5b5b-455b-8b5b-5b5b5b5b5b5b', '{"name":"H agent"}');
insert into public.agent_memories (creator_id, note) values ('5b5b5b5b-5b5b-455b-8b5b-5b5b5b5b5b5b', 'H private note');

select set_config('request.jwt.claims', '{"sub":"user_2iIiIiIiIiIiIiIiIiIiIiIiIiI"}', false);
set role authenticated;
do $$
declare n integer;
begin
  select count(*) into n from public.agent_settings;
  assert n = 0, 'another creator''s settings are visible';
  update public.agent_settings set prefs = '{}' where creator_id = '5b5b5b5b-5b5b-455b-8b5b-5b5b5b5b5b5b';
  get diagnostics n = row_count;
  assert n = 0, 'another creator''s settings were changed';
  update public.agent_memories set note = 'taken over' where creator_id = '5b5b5b5b-5b5b-455b-8b5b-5b5b5b5b5b5b';
  get diagnostics n = row_count;
  assert n = 0, 'another creator''s note was changed';
  begin
    insert into public.agent_settings (creator_id) values ('5b5b5b5b-5b5b-455b-8b5b-5b5b5b5b5b5b');
    raise exception 'wrote settings for another creator';
  exception when insufficient_privilege then null;
  end;
  insert into public.agent_settings (creator_id, prefs) values ('5a5a5a5a-5a5a-455a-8a5a-5a5a5a5a5a5a', '{"name":"G agent"}');
  raise notice 'PASS 50: agent settings and notes are private to their creator';
end $$;
reset role;
