import { useTranslations } from 'next-intl';

import { SessionPlaceholder } from '@/components/auth/session-placeholder';

/** Placeholder until the dashboard shell lands (DOC-9). Protected by the middleware. */
export default function DashboardPage() {
  const t = useTranslations('dashboard');
  return <SessionPlaceholder title={t('title')} />;
}
