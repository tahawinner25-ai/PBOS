-- 0031: a rate limiter that all server instances share. The in-memory limiter in the app counts per instance, so an
-- attacker (or a runaway client) spread across instances got a multiple of every limit. This keeps one counter per key.
-- Server-only: only the service role can call it, and no signed-in user can read or write the table.
create table public.rate_limits (
  key      text primary key check (char_length(key) <= 200),
  count    integer not null,
  reset_at timestamptz not null
);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

create or replace function public.rate_limit_hit(p_key text, p_limit integer, p_window_seconds integer)
returns table (allowed boolean, retry_after integer, hits integer)
language plpgsql security definer set search_path = public as $$
declare r public.rate_limits;
begin
  insert into public.rate_limits as t (key, count, reset_at)
  values (p_key, 1, now() + make_interval(secs => p_window_seconds))
  on conflict (key) do update set
    count    = case when t.reset_at <= now() then 1 else t.count + 1 end,
    reset_at = case when t.reset_at <= now() then now() + make_interval(secs => p_window_seconds) else t.reset_at end
  returning t.* into r;
  if random() < 0.01 then delete from public.rate_limits where reset_at < now() - interval '2 days'; end if;
  return query select r.count <= p_limit, greatest(0, ceil(extract(epoch from (r.reset_at - now())))::integer), r.count;
end $$;
revoke all on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;
