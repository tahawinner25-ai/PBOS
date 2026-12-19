-- Covering indexes for the OAuth foreign keys flagged by the Supabase performance advisor.
create index if not exists oauth_codes_client_id_idx on public.oauth_codes (client_id);
create index if not exists oauth_codes_creator_id_idx on public.oauth_codes (creator_id);
create index if not exists oauth_tokens_client_id_idx on public.oauth_tokens (client_id);
