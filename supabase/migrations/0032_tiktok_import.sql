-- 0032_tiktok_import.sql — lets posts come from a TikTok analytics file the creator uploads.
--
-- TikTok only lets approved apps read an account, so there is no live connection yet. The creator exports
-- their video table from TikTok Studio and uploads it; the server parses it and writes through the same
-- service-role-only function as the YouTube and Instagram syncs. Re-uploading updates the same posts.
--
-- Changes: (1) posts.source also accepts 'tiktok_csv'; (2) upsert_synced_posts also accepts platform
-- 'TikTok' with source 'tiktok_csv'. The body is otherwise the same as in 0006. No data is changed.

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.posts'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%source%' and pg_get_constraintdef(oid) like '%instagram%'
  loop
    execute format('alter table public.posts drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.posts add constraint posts_source_check
  check (source in ('manual', 'youtube', 'instagram', 'tiktok_csv'));

create or replace function public.upsert_synced_posts(p_creator uuid, p_rows jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n integer;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_rows must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception 'too many rows in one call (max 500)' using errcode = '22023';
  end if;

  insert into public.posts as p (creator_id, platform, format, title, published_at, views, likes, comments, shares, saves, external_id, external_url, source, metrics_synced_at)
  select p_creator, r.platform, r.format, left(r.title, 200), r.published_at, r.views, r.likes, r.comments, r.shares, r.saves, r.external_id, r.external_url, r.source, now()
  from jsonb_to_recordset(p_rows) as r(platform text, format text, title text, published_at timestamptz, views integer, likes integer, comments integer, shares integer, saves integer, external_id text, external_url text, source text)
  where r.external_id is not null
    and ((r.platform in ('YouTube', 'Instagram') and r.source in ('youtube', 'instagram'))
      or (r.platform = 'TikTok' and r.source = 'tiktok_csv'))
  on conflict (creator_id, platform, external_id) where external_id is not null
  do update set
    views = coalesce(excluded.views, p.views),
    likes = coalesce(excluded.likes, p.likes),
    comments = coalesce(excluded.comments, p.comments),
    shares = coalesce(excluded.shares, p.shares),
    saves = coalesce(excluded.saves, p.saves),
    external_url = coalesce(excluded.external_url, p.external_url),
    published_at = coalesce(excluded.published_at, p.published_at),
    format = coalesce(p.format, excluded.format),
    title = coalesce(p.title, excluded.title),
    metrics_synced_at = now(),
    updated_at = now();

  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.upsert_synced_posts(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.upsert_synced_posts(uuid, jsonb) to service_role;
