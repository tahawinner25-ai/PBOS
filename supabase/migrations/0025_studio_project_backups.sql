-- 0025: optional account backup of a Studio project's edit data (timeline, cuts, captions, text, settings).
-- It holds NO video, audio or image files and no thumbnail: those stay in the creator's browser. A restore on another
-- device brings back the edit structure; the source files must be imported again.
create table public.studio_project_backups (
  id          uuid primary key default gen_random_uuid(),
  creator_id  uuid not null references public.creator_profile (id) on delete cascade,
  project_id  text not null check (char_length(project_id) between 1 and 100),
  name        text not null check (char_length(name) between 1 and 200),
  data        jsonb not null,
  bytes       integer not null check (bytes between 1 and 900000),
  updated_at  timestamptz not null default now(),
  unique (creator_id, project_id)
);
create index studio_project_backups_creator_idx on public.studio_project_backups (creator_id, updated_at desc);

alter table public.studio_project_backups enable row level security;
revoke all on public.studio_project_backups from anon, authenticated;
grant select, delete on public.studio_project_backups to authenticated;
grant insert (creator_id, project_id, name, data, bytes) on public.studio_project_backups to authenticated;
grant update (name, data, bytes, updated_at) on public.studio_project_backups to authenticated;

create policy studio_backups_select on public.studio_project_backups for select to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
create policy studio_backups_insert on public.studio_project_backups for insert to authenticated
  with check (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
create policy studio_backups_update on public.studio_project_backups for update to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')))
  with check (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
create policy studio_backups_delete on public.studio_project_backups for delete to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
