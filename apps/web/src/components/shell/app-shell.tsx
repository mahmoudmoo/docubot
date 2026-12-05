'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Menu, MessageCircle, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';

import { Link } from '@/i18n/navigation';
import type { AuthSession } from '@docubot/shared';

import { SidebarContent } from './sidebar-content';

/**
 * The authenticated frame. From 768 px up: a fixed sidebar on the inline-start edge (left in
 * English, right in Arabic, because it uses logical properties). Below that: a top bar whose
 * menu button opens the same content in a drawer. The drawer is a Radix dialog, which traps
 * focus, closes on Escape and restores focus to the button.
 */
export function AppShell({ session, children }: { session: AuthSession; children: ReactNode }) {
  const t = useTranslations('shell');
  const common = useTranslations('common');
  const [open, setOpen] = useState(false);
  const { workspace } = session;

  // A shell on screen proves the server confirmed the session: re-arm SessionRecovery.
  useEffect(() => {
    sessionStorage.removeItem('docubot:session-recovery');
  }, []);

  return (
    <div className="bg-muted/60 min-h-dvh md:flex">
      <aside className="bg-background border-border hidden w-60 shrink-0 border-e md:block">
        <div className="sticky top-0 h-dvh overflow-y-auto">
          <SidebarContent workspaceName={workspace.name} />
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="bg-background border-border flex items-center justify-between border-b px-4 py-2 md:hidden">
          <div className="flex items-center gap-2 font-semibold">
            <MessageCircle className="text-primary size-5" aria-hidden="true" />
            {t('brand')}
          </div>
          <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
            <DialogPrimitive.Trigger
              aria-label={t('openMenu')}
              className="hover:bg-muted focus-visible:ring-ring rounded-md p-2 focus-visible:ring-2 focus-visible:outline-none"
            >
              <Menu className="size-5" aria-hidden="true" />
            </DialogPrimitive.Trigger>
            <DialogPrimitive.Portal>
              <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-slate-900/50" />
              <DialogPrimitive.Content className="bg-background fixed inset-y-0 start-0 z-50 w-72 max-w-[85%] overflow-y-auto shadow-xl">
                <DialogPrimitive.Title className="sr-only">{t('menuTitle')}</DialogPrimitive.Title>
                <DialogPrimitive.Description className="sr-only">
                  {t('menuDescription')}
                </DialogPrimitive.Description>
                <DialogPrimitive.Close
                  aria-label={common('close')}
                  className="focus-visible:ring-ring absolute end-3 top-3 rounded-sm p-1 focus-visible:ring-2 focus-visible:outline-none"
                >
                  <X className="size-4" aria-hidden="true" />
                </DialogPrimitive.Close>
                <SidebarContent
                  workspaceName={workspace.name}
                  onNavigate={() => {
                    setOpen(false);
                  }}
                />
              </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
          </DialogPrimitive.Root>
        </header>

        <main className="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6">
          {workspace.onboardingCompletedAt === null ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#C7CCF8] bg-[#EEF0FF] px-4 py-3 text-sm text-[#3730A3]"
            >
              <span className="font-medium">{t('finishSetup')}</span>
              <Link href="/onboarding" className="font-semibold underline">
                {t('finishSetupLink')}
              </Link>
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
