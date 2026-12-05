import type { ReactNode } from 'react';

import './globals.css';

// The `<html>` and `<body>` tags live in app/[locale]/layout.tsx because `lang` and `dir`
// depend on the locale segment.
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return children;
}
