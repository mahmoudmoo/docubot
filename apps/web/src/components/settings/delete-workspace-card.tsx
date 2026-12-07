'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { FormAlert } from '@/components/auth/form-alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useRouter } from '@/i18n/navigation';
import { useApiClient } from '@/lib/api/use-api-client';
import { deleteWorkspace } from '@/lib/api/workspace';

/** Mounted only while open, so the typed text never survives closing the dialog. */
function DeleteDialog({ phrase }: { phrase: string }) {
  const t = useTranslations('settings.danger');
  const api = useApiClient();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // Exact match, like the API: no trimming and no case folding.
  const matches = typed === phrase;

  const onSubmit = async (event: React.SyntheticEvent) => {
    event.preventDefault();
    if (!matches) return;
    setBusy(true);
    setFailed(false);
    try {
      await deleteWorkspace(api, phrase);
      // The account is gone and the API cleared the cookies: drop cached data, leave the app.
      queryClient.clear();
      router.replace('/');
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <DialogContent title={t('dialogTitle')} description={t('dialogDescription')}>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
        {failed ? <FormAlert>{t('failed')}</FormAlert> : null}
        <FormField
          label={t.rich('confirmLabel', {
            phrase,
            b: (chunks) => (
              <strong dir="auto" className="break-all">
                {chunks}
              </strong>
            ),
          })}
        >
          <Input
            value={typed}
            autoComplete="off"
            spellCheck={false}
            dir="auto"
            onChange={(event) => {
              setTyped(event.target.value);
            }}
          />
        </FormField>
        <div className="flex justify-end">
          <Button type="submit" variant="danger" loading={busy} disabled={!matches}>
            {t('confirmButton')}
          </Button>
        </div>
      </form>
    </DialogContent>
  );
}

/**
 * The danger zone. `phrase` is what must be typed: the workspace name, or the owner's email
 * when the workspace never got a name (the API applies the same rule).
 */
export function DeleteWorkspaceCard({ phrase }: { phrase: string }) {
  const t = useTranslations('settings.danger');
  const [open, setOpen] = useState(false);

  return (
    <section
      aria-labelledby="settings-danger-title"
      className="border-danger/40 bg-background rounded-lg border p-5 shadow-sm"
    >
      <h2 id="settings-danger-title" className="text-danger text-base font-semibold">
        {t('title')}
      </h2>
      <p className="text-muted-foreground mt-1 mb-3 text-sm">{t('description')}</p>
      <Button
        variant="secondary"
        className="text-danger border-danger/40"
        onClick={() => {
          setOpen(true);
        }}
      >
        {t('button')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open ? <DeleteDialog phrase={phrase} /> : null}
      </Dialog>
    </section>
  );
}
