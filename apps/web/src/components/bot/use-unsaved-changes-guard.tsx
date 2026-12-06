'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { ConfirmDialog } from '@/components/ui/dialog';

/**
 * Warns before unsaved edits are lost.
 * - Closing/reloading the tab: the browser's own `beforeunload` prompt.
 * - Clicking any in-app link (sidebar, logo...): intercepted in the capture phase, before the
 *   Next.js router sees it, and replaced by a confirmation dialog.
 * Returns the dialog to render next to the form.
 */
export function useUnsavedChangesGuard(dirty: boolean) {
  const t = useTranslations('widget.unsaved');
  const router = useRouter();
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) return;

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest('a[href]');
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === '_blank') return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname) return;
      event.preventDefault();
      event.stopPropagation();
      setTarget(`${url.pathname}${url.search}${url.hash}`);
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty]);

  const dialog = (
    <ConfirmDialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) setTarget(null);
      }}
      title={t('title')}
      description={t('description')}
      confirmLabel={t('leave')}
      cancelLabel={t('stay')}
      destructive
      onConfirm={() => {
        const destination = target;
        setTarget(null);
        // The href already carries the locale prefix, so use the raw Next router.
        if (destination) router.push(destination);
      }}
    />
  );
  return dialog;
}
