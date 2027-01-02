'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, Bot, Clapperboard, Film, ImageIcon, LayoutDashboard, Lightbulb, Megaphone, CreditCard, Handshake, PlugZap, Send, Settings, Repeat, SlidersHorizontal } from 'lucide-react';
import { APP_NAV, type NavGroup, type NavIcon } from '@/lib/nav';
import { cn } from '@/lib/utils';

const ICONS: Record<NavIcon, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard, ideas: Lightbulb, images: ImageIcon, video: Clapperboard, studio: Film, ads: Megaphone, publish: Send,
  analytics: BarChart3, agent: Bot, connections: PlugZap, settings: Settings, billing: CreditCard, automations: Repeat, persona: SlidersHorizontal, sponsors: Handshake,
};

/**
 * Sidebar (vertical, grouped with headings) or scrolling tab bar (horizontal, flat). Pass `groups` to reuse it,
 * for example for the sample workspace. A link is "current" on its own page and below it, except the root of a
 * section such as /demo/workspace, which is current only on itself.
 */
export function NavLinks({ orientation, groups = APP_NAV, exact = ['/agent'], badges = {} }: { orientation: 'vertical' | 'horizontal'; groups?: NavGroup[]; exact?: string[]; badges?: Record<string, number> }) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || (!exact.includes(href) && pathname.startsWith(`${href}/`));

  const link = (href: string, label: string, icon: NavIcon) => {
    const Icon = ICONS[icon];
    const active = isActive(href);
    return (
      <Link
        href={href}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors',
          active ? 'bg-accent font-medium text-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-primary' : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
        )}
      >
        <Icon aria-hidden="true" className={cn('size-4', active && 'text-primary')} />
        <span className="flex-1">{label}</span>
        {badges[href] ? (
          <span className="min-w-5 rounded-full bg-primary px-1.5 text-center text-[0.65rem] font-semibold leading-5 text-primary-foreground" aria-label={`${badges[href]} waiting`}>
            {badges[href] > 99 ? '99+' : badges[href]}
          </span>
        ) : null}
      </Link>
    );
  };

  if (orientation === 'horizontal') {
    return (
      <ul className="flex gap-1 overflow-x-auto px-4 py-2">
        {groups.flatMap((g) => g.items).map((i) => <li key={i.href} className="shrink-0">{link(i.href, i.label, i.icon)}</li>)}
      </ul>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {groups.map((g) => {
        const list = (
          <ul className="flex flex-col gap-0.5">
            {g.items.map((i) => <li key={i.href}>{link(i.href, i.label, i.icon)}</li>)}
          </ul>
        );
        const heading = 'mb-1 px-3 text-[0.7rem] font-medium uppercase tracking-wider text-muted-foreground';
        return g.collapsed ? (
          <details key={g.label} open={g.items.some((i) => isActive(i.href)) || undefined}>
            <summary className={cn(heading, 'cursor-pointer hover:text-foreground')}>{g.label}</summary>
            {list}
          </details>
        ) : (
          <div key={g.label}>
            <p className={heading}>{g.label}</p>
            {list}
          </div>
        );
      })}
    </div>
  );
}
