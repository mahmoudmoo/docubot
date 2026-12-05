import { useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { AuthCard } from '@/components/auth/auth-card';
import { LoginForm } from '@/components/auth/login-form';
import { Link } from '@/i18n/navigation';

import type { Metadata } from 'next';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'auth' });
  return { title: `${t('loginTitle')} · DocuBot` };
}

export default function LoginPage() {
  const t = useTranslations('auth');

  return (
    <AuthCard
      title={t('loginTitle')}
      subtitle={t('loginSubtitle')}
      footer={
        <>
          {t('noAccount')}{' '}
          <Link href="/signup" className="text-primary font-medium hover:underline">
            {t('createAnAccount')}
          </Link>
        </>
      }
    >
      <LoginForm />
    </AuthCard>
  );
}
