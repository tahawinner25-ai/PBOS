-- 0018: Studio work orders. The PBOS Agent can leave an edit request for the Studio. The Studio runs in the creator's
-- browser, so the order waits here until the creator opens the Studio and presses Run (or Dismiss). Nothing is rendered,
-- posted or uploaded by the server. The brief is plain words written by the agent; it holds no media or file names.

create table public.studio_orders (
  id          uuid primary key default gen_random_uuid(),
  creator_id  uuid not null references public.creator_profile (id) on delete cascade,
  brief       text not null check (char_length(brief) between 10 and 500),
  status      text not null default 'queued' check (status in ('queued', 'done', 'dismissed')),
  created_at  timestamptz not null default now(),
  settled_at  timestamptz
);
create index studio_orders_creator_idx on public.studio_orders (creator_id, status, created_at desc);

alter table public.studio_orders enable row level security;
revoke all on public.studio_orders from anon, authenticated;
grant select on public.studio_orders to authenticated;
grant insert (creator_id, brief) on public.studio_orders to authenticated;
grant update (status, settled_at) on public.studio_orders to authenticated;

create policy studio_orders_select on public.studio_orders for select to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
create policy studio_orders_insert on public.studio_orders for insert to authenticated
  with check (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')));
create policy studio_orders_update on public.studio_orders for update to authenticated
  using (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')))
  with check (creator_id in (select id from public.creator_profile where user_id = ((select auth.jwt()) ->> 'sub')) and status in ('done', 'dismissed'));
