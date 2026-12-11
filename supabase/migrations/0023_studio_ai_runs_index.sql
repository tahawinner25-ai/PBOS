-- 0023: cover the foreign key on studio_ai_runs (flagged by the Supabase performance advisor) so deleting a creator
-- and per-creator lookups do not scan the whole table.
create index if not exists studio_ai_runs_creator_idx on public.studio_ai_runs (creator_id);
