import { IBM_Plex_Sans_Arabic, Inter } from 'next/font/google';

// Inter for Latin, IBM Plex Sans Arabic for Arabic (Engineering Standards §11).
// Exposed as CSS variables and combined in the Tailwind `font-sans` stack.
export const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

export const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plex-arabic',
  // `optional`, not `swap`: Arabic has no size-adjusted fallback metrics, so a late swap reflows the
  // whole page (CLS 0.31 on the landing page). The preloaded font is used whenever it arrives within
  // ~100 ms, which is every cached visit; otherwise the system font stays for that page view.
  display: 'optional',
});
