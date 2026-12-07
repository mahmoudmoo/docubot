'use client';

import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';

const PLATFORMS = ['html', 'wordpress', 'shopify'] as const;

/** "Where do I paste this?" — text-only instructions per platform, as native disclosures. */
export function PasteGuide() {
  const t = useTranslations('install.where');
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{t('title')}</h3>
      <div className="border-border divide-border divide-y rounded-lg border">
        {PLATFORMS.map((platform) => (
          <details key={platform} className="group px-4 py-3">
            <summary className="focus-visible:ring-ring flex cursor-pointer list-none items-center justify-between gap-2 rounded-sm text-sm font-medium focus-visible:ring-2 focus-visible:outline-none">
              {t(`${platform}.title`)}
              <ChevronDown
                className="size-4 transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <p className="text-muted-foreground mt-2 text-sm">{t(`${platform}.body`)}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
