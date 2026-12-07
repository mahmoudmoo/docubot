import { routing } from '@/i18n/routing';
import { localeAlternates, localizedUrl } from '@/lib/seo';

import type { MetadataRoute } from 'next';

/** Public, indexable pages. Each entry lists its language alternates (`xhtml:link hreflang`). */
const PUBLIC_PATHS = ['', '/demo', '/signup'] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.flatMap((path) =>
    routing.locales.map((locale) => ({
      url: localizedUrl(locale, path),
      alternates: { languages: localeAlternates(locale, path).languages },
      changeFrequency: path === '' ? ('weekly' as const) : ('monthly' as const),
      priority: path === '' ? 1 : 0.6,
    })),
  );
}
