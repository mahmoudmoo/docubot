import { useTranslations } from 'next-intl';

import { SessionPlaceholder } from '@/components/auth/session-placeholder';

/** Placeholder until the onboarding wizard lands (DOC-8). Protected by the middleware. */
export default function OnboardingPage() {
  const t = useTranslations('onboarding');
  return <SessionPlaceholder title={t('title')} />;
}
