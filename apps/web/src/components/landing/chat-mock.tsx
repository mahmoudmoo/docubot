import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';

interface MockMessage {
  from: 'customer' | 'bot';
  lang: 'ar' | 'en';
  text: string;
  /** Source file shown under a bot answer, with the "Source" label in the answer's language. */
  source?: { label: string; file: string };
}

/**
 * A sample conversation. It is demo content (the fictional Smile Care clinic), not UI chrome:
 * each message stays in its own language on both locale versions of the page, exactly as a
 * real visitor's chat would.
 */
const MESSAGES: readonly MockMessage[] = [
  { from: 'customer', lang: 'ar', text: 'الكشف عندكم بكام؟' },
  {
    from: 'bot',
    lang: 'ar',
    text: 'سعر كشف الأسنان 300 جنيه، وتنظيف الجير 450 جنيه.',
    source: { label: 'المصدر', file: 'prices-2026.pdf' },
  },
  { from: 'customer', lang: 'en', text: 'Do you accept AXA insurance?' },
  {
    from: 'bot',
    lang: 'en',
    text: 'Yes — we accept MedNet, GlobeMed and AXA.',
    source: { label: 'Source', file: 'insurance-partners.pdf' },
  },
];

/** The hero's chat card: one Arabic and one English question, each answered with its source. */
export function ChatMock() {
  const t = useTranslations('landing.chat');

  return (
    <figure
      aria-label={t('label')}
      className="bg-background border-border rounded-lg border p-4 shadow-xl shadow-slate-900/5"
    >
      <figcaption className="border-border flex items-center gap-3 border-b pb-3">
        <span className="bg-primary size-8 shrink-0 rounded-full" aria-hidden="true" />
        <span>
          <span className="block text-xs font-semibold">{t('name')}</span>
          <span className="text-muted-foreground block text-xs">{t('subtitle')}</span>
        </span>
      </figcaption>
      <ul className="mt-3 flex flex-col gap-2.5">
        {MESSAGES.map((message) => (
          <li
            key={message.text}
            className={cn('flex', message.from === 'customer' ? 'justify-end' : 'justify-start')}
          >
            <p
              lang={message.lang}
              dir={message.lang === 'ar' ? 'rtl' : 'ltr'}
              className={cn(
                'max-w-[85%] rounded-2xl px-3.5 py-2 text-sm',
                message.from === 'customer'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-foreground',
              )}
            >
              {message.text}
              {message.source ? (
                <span className="text-muted-foreground mt-1 block text-xs">
                  {message.source.label}: {message.source.file}
                </span>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
    </figure>
  );
}
