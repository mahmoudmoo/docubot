import { IBM_Plex_Sans_Arabic, Inter } from 'next/font/google';

// Inter for Latin, IBM Plex Sans Arabic for Arabic (Engineering Standards §11).
// Exposed as CSS variables and combined in the Tailwind `font-sans` stack.
export const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

export const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plex-arabic',
  display: 'swap',
});
