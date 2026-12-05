import {
  BookOpen,
  Code2,
  LayoutDashboard,
  type LucideIcon,
  MessageSquare,
  Settings,
  Sparkles,
} from 'lucide-react';

export interface NavItem {
  /** Locale-less path; also the `shell.nav.*` message key base. */
  href:
    '/dashboard' | '/knowledge-base' | '/playground' | '/conversations' | '/widget' | '/settings';
  key: 'dashboard' | 'knowledgeBase' | 'playground' | 'conversations' | 'widget' | 'settings';
  icon: LucideIcon;
}

/** The six dashboard sections, in sidebar order. Keep in sync with PROTECTED_PREFIXES. */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/dashboard', key: 'dashboard', icon: LayoutDashboard },
  { href: '/knowledge-base', key: 'knowledgeBase', icon: BookOpen },
  { href: '/playground', key: 'playground', icon: Sparkles },
  { href: '/conversations', key: 'conversations', icon: MessageSquare },
  { href: '/widget', key: 'widget', icon: Code2 },
  { href: '/settings', key: 'settings', icon: Settings },
];

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
