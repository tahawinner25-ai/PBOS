-- 0019: in-app feedback. A creator can tell the founder what confused or helped them. The founder reads it on /founder
-- (service role). Creators can add their own rows and read nothing back; the page path is stored, never page content.

create table public.feedback (
  id          uuid primary key default gen_random_uuid(),
  creator_id  uuid not null references public.creator_profile (id) on delete cascade,
  kind        text not null check (kind in ('bug', 'confusing', 'idea', 'praise')),
  message     text not null check (char_length(message) between 5 and 1500),
  page        text check (page is null or char_length(page) <= 120),
  created_at  timestamptz not null default now()
);
create index feedback_created_idx on public.feedback (created_at desc);
create index feedback_creator_idx on public.feedback (creator_id, created_at desc);

alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;
grant insert (creator_id, kind, message, page) on public.feedback to authenticated;
grant select (id, creator_id, created_at) on public.feedback to authenticated;

create policy feedback_insert on public.feedback for insert to authenticated
  with check (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
create policy feedback_select on public.feedback for select to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
