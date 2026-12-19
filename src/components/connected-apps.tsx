'use client';

import { useState, useTransition } from 'react';
import { disconnectApp, setAllowConfirm } from '@/actions/connected-apps';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { MCP_PROMPTS } from '@/lib/mcp/prompts';

export type ActivityRow = { id: string; status: string; text: string; when: string };
export type AppRow = { clientId: string; name: string; connectedAt: string; lastUsedAt: string | null };

const day = (iso: string) => new Date(iso).toISOString().slice(0, 10);

export function ConnectedApps({ apps, serverUrl, allowConfirm, activity = [] }: { apps: AppRow[]; serverUrl: string; allowConfirm: boolean; activity?: ActivityRow[] }) {
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const copy = async () => {
    try { await navigator.clipboard.writeText(serverUrl); setCopied(true); } catch { setCopied(false); }
  };
  return (
    <div className="max-w-2xl space-y-4 text-sm">
      <p className="text-muted-foreground">
        Let Claude or ChatGPT read your PBOS workspace and make private drafts. Anything that changes an existing record, sends an email or posts waits for your Approve in PBOS.
      </p>
      <div>
        <p className="font-medium">Your PBOS server address</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <code className="rounded bg-muted px-2 py-1">{serverUrl}</code>
          <Button type="button" variant="outline" size="sm" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">In Claude: Settings, Connectors, Add custom connector, paste the address. In ChatGPT: Settings, Connectors, Developer mode, add a connector with the address. Then choose “Sign in with PBOS” when asked.</p>
      </div>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1" defaultChecked={allowConfirm} disabled={pending} onChange={(e) => start(async () => { const r = await setAllowConfirm(e.target.checked); setError(r.ok ? null : r.error); })} />
        <span>
          <span className="font-medium">Let connected apps confirm waiting actions</span>
          <span className="block text-xs text-muted-foreground">Off by default. When on, Claude or ChatGPT shows you the exact email, post or change, and after you say yes in that chat, PBOS runs it from the saved card. You do not have to open PBOS. Daily limits still apply.</span>
        </span>
      </label>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {apps.length === 0 ? (
        <p className="text-muted-foreground">No apps connected yet.</p>
      ) : (
        <ul className="ledger" aria-label="Connected apps">
          {apps.map((a) => (
            <li key={a.clientId} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <span>
                <span className="font-medium">{a.name}</span>
                <span className="block text-xs text-muted-foreground">Connected {day(a.connectedAt)}{a.lastUsedAt ? `, last used ${day(a.lastUsedAt)}` : ', not used yet'}</span>
              </span>
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => start(async () => { const r = await disconnectApp(a.clientId); setError(r.ok ? null : r.error); })}>Disconnect</Button>
            </li>
          ))}
        </ul>
      )}
      {apps.length > 0 ? (
        <div>
          <p className="font-medium">Try these in Claude or ChatGPT</p>
          <p className="mt-1 text-xs text-muted-foreground">Ready-made prompts appear in your app’s prompt or slash menu once PBOS is connected. They use your real numbers and never act without your approval.</p>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {MCP_PROMPTS.map((p) => (
              <li key={p.name} className="rounded-lg border p-2.5">
                <p className="font-medium">{p.title}</p>
                <p className="text-xs text-muted-foreground">{p.description}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div>
        <p className="font-medium">Recent activity from connected apps</p>
        {activity.length === 0 ? (
          <p className="mt-1 text-xs text-muted-foreground">Nothing yet. When an app saves a draft or queues a change, it shows here.</p>
        ) : (
          <ul className="ledger mt-1" aria-label="Recent activity from connected apps">
            {activity.map((a) => (
              <li key={a.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <span className="min-w-0 flex-1">{a.text}</span>
                <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant={a.status === 'pending' ? 'outline' : 'secondary'}>{a.status === 'pending' ? 'Waiting for you' : a.status === 'done' ? 'Done' : a.status}</Badge>
                  {a.when}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
