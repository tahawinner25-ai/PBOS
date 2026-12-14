'use client';

import { useState, useTransition } from 'react';
import { disconnectApp } from '@/actions/connected-apps';
import { Button } from '@/components/ui/button';

export type AppRow = { clientId: string; name: string; connectedAt: string; lastUsedAt: string | null };

const day = (iso: string) => new Date(iso).toISOString().slice(0, 10);

export function ConnectedApps({ apps, serverUrl }: { apps: AppRow[]; serverUrl: string }) {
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
    </div>
  );
}
