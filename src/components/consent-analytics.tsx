'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Script from 'next/script';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';
import bar from '@/components/consent-bar.module.css';
import { cn } from '@/lib/utils';
import { trackPageview } from '@/lib/analytics-client';

const STORAGE_KEY = 'pbos-consent';
export const OPEN_CONSENT_EVENT = 'pbos:open-consent';

type Choice = 'accepted' | 'declined';

function readChoice(): Choice | null {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    return v === 'accepted' || v === 'declined' ? v : null;
  } catch {
    return null;
  }
}

function writeChoice(choice: Choice) {
  try {
    window.localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // Storage can be blocked. The choice then lasts for this page view only.
  }
}

/** Signed-in workspace routes are never measured, even with consent. */
const PRIVATE_PREFIXES = ['/dashboard', '/ideas', '/analytics', '/deals', '/revenue', '/settings', '/onboarding', '/preview', '/login', '/signup', '/agent', '/library', '/video', '/ads', '/studio', '/publish', '/connections', '/billing', '/demo'];

/**
 * Cookie consent banner and consent-gated analytics. PBOS itself sets only the cookies needed to keep
 * the creator signed in. The optional Plausible script loads only on public pages, only after the
 * visitor accepts, and only when NEXT_PUBLIC_PLAUSIBLE_DOMAIN is set.
 */
export function ConsentAndAnalytics({ plausibleDomain, posthogKey = null, posthogHost = null }: { plausibleDomain: string | null; posthogKey?: string | null; posthogHost?: string | null }) {
  const pathname = usePathname();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const stored = readChoice();
    setChoice(stored);
    setOpen(stored === null);
    setReady(true);
    const reopen = () => setOpen(true);
    window.addEventListener(OPEN_CONSENT_EVENT, reopen);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, reopen);
  }, []);

  const decide = useCallback((next: Choice) => {
    writeChoice(next);
    setChoice(next);
    setOpen(false);
  }, []);

  const isPrivate = PRIVATE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const anyAnalytics = Boolean(plausibleDomain) || Boolean(posthogKey);
  const analyticsOn = ready && choice === 'accepted' && Boolean(plausibleDomain) && !isPrivate;
  const posthogOn = ready && choice === 'accepted' && Boolean(posthogKey) && !isPrivate;

  useEffect(() => {
    if (posthogOn && posthogKey) trackPageview(posthogKey, posthogHost);
  }, [posthogOn, posthogKey, posthogHost, pathname]);

  return (
    <>
      {analyticsOn ? <Script defer data-domain={plausibleDomain ?? undefined} src="https://plausible.io/js/script.js" strategy="afterInteractive" /> : null}
      {ready && open ? (
        <section
          aria-label="Cookie consent"
          className={cn('fixed inset-x-2 bottom-2 z-50 mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border bg-popover px-4 py-2 text-popover-foreground shadow-lg', pathname === '/' && bar.landing)}
          style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        >
          <p className="min-w-0 flex-1 basis-48 text-xs leading-snug">
            {anyAnalytics ? 'Only sign-in cookies.' : 'Only sign-in cookies. No analytics.'}{' '}
            {anyAnalytics
              ? `With your OK, public pages also count visits${posthogKey ? ' (PostHog, with no cookies and no tracking across sites)' : ''}${plausibleDomain ? ' and load Plausible analytics' : ''}.`
              : null}{' '}
            <Link href="/privacy" className="underline underline-offset-4">
              Privacy policy
            </Link>
          </p>
          <div className="ml-auto flex gap-2">
            <Button size="sm" className={cn('h-11 rounded-full', bar.primary)} onClick={() => decide('accepted')}>
              {anyAnalytics ? 'Accept analytics' : 'Got it'}
            </Button>
            {anyAnalytics ? (
              <Button size="sm" variant="outline" className={cn('h-11 rounded-full', bar.secondary)} onClick={() => decide('declined')}>
                Decline
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}
    </>
  );
}

/** Footer link that reopens the banner so a visitor can change their choice. */
export function CookieSettingsButton({ className }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))}>
      Cookie settings
    </button>
  );
}
