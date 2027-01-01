-- 0038_lock_public_rpc.sql
-- The app never calls these two functions from the browser: the contact form goes through /api/contact (bot check and
-- rate limit) and the media kit is read on the server. Anyone holding the public key could still call them directly, so
-- take that right away. Changes grants only; drops nothing and touches no data. Safe to run again.
do $$
begin
  if to_regprocedure('public.submit_inquiry(text, text, text, text)') is not null then
    revoke execute on function public.submit_inquiry(text, text, text, text) from public, anon, authenticated;
  end if;
  if to_regprocedure('public.get_public_media_kit()') is not null then
    revoke execute on function public.get_public_media_kit() from public, anon, authenticated;
  end if;
end $$;
