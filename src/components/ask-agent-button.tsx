'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bot } from 'lucide-react';
import { APP_NAV } from '@/lib/nav';

const SKIP = ['/agent', '/studio'];

/** Floating "Ask the agent" on every working page (large screens; phones have the Agent tab). It opens the chat with the page named, ready to send. */
export function AskAgentButton() {
  const pathname = usePathname() ?? '';
  if (SKIP.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
  const label = APP_NAV.flatMap((g) => g.items).find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`))?.label;
  const ask = label ? `I'm on the ${label} page. Help me with this.` : 'Help me with PBOS.';
  return (
    <Link
      href={`/agent?ask=${encodeURIComponent(ask)}`}
      className="fixed bottom-6 right-6 z-30 hidden items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-lg transition hover:opacity-90 lg:flex"
    >
      <Bot aria-hidden="true" className="size-4" />
      Ask the agent
    </Link>
  );
}
