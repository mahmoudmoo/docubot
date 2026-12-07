'use client';

import { useTranslations } from 'next-intl';

import { CodeBlock } from '@/components/ui/code-block';
import { buildEmbedSnippet } from '@/lib/install-snippet';

import { useWebOrigin } from './use-web-origin';

/** The ready-made `<script>` tag for a bot, in a copyable always-LTR block. */
export function EmbedSnippet({ publicKey }: { publicKey: string }) {
  const t = useTranslations('install');
  const origin = useWebOrigin();
  return (
    <div className="flex flex-col gap-2" role="group" aria-label={t('snippetLabel')}>
      <CodeBlock code={buildEmbedSnippet(origin, publicKey)} copyLabel={t('copyCode')} />
    </div>
  );
}
