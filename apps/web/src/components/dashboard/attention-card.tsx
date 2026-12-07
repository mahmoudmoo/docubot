import { useTranslations } from 'next-intl';

import { buttonVariants } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import type { StatsOverview } from '@docubot/shared';

export function AttentionSkeleton() {
  return (
    <Card aria-hidden="true" className="flex flex-col gap-3">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-9 w-full" />
    </Card>
  );
}

/** The latest unanswered questions, with a shortcut to review them all. */
export function AttentionCard({ items }: { items: StatsOverview['attention'] }) {
  const t = useTranslations('dashboard');
  return (
    <Card className="flex flex-col gap-3">
      <CardTitle className="mb-0">{t('attention.title')}</CardTitle>
      <p className="text-muted-foreground text-sm">
        {items.length === 0 ? t('attention.none') : t('attention.description')}
      </p>
      {items.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li
              key={item.conversationId}
              className="bg-warning-soft text-warning rounded-md px-3 py-2 text-sm"
            >
              <bdi>{item.question}</bdi>
              {item.hasLead ? <span> — {t('attention.leftEmail')}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      <Link
        href="/conversations?filter=unanswered"
        className={buttonVariants({ variant: 'secondary', className: 'w-fit' })}
      >
        {t('attention.review')}
      </Link>
    </Card>
  );
}
