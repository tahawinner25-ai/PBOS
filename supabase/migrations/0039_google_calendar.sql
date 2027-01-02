-- 0039: Google Calendar as a fourth connection. Only widens two check constraints, so every existing row stays valid and
-- it is safe to run before the code that uses it. Calendar tokens are encrypted like the others; the audit trail records
-- that an event was added, never its title or text.

alter table public.social_connections drop constraint if exists social_connections_platform_check;
alter table public.social_connections add constraint social_connections_platform_check check (platform in ('youtube', 'instagram', 'gmail', 'calendar'));

alter table public.integration_events drop constraint if exists integration_events_platform_check;
alter table public.integration_events add constraint integration_events_platform_check check (platform in ('youtube', 'instagram', 'gmail', 'calendar', 'image'));
