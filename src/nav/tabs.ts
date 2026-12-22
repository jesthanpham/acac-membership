import type { TabIconName } from './icons';

export type TabItem = { key: TabIconName; label: string; href: '/' | '/members' | '/events' | '/more' };

export const TABS: readonly TabItem[] = [
  { key: 'card', label: 'Card', href: '/' },
  { key: 'members', label: 'Members', href: '/members' },
  { key: 'events', label: 'Events', href: '/events' },
  { key: 'more', label: 'More', href: '/more' },
];

const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/** The tab a page belongs to, or null for a page with none (not found). */
export function tabFor(pathname: string): TabItem['key'] | null {
  if (['/', '/partners', '/photo'].includes(pathname)) return 'card';
  if (under(pathname, '/members') || pathname === '/scan-member') return 'members';
  if (under(pathname, '/events')) return 'events';
  if (['/more', '/manage-partners', '/import'].includes(pathname)) return 'more';
  return null;
}
