import { CheckCircle2, CircleAlert, Link2, PlugZap } from 'lucide-react';
import { disconnectPlatform, syncNow } from '@/actions/connections';
import { ActionButton } from '@/components/action-button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { buttonVariants } from '@/components/ui/button';
import { formatDate } from '@/lib/format';
import type { PublicConnection } from '@/lib/integrations/types';
import { cn } from '@/lib/utils';

const COPY = {
  youtube: {
    name: 'YouTube',
    does: 'Upload videos and Shorts, schedule them, and read channel and video analytics.',
    needs: 'You will be asked for three permissions: upload videos, view your channel, and view analytics. PBOS cannot edit or delete anything else.',
  },
  gmail: {
    name: 'Gmail',
    does: 'Send the emails you approve (such as replies to people who contact you) from your own Gmail address, and let the agent search your inbox when you ask.',
    needs: 'You will be asked for two permissions: send email on your behalf, and read your email (used only for the searches you ask the agent to make). PBOS cannot delete or change your mail, it shows the agent only sender, subject, date and a short preview, it stores none of it, and nothing is sent until you press Approve on that exact message.',
  },
  calendar: {
    name: 'Google Calendar',
    does: 'Let the agent see what is coming up and add the events you approve, such as sponsor deadlines and posting days.',
    needs: 'You will be asked for one permission: see and manage calendar events. PBOS only reads upcoming events and adds ones you approve. It never edits or deletes them and invites nobody.',
  },
} as const;

function relative(iso: string | null): string {
  if (!iso) return 'never';
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 48 * 60) return `${Math.round(mins / 60)} h ago`;
  return formatDate(iso);
}

/** One platform. Never receives a token: PublicConnection has none. */
export function ConnectionCard({ platform, connection, configured }: { platform: 'youtube' | 'gmail' | 'calendar'; connection: PublicConnection | null; configured: boolean }) {
  const copy = COPY[platform];
  const needsReauth = connection?.status === 'needs_reauth';

  return (
    <Card className="p-5" aria-labelledby={`${platform}-title`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 id={`${platform}-title`} className="flex items-center gap-2 text-lg">
            <PlugZap aria-hidden="true" className="size-4 text-muted-foreground" />
            {copy.name}
          </h2>
          <p className="max-w-xl text-sm text-muted-foreground">{copy.does}</p>
          <p className="mt-2 max-w-xl rounded-md border border-warning/40 bg-warning/10 p-2 text-sm" data-testid="google-notice">This app is not verified by Google yet. Verification is in progress. Your sign-in tokens are encrypted and are never shown or shared.</p>
        </div>
        {!connection ? <Badge variant="outline">Not connected</Badge> : needsReauth ? <Badge variant="warning"><CircleAlert aria-hidden="true" className="size-3" /> Needs reconnecting</Badge> : <Badge variant="success"><CheckCircle2 aria-hidden="true" className="size-3" /> Connected</Badge>}
      </div>

      {connection ? (
        <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <div><dt className="text-muted-foreground">Account</dt><dd className="truncate font-medium">{connection.display_name ?? connection.external_account_id}{connection.username ? <span className="font-normal text-muted-foreground"> · {connection.username}</span> : null}</dd></div>
          <div><dt className="text-muted-foreground">Connected</dt><dd>{formatDate(connection.connected_at)}</dd></div>
          {platform === 'calendar' ? null : platform === 'gmail'
            ? <div><dt className="text-muted-foreground">Permission</dt><dd>{connection.scopes?.some((x) => x.endsWith('gmail.readonly')) ? 'Send + search' : 'Send only (reconnect to allow search)'}</dd></div>
            : <div><dt className="text-muted-foreground">Last data sync</dt><dd>{relative(connection.last_synced_at)}</dd></div>}
          <div><dt className="text-muted-foreground">Token health</dt><dd>
            {needsReauth ? 'Expired or revoked' : 'Renews automatically'}
          </dd></div>
        </dl>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">{copy.needs}</p>
      )}

      {needsReauth && connection?.last_error ? <p role="alert" className="mt-3 rounded-md bg-warning/10 p-3 text-sm">{connection.last_error}</p> : null}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {configured ? (
          <a href={`/api/connect/${platform}/start`} className={cn(buttonVariants({ variant: connection && !needsReauth ? 'outline' : 'default', size: 'sm' }))}>
            <Link2 aria-hidden="true" /> {connection ? (needsReauth ? 'Reconnect' : 'Reconnect or change account') : `Connect ${copy.name}`}
          </a>
        ) : (
          <Badge variant="outline">Not set up on this deployment</Badge>
        )}
        {connection && !needsReauth && platform === 'youtube' ? (
          <ActionButton variant="secondary" size="sm" action={syncNow.bind(null, platform)} pendingLabel="Syncing…">Sync now</ActionButton>
        ) : null}
        {connection ? (
          <>
            <ActionButton variant="ghost" size="sm" action={disconnectPlatform.bind(null, platform, false)} confirm={platform === 'gmail' ? 'Disconnect Gmail? PBOS will no longer be able to send email for you.' : platform === 'calendar' ? 'Disconnect Google Calendar? Events already added stay in your calendar.' : `Disconnect ${copy.name}? Posts waiting to go out through it will be cancelled. Your ideas and saved numbers stay.`}>Disconnect</ActionButton>
            {platform === 'youtube' ? <ActionButton variant="ghost" size="sm" className="text-destructive" action={disconnectPlatform.bind(null, platform, true)} confirm={`Disconnect ${copy.name} AND delete everything PBOS synced from it (analytics numbers, synced posts, publish history)? This cannot be undone.`}>Disconnect and delete data</ActionButton> : null}
          </>
        ) : null}
      </div>

    </Card>
  );
}
