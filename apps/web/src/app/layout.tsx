import { getSiteUrl } from '@/lib/site-url';

import './globals.css';

import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// Base for every relative metadata URL (Open Graph image, canonical links).
export const metadata: Metadata = { metadataBase: new URL(getSiteUrl()) };

// The `<html>` and `<body>` tags live in app/[locale]/layout.tsx because `lang` and `dir`
// depend on the locale segment.
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return children;
}
