'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Bot, Film, LayoutDashboard, Menu, Send, X } from 'lucide-react';
import { FeedbackButton } from '@/components/feedback-button';
import { NavLinks } from '@/components/nav-links';
import { cn } from '@/lib/utils';

const PRIMARY = [
  { href: '/dashboard', label: 'Today', Icon: LayoutDashboard },
  { href: '/agent', label: 'Agent', Icon: Bot },
  { href: '/studio', label: 'Studio', Icon: Film },
  { href: '/publish', label: 'Posting', Icon: Send },
] as const;

/** Phone navigation: four main places under the thumb, and "More" for everything else plus feedback. Hidden on large screens. */
export function MobileNav({ waiting = 0 }: { waiting?: number }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  const active = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="lg:hidden">
      {open ? (
        <div role="dialog" aria-modal="true" aria-label="All pages" className="fixed inset-0 z-40 overflow-y-auto bg-background/95 px-4 pb-28 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur">
          <div className="mb-4 flex items-center justify-between">
            <p className="text-lg font-medium">All pages</p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="rounded-lg p-2 hover:bg-accent">
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
          <NavLinks orientation="vertical" badges={{ '/agent': waiting }} />
          <div className="mt-6 border-t border-border pt-4">
            <FeedbackButton />
          </div>
        </div>
      ) : null}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <ul className="mx-auto grid max-w-md grid-cols-5">
          {PRIMARY.map(({ href, label, Icon }) => (
            <li key={href}>
              <Link href={href} aria-current={active(href) ? 'page' : undefined} className={cn('flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.7rem]', active(href) ? 'font-medium text-primary' : 'text-muted-foreground')}>
                <span className="relative">
                  <Icon aria-hidden="true" className="size-5" />
                  {href === '/agent' && waiting > 0 ? <span className="absolute -right-2 -top-1.5 min-w-4 rounded-full bg-primary px-1 text-center text-[0.6rem] font-semibold leading-4 text-primary-foreground" aria-label={`${waiting} waiting`}>{waiting > 9 ? '9+' : waiting}</span> : null}
                </span>
                {label}
              </Link>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={cn('flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[0.7rem]', open ? 'font-medium text-primary' : 'text-muted-foreground')}>
              <Menu aria-hidden="true" className="size-5" />
              More
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );
}
