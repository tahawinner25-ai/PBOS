-- How each creator wants their agent to sound, and whether voice is on. One row per creator, private to that creator.
create table public.agent_settings (
  creator_id   uuid primary key references public.creator_profile (id) on delete cascade,
  prefs        jsonb not null default '{}'::jsonb check (jsonb_typeof(prefs) = 'object' and pg_column_size(prefs) <= 4000),
  updated_at   timestamptz not null default now()
);

alter table public.agent_settings enable row level security;
revoke all on public.agent_settings from anon, authenticated;
grant select on public.agent_settings to authenticated;
grant insert (creator_id, prefs, updated_at) on public.agent_settings to authenticated;
grant update (creator_id, prefs, updated_at) on public.agent_settings to authenticated;
grant all on public.agent_settings to service_role;

create policy agent_settings_select on public.agent_settings for select to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
create policy agent_settings_insert on public.agent_settings for insert to authenticated
  with check (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
create policy agent_settings_update on public.agent_settings for update to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')))
  with check (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));

-- A creator can also correct a note the agent remembers, not only delete it.
grant update (note) on public.agent_memories to authenticated;
create policy agent_memories_update on public.agent_memories for update to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')))
  with check (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
