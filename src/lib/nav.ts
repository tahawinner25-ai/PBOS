/**
 * The app's navigation, as plain data so the signed-in sidebar and the 10-minute demo sidebar stay in step.
 * Every destination is its own page: nothing is hidden behind an anchor on a long page.
 */
export type NavIcon =
  | 'dashboard' | 'ideas' | 'images' | 'video' | 'studio' | 'ads' | 'publish' | 'analytics' | 'agent' | 'connections' | 'settings' | 'billing' | 'automations' | 'persona' | 'sponsors';

export type NavItem = { href: string; label: string; icon: NavIcon };
/** `collapsed` groups stay folded in the sidebar until opened or until you are on one of their pages. */
export type NavGroup = { label: string; items: NavItem[]; collapsed?: boolean };

export const APP_NAV: NavGroup[] = [
  {
    label: 'Main',
    items: [
      { href: '/agent', label: 'Home', icon: 'agent' },
      { href: '/ideas', label: 'Ideas', icon: 'ideas' },
      { href: '/studio', label: 'Studio', icon: 'studio' },
      { href: '/publish', label: 'Posting', icon: 'publish' },
      { href: '/sponsors', label: 'Sponsors', icon: 'sponsors' },
      { href: '/analytics', label: 'Analytics', icon: 'analytics' },
    ],
  },
  {
    label: 'More',
    collapsed: true,
    items: [
      { href: '/dashboard', label: 'Today', icon: 'dashboard' },
      { href: '/video', label: 'Video', icon: 'video' },
      { href: '/library', label: 'AI images', icon: 'images' },
      { href: '/ads', label: 'Ad drafts', icon: 'ads' },
      { href: '/agent/automations', label: 'Automations', icon: 'automations' },
      { href: '/agent/settings', label: 'Agent settings', icon: 'persona' },
      { href: '/connections', label: 'Connections', icon: 'connections' },
      { href: '/billing', label: 'Billing', icon: 'billing' },
      { href: '/settings', label: 'Settings', icon: 'settings' },
    ],
  },
];

const DEMO = '/demo/workspace';

/** The same pages, as they exist in the sample workspace. */
export const DEMO_NAV: NavGroup[] = [
  {
    label: 'Home',
    items: [
      { href: DEMO, label: 'Today', icon: 'dashboard' },
      { href: `${DEMO}/agent`, label: 'Agent', icon: 'agent' },
    ],
  },
  {
    label: 'Create',
    items: [
      { href: `${DEMO}/ideas`, label: 'Ideation', icon: 'ideas' },
      { href: `${DEMO}/images`, label: 'AI images', icon: 'images' },
      { href: `${DEMO}/studio`, label: 'Studio', icon: 'studio' },
    ],
  },
  {
    label: 'Grow',
    items: [
      { href: `${DEMO}/posting`, label: 'Posting', icon: 'publish' },
      { href: `${DEMO}/analytics`, label: 'Analytics', icon: 'analytics' },
    ],
  },
  { label: 'Account', items: [{ href: `${DEMO}/connections`, label: 'Connections', icon: 'connections' }] },
];
