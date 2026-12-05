import { useTranslations } from 'next-intl';

import { EmptyState } from '@/components/ui/empty-state';

/** Page title plus an empty state, until the section's own issue replaces it. */
export function PlaceholderPage({
  namespace,
}: {
  namespace: 'dashboard' | 'kb' | 'playground' | 'conversations' | 'widget' | 'settings';
}) {
  const t = useTranslations(namespace);
  const shell = useTranslations('shell');
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
      <EmptyState title={shell('comingSoonTitle')} description={shell('comingSoonBody')} />
    </>
  );
}
