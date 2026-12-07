import { getSiteUrl } from '@/lib/site-url';

import type { MetadataRoute } from 'next';

/** Crawlers may read the public pages; the signed-in app and the API proxy stay out of the index. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/api/',
        '/*/dashboard',
        '/*/onboarding',
        '/*/knowledge-base',
        '/*/playground',
        '/*/conversations',
        '/*/widget',
        '/*/settings',
      ],
    },
    sitemap: `${getSiteUrl()}/sitemap.xml`,
  };
}
