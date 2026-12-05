import { inter, plexArabic } from './fonts';

import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import './globals.css';

export const metadata: Metadata = {
  title: 'DocuBot',
  description:
    'AI customer-support chatbot that answers from your documents in Arabic and English.',
};

// `lang`/`dir` become locale-driven when i18n lands (DOC-6).
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" dir="ltr" className={`${inter.variable} ${plexArabic.variable}`}>
      <body>{children}</body>
    </html>
  );
}
