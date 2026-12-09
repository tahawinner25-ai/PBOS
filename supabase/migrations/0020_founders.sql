-- 0020: who may open /founder (the owner's totals across all creators). A row per owner account. Nobody signed in can read
-- or write this table (no grants); only the server, with the service role, checks it. Add an owner with:
--   insert into public.founders (creator_id) values ('<creator_profile id>');
create table public.founders (
  creator_id uuid primary key references public.creator_profile (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.founders enable row level security;
revoke all on public.founders from anon, authenticated;
