-- 0035_waitlist_referrals.sql — a place in the queue, and moving up by inviting friends. Server only, as before.

alter table public.waitlist add column if not exists referral_code text not null default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
alter table public.waitlist add column if not exists referred_by uuid references public.waitlist(id) on delete set null;
-- Secret that is only ever emailed, so confirming proves the address can be read.
alter table public.waitlist add column if not exists confirm_token uuid not null default gen_random_uuid();
alter table public.waitlist add column if not exists confirmed_at timestamptz;
create unique index if not exists waitlist_referral_code_key on public.waitlist (referral_code);
create unique index if not exists waitlist_confirm_token_key on public.waitlist (confirm_token);
create index if not exists waitlist_referred_by_idx on public.waitlist (referred_by);

-- Each friend is worth 10 places: the queue is ordered by (join order - 10 x friends). Aliases of one mailbox
-- (name+tag@) count once, and never for their own owner.
create or replace function public.waitlist_ranked(p_confirmed_only boolean)
returns table (id uuid, place int, friends int, notified_at timestamptz)
language sql stable set search_path = '' as $$
  with entry as (
    select w.id, w.referred_by, w.confirmed_at, w.notified_at,
           regexp_replace(w.email, '\+[^@]*@', '@') as mailbox,
           row_number() over (order by w.created_at, w.id) as joined
    from public.waitlist w
  ), invited as (
    select r.id, count(distinct f.mailbox) as friends
    from entry f join entry r on r.id = f.referred_by
    where f.mailbox <> r.mailbox and (not p_confirmed_only or f.confirmed_at is not null)
    group by r.id
  )
  select e.id,
         (row_number() over (order by e.joined - 10 * coalesce(i.friends, 0), coalesce(i.friends, 0) desc, e.joined))::int,
         coalesce(i.friends, 0)::int,
         e.notified_at
  from entry e left join invited i on i.id = e.id
$$;
revoke all on function public.waitlist_ranked(boolean) from public, anon, authenticated;
grant execute on function public.waitlist_ranked(boolean) to service_role;
