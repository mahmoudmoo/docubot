import { getTranslations } from 'next-intl/server';

import { OnboardingWizard } from '@/components/onboarding/onboarding-wizard';

import type { Metadata } from 'next';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'onboarding' });
  return { title: `${t('title')} · DocuBot` };
}

/** Onboarding wizard. Protected by `src/proxy.ts`; progress is stored on the server. */
export default function OnboardingPage() {
  return <OnboardingWizard />;
}
