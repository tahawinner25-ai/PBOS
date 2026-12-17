'use client';

import { useState, useTransition } from 'react';
import { checkAiProviders, type AiCheck } from '@/actions/ai-check';

const LABEL = { working: 'Working', failing: 'Failing', not_set: 'Not set' } as const;

export function AiCheckPanel() {
  const [res, setRes] = useState<AiCheck | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <button type="button" disabled={pending} onClick={() => start(async () => setRes(await checkAiProviders()))} className="rounded-md border px-3 py-1.5 text-sm font-medium disabled:opacity-60">
        {pending ? 'Checking…' : 'Check AI providers'}
      </button>
      {res && !res.ok ? <p className="text-sm text-destructive" role="alert">{res.error}</p> : null}
      {res && res.ok ? (
        <ul className="divide-y rounded-lg border">
          {res.rows.map((r) => (
            <li key={r.name} className="flex flex-wrap items-baseline justify-between gap-2 p-3 text-sm">
              <span><span className="font-medium">{r.name}</span><span className="block text-xs text-muted-foreground">{r.used_by}</span></span>
              <span className="text-right"><span className={r.state === 'failing' ? 'font-semibold text-destructive' : 'font-semibold'}>{LABEL[r.state]}</span><span className="block max-w-sm text-xs text-muted-foreground">{r.note}</span></span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
