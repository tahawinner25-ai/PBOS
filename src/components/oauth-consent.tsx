'use client';

import { useState, useTransition } from 'react';
import { decideOAuth } from '@/actions/oauth';
import { Button } from '@/components/ui/button';

export function OAuthConsent({ params }: { params: Record<string, string> }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const decide = (allow: boolean) => start(async () => {
    const r = await decideOAuth({ allow, params });
    if (!r.ok) return setError(r.error);
    window.location.assign(r.url); // leaves PBOS: back to the app that asked
  });
  return (
    <div className="mt-6">
      {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
      <div className="flex gap-3">
        <Button type="button" disabled={pending} onClick={() => decide(true)}>Allow</Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => decide(false)}>Cancel</Button>
      </div>
    </div>
  );
}
