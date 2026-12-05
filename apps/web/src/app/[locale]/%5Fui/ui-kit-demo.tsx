'use client';

import { ChevronRight } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { LanguageSwitcher } from '@/components/language-switcher';
import { Badge, type BadgeStatus } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { Chips } from '@/components/ui/chips';
import { CodeBlock } from '@/components/ui/code-block';
import { ColorSwatchPicker } from '@/components/ui/color-swatch-picker';
import { ConfirmDialog } from '@/components/ui/dialog';
import { DirectionalIcon } from '@/components/ui/directional-icon';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableCell, TableHeaderCell } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';

const BADGES: readonly BadgeStatus[] = [
  'ready',
  'processing',
  'failed',
  'answered',
  'unanswered',
  'negative',
];

const EMBED_SNIPPET =
  '<script src="https://cdn.docubot.example/widget.js" data-bot="demo" async></script>';

/** Every shared component, in the direction of the current locale. */
export function UiKitDemo() {
  const t = useTranslations('dev');
  const common = useTranslations('common');
  const format = useFormatter();
  const toast = useToast();
  const [filter, setFilter] = useState('all');
  const [color, setColor] = useState('#4F46E5');
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <LanguageSwitcher />
      </header>
      <p className="text-muted-foreground">{t('intro')}</p>

      <Card>
        <CardTitle>{t('buttons')}</CardTitle>
        <div className="flex flex-wrap gap-2">
          <Button>{t('primary')}</Button>
          <Button variant="ghost">{t('ghost')}</Button>
          <Button variant="danger">{t('danger')}</Button>
          <Button disabled>{t('disabled')}</Button>
          <Button loading>{t('loading')}</Button>
          <Button variant="ghost">
            {t('next')}
            <DirectionalIcon icon={ChevronRight} />
          </Button>
        </div>
      </Card>

      <Card>
        <CardTitle>{t('forms')}</CardTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={t('nameLabel')} hint={t('nameHint')} required>
            <Input defaultValue={t('nameValue')} />
          </FormField>
          <FormField label={t('emailLabel')} error={t('emailError')}>
            <Input type="email" defaultValue="smile@" dir="ltr" />
          </FormField>
          <FormField label={t('planLabel')}>
            <Select defaultValue="starter">
              <option value="starter">{t('planStarter')}</option>
              <option value="pro">{t('planPro')}</option>
            </Select>
          </FormField>
          <FormField label={t('messageLabel')}>
            <Textarea />
          </FormField>
        </div>
      </Card>

      <Card>
        <CardTitle>{t('badges')}</CardTitle>
        <div className="flex flex-wrap gap-2">
          {BADGES.map((status) => (
            <Badge key={status} status={status}>
              {t(status)}
            </Badge>
          ))}
        </div>
      </Card>

      <Card>
        <CardTitle>{t('chips')}</CardTitle>
        <Chips
          label={t('chips')}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: t('all') },
            { value: 'ready', label: t('ready') },
            { value: 'failed', label: t('failed') },
          ]}
        />
      </Card>

      <Card>
        <CardTitle>{t('table')}</CardTitle>
        <Table label={t('table')}>
          <thead>
            <tr>
              <TableHeaderCell>{t('colName')}</TableHeaderCell>
              <TableHeaderCell>{t('colStatus')}</TableHeaderCell>
              <TableHeaderCell>{format.number(1234.5)}</TableHeaderCell>
            </tr>
          </thead>
          <tbody>
            <tr>
              <TableCell>{t('rowOne')}</TableCell>
              <TableCell>
                <Badge status="ready">{t('ready')}</Badge>
              </TableCell>
              <TableCell>
                {format.dateTime(new Date(Date.UTC(2026, 0, 15)), {
                  dateStyle: 'medium',
                  timeZone: 'UTC',
                })}
              </TableCell>
            </tr>
            <tr>
              <TableCell>{t('rowTwo')}</TableCell>
              <TableCell>
                <Badge status="processing">{t('processing')}</Badge>
              </TableCell>
              <TableCell>{format.number(42)}</TableCell>
            </tr>
          </tbody>
        </Table>
      </Card>

      <Card>
        <CardTitle>{t('feedback')}</CardTitle>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-4 w-1/2" />
          <EmptyState title={t('emptyTitle')} description={t('emptyBody')} />
          <ErrorState
            title={t('errorTitle')}
            description={t('errorBody')}
            retryLabel={common('retry')}
            onRetry={() => {
              toast.show(t('toastMessage'));
            }}
          />
          <div className="flex gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                toast.show(t('toastMessage'));
              }}
            >
              {t('showToast')}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setDialogOpen(true);
              }}
            >
              {t('openDialog')}
            </Button>
          </div>
        </div>
      </Card>

      <Card>
        <CardTitle>{t('code')}</CardTitle>
        <CodeBlock code={EMBED_SNIPPET} />
      </Card>

      <Card>
        <CardTitle>{t('swatches')}</CardTitle>
        <ColorSwatchPicker
          label={t('colorLabel')}
          value={color}
          onChange={setColor}
          options={[
            { value: '#4F46E5', label: t('colorIndigo') },
            { value: '#047857', label: t('colorEmerald') },
            { value: '#BE123C', label: t('colorRose') },
            { value: '#B45309', label: t('colorAmber') },
          ]}
        />
      </Card>

      <ConfirmDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={t('dialogTitle')}
        description={t('dialogBody')}
        confirmLabel={common('delete')}
        cancelLabel={common('cancel')}
        destructive
        onConfirm={() => {
          setDialogOpen(false);
        }}
      />
    </main>
  );
}
