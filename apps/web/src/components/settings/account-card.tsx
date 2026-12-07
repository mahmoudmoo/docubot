'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';

import { ChangePasswordDialog } from './change-password-dialog';

/** The signed-in email (read-only) and the entry point to changing the password. */
export function AccountCard({ email }: { email: string }) {
  const t = useTranslations('settings.account');
  const [open, setOpen] = useState(false);

  return (
    <Card aria-labelledby="settings-account-title">
      <CardTitle id="settings-account-title">{t('title')}</CardTitle>
      <div className="flex flex-col gap-4">
        <FormField label={t('emailLabel')}>
          <Input type="email" value={email} readOnly dir="ltr" />
        </FormField>
        <div>
          <Button
            variant="secondary"
            onClick={() => {
              setOpen(true);
            }}
          >
            {t('changePassword')}
          </Button>
        </div>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        {open ? (
          <ChangePasswordDialog
            onDone={() => {
              setOpen(false);
            }}
          />
        ) : null}
      </Dialog>
    </Card>
  );
}
