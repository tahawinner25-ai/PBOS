-- 0033_waitlist.sql — emails of people who asked to be told when accounts open.
--
-- Written only by the server (service role) through POST /api/waitlist. Row-level security is on with no
-- policies, and the browser roles have no grants, so nobody can read the list with the public key.

create table if not exists public.waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and char_length(email) between 3 and 254),
  created_at timestamptz not null default now()
);

alter table public.waitlist enable row level security;
revoke all on table public.waitlist from anon, authenticated;
grant select, insert, delete on table public.waitlist to service_role;
