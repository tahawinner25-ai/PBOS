-- Short notes the creator asked the agent to remember (their tone, rates, things to avoid). A note is saved only when the
-- creator presses Allow on it, is shown in Settings, and can be deleted there. Each creator sees only their own.
create table public.agent_memories (
  id           uuid primary key default gen_random_uuid(),
  creator_id   uuid not null references public.creator_profile (id) on delete cascade,
  note         text not null check (char_length(note) between 3 and 300),
  created_at   timestamptz not null default now()
);
create index agent_memories_creator_idx on public.agent_memories (creator_id, created_at desc);

alter table public.agent_memories enable row level security;
revoke all on public.agent_memories from anon, authenticated;
grant select, delete on public.agent_memories to authenticated;
grant insert (creator_id, note) on public.agent_memories to authenticated;
grant all on public.agent_memories to service_role;

create policy agent_memories_select on public.agent_memories for select to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
create policy agent_memories_insert on public.agent_memories for insert to authenticated
  with check (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
create policy agent_memories_delete on public.agent_memories for delete to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
