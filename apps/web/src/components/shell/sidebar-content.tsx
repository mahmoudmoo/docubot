'use client';

import { MessageCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { LanguageSwitcher } from '@/components/language-switcher';
import { Button } from '@/components/ui/button';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { logout } from '@/lib/api/auth';
import { useApiClient } from '@/lib/api/use-api-client';
import { cn } from '@/lib/utils';

import { isActive, NAV_ITEMS } from './nav-items';

export interface SidebarContentProps {
  workspaceName: string | null;
  /** Called when a link is followed, so the mobile drawer can close. */
  onNavigate?: () => void;
}

/** Logo, workspace, navigation and account actions: shared by the sidebar and the drawer. */
export function SidebarContent({ workspaceName, onNavigate }: SidebarContentProps) {
  const t = useTranslations('shell');
  const pathname = usePathname();
  const router = useRouter();
  const api = useApiClient();
  const [loggingOut, setLoggingOut] = useState(false);

  const onLogout = async () => {
    setLoggingOut(true);
    try {
      await logout(api);
    } catch {
      // Ignored on purpose: the user must not be stuck in the shell because logout failed.
    } finally {
      router.replace('/login');
    }
  };

  return (
    <div className="flex h-full flex-col gap-4 p-4">
      <div className="flex items-center gap-2 font-semibold">
        <MessageCircle className="text-primary size-5" aria-hidden="true" />
        {t('brand')}
      </div>

      <div className="border-border border-b pb-3">
        <p className="text-muted-foreground text-xs">{t('workspace')}</p>
        <p className="truncate text-sm font-semibold">{workspaceName ?? t('untitledWorkspace')}</p>
      </div>

      <nav aria-label={t('navLabel')}>
        <ul className="flex flex-col gap-1">
          {NAV_ITEMS.map(({ href, key, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  onClick={onNavigate}
                  className={cn(
                    'focus-visible:ring-ring flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none',
                    active ? 'bg-[#EEF0FF] text-[#3730A3]' : 'text-foreground hover:bg-muted',
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {t(`nav.${key}`)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="mt-auto flex flex-col gap-2">
        <LanguageSwitcher />
        <Link
          href="/demo"
          target="_blank"
          rel="noopener"
          className="border-border hover:bg-muted focus-visible:ring-ring rounded-md border px-4 py-2 text-center text-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
        >
          {t('viewDemo')}
        </Link>
        <Button variant="ghost" loading={loggingOut} onClick={() => void onLogout()}>
          {t('logout')}
        </Button>
      </div>
    </div>
  );
}
