import { ImageResponse } from 'next/og';

import { routing } from '@/i18n/routing';

const BRAND = 'DocuBot';
const HEADLINE = 'Turn your documents into a support assistant that answers customers 24/7.';
const SUBLINE = 'Arabic & English · answers with sources';

export const alt = 'DocuBot — AI customer support from your documents';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/**
 * Social preview card, rendered once at build time. Latin text only on purpose: the card is
 * shared by both locales and `next/og` ships no Arabic-capable font, so Arabic would render as
 * empty boxes.
 */
export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: 80,
        background: '#4f46e5',
        color: '#ffffff',
      }}
    >
      <div style={{ fontSize: 96, fontWeight: 700 }}>{BRAND}</div>
      <div style={{ fontSize: 44, marginTop: 24, maxWidth: 900 }}>{HEADLINE}</div>
      <div style={{ fontSize: 30, marginTop: 40, opacity: 0.85 }}>{SUBLINE}</div>
    </div>,
    size,
  );
}

/** The card is identical for both locales; pre-render one per locale at build time. */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}
