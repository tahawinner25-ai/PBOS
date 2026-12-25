-- 0034_waitlist_email.sql — what is needed to email the waitlist: an unguessable "leave the list" token, and
-- the time each address was told that accounts are open (so nobody is told twice). Server only, as in 0033.

alter table public.waitlist add column if not exists token uuid not null default gen_random_uuid();
alter table public.waitlist add column if not exists notified_at timestamptz;
create unique index if not exists waitlist_token_key on public.waitlist (token);
grant update on table public.waitlist to service_role;
