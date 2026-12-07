import { ArrowRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

import { ChatMock } from './chat-mock';

/** Hero: eyebrow, H1, subtitle, the two calls to action and the sample chat. */
export function Hero() {
  const t = useTranslations('landing.hero');
  const locale = useLocale();

  return (
    <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-10 sm:px-6 md:grid-cols-2 md:py-16">
      <div>
        <p className="text-primary text-xs font-semibold">{t('eyebrow')}</p>
        <h1 className="mt-3 text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl lg:text-5xl">
          {t('title')}
        </h1>
        <p className="text-muted-foreground mt-5 max-w-xl text-base leading-relaxed">
          {t('subtitle')}
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link href="/signup" className={buttonVariants({ variant: 'primary' })}>
            {t('primaryCta')}
          </Link>
          {/* A full page load: the demo embeds the widget, which must not outlive that page. */}
          <a
            href={`/${locale}/demo`}
            className={cn(
              buttonVariants({ variant: 'secondary' }),
              'border-primary/40 text-primary hover:bg-primary-soft',
            )}
          >
            {t('demoCta')}
            <ArrowRight className="size-4 rtl:-scale-x-100" aria-hidden="true" />
          </a>
        </div>
      </div>
      <ChatMock />
    </section>
  );
}
