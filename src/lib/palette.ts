/** Quick-jump menu (Ctrl/Cmd+K): the list of places and the matcher. Pure, so it is tested. */
import { APP_NAV } from '@/lib/nav';

export type PaletteItem = { href: string; label: string; group: string; keywords: string };

const EXTRA: Array<Omit<PaletteItem, 'group'>> = [
  { href: '/ideas', label: 'Add an idea', keywords: 'new idea hook script' },
  { href: '/agent', label: 'Ask the agent', keywords: 'chat assistant help brief plan' },
  { href: '/connections', label: 'Connect YouTube or Instagram', keywords: 'link account import sync' },
  { href: '/settings#connected-apps', label: 'Connect Claude or ChatGPT', keywords: 'mcp connector connected apps token agent api' },
  { href: '/preview/media-kit', label: 'Media kit preview', keywords: 'public page brands' },
  { href: '/billing', label: 'Upgrade or manage your plan', keywords: 'pro max subscription invoice payment' },
];

export const PALETTE_ITEMS: PaletteItem[] = [
  ...APP_NAV.flatMap((g) => g.items.map((i) => ({ href: i.href, label: i.label, group: g.label, keywords: '' }))),
  ...EXTRA.map((e) => ({ ...e, group: 'Actions' })),
];

/** Best matches first: label starts with the query, then label contains it, then keywords/group contain it. All words must match. */
export function filterPalette(items: PaletteItem[], query: string, limit = 8): PaletteItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return items.slice(0, limit);
  const scored: Array<[number, PaletteItem]> = [];
  for (const it of items) {
    const label = it.label.toLowerCase();
    const hay = `${label} ${it.keywords.toLowerCase()} ${it.group.toLowerCase()}`;
    if (!words.every((w) => hay.includes(w))) continue;
    const score = label.startsWith(words[0]) ? 0 : words.every((w) => label.includes(w)) ? 1 : 2;
    scored.push([score, it]);
  }
  return scored.sort((a, b) => a[0] - b[0]).slice(0, limit).map(([, it]) => it);
}
