import type { Metadata } from 'next';
import { OAuthConsent } from '@/components/oauth-consent';
import { requireCreator } from '@/lib/auth';
import { parseAuthorize } from '@/lib/mcp/authorize';
import { oauthStore } from '@/lib/server/oauth-store';

export const metadata: Metadata = { title: 'Connect an app to PBOS', robots: { index: false } };
export const dynamic = 'force-dynamic';

function Problem({ text }: { text: string }) {
  return (
    <main id="main" className="mx-auto max-w-lg px-4 py-14">
      <h1>We can’t connect this app</h1>
      <p className="mt-3 text-muted-foreground">{text} Go back to the app and try again. Nothing was connected.</p>
    </main>
  );
}

export default async function AuthorizePage({ searchParams: searchParamsPromise }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParamsPromise;
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) if (typeof v === 'string') flat[k] = v;

  const parsed = parseAuthorize(flat);
  if (!parsed.ok) return <Problem text={parsed.error} />;
  const client = await oauthStore.getClient(parsed.value.clientId);
  // Never send anyone to an address the app did not register: show a page instead of redirecting.
  if (!client || !client.redirectUris.includes(parsed.value.redirectUri)) return <Problem text="This app is not registered with that return address." />;
  const ctx = await requireCreator();
  if (!ctx) return <Problem text="PBOS is not set up on this server." />;

  const host = new URL(parsed.value.redirectUri).host;
  return (
    <main id="main" className="mx-auto max-w-lg px-4 py-14">
      <p className="text-sm text-muted-foreground">Signed in as {ctx.profile.name}</p>
      <h1 className="mt-2">Connect “{client.name}” to PBOS?</h1>
      <p className="mt-3 text-muted-foreground">After you allow it, this app will send you back to <strong className="text-foreground">{host}</strong>. Only continue if you started this from that app.</p>
      <h2 className="mt-6 text-lg">It will be able to</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
        <li>read your ideas, posts, deals, invoices and agent reports</li>
        <li>make private drafts: ideas, scripts, notes, deals, invoices</li>
        <li>hand work to the PBOS main agent and the Studio agent (they use your daily allowance)</li>
        <li>ask PBOS to change something: it waits for your approval, in PBOS or, if you switch it on in Settings, in the chat of the app after you say yes</li>
      </ul>
      <h2 className="mt-6 text-lg">It will not be able to</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
        <li>send an email, post anywhere, or change an existing record without your yes</li>
        <li>see your passwords, your connected accounts’ keys, or your billing details</li>
      </ul>
      <p className="mt-4 text-sm text-muted-foreground">You can disconnect it any time in Settings, under Connected apps.</p>
      <OAuthConsent params={flat} />
    </main>
  );
}
