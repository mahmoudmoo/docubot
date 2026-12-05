'use client';

import { Check, Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { Button } from './button';

const COPIED_RESET_MS = 2000;

/**
 * Code is always left-to-right, even on Arabic pages (`dir="ltr"`), with a copy button.
 * Used for the embed snippet shown after onboarding.
 */
export function CodeBlock({ code }: { code: string }) {
  const t = useTranslations('common');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => {
      setCopied(false);
    }, COPIED_RESET_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [copied]);

  async function copy() {
    await navigator.clipboard.writeText(code);
    setCopied(true);
  }

  return (
    <div dir="ltr" className="border-border bg-muted relative rounded-lg border text-start">
      <pre
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- scrollable region must be keyboard reachable
        tabIndex={0}
        className="focus-visible:ring-ring overflow-x-auto rounded-lg p-4 pe-24 font-mono text-xs focus-visible:ring-2 focus-visible:outline-none"
      >
        <code>{code}</code>
      </pre>
      <Button
        variant="ghost"
        className="absolute end-2 top-2 px-2 py-1 text-xs"
        onClick={() => void copy()}
      >
        {copied ? (
          <Check className="size-3.5" aria-hidden="true" />
        ) : (
          <Copy className="size-3.5" aria-hidden="true" />
        )}
        <span aria-live="polite">{copied ? t('copied') : t('copy')}</span>
      </Button>
    </div>
  );
}
