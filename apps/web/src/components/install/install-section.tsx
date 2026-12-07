'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { useRotateKey } from '@/components/bot/use-bot';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import type { Bot } from '@docubot/shared';

import { EmbedSnippet } from './embed-snippet';
import { PasteGuide } from './paste-guide';

/** "Install code" on the Widget page: the snippet, where to paste it, and key rotation. */
export function InstallSection({ bot }: { bot: Bot }) {
  const t = useTranslations('install');
  const common = useTranslations('common');
  const toast = useToast();
  const rotate = useRotateKey();
  const [confirming, setConfirming] = useState(false);

  const onConfirm = async () => {
    try {
      await rotate.mutateAsync();
      setConfirming(false);
      toast.show(t('rotated'));
    } catch {
      toast.show(t('rotateFailed'), 'error');
    }
  };

  return (
    <section
      aria-labelledby="install-code-heading"
      className="border-border bg-background flex flex-col gap-4 rounded-lg border p-5"
    >
      <div>
        <h2 id="install-code-heading" className="text-base font-semibold">
          {t('title')}
        </h2>
        <p className="text-muted-foreground mt-1 text-sm">{t('intro')}</p>
      </div>
      <EmbedSnippet publicKey={bot.publicKey} />
      <PasteGuide />
      <div className="border-border flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-muted-foreground max-w-prose text-sm">{t('rotateHint')}</p>
        <Button
          variant="danger"
          onClick={() => {
            setConfirming(true);
          }}
        >
          {t('rotate')}
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('rotateConfirmTitle')}
        description={t('rotateConfirmBody')}
        confirmLabel={t('rotateConfirm')}
        cancelLabel={common('cancel')}
        onConfirm={() => void onConfirm()}
        destructive
        loading={rotate.isPending}
      />
    </section>
  );
}
