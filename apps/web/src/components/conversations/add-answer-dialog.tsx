'use client';

import { useTranslations } from 'next-intl';

import { AddTextCard } from '@/components/knowledge-base/add-text-card';
import { Dialog, DialogContent } from '@/components/ui/dialog';

/**
 * The knowledge base's "Add text / FAQ" form in a dialog, with the visitor's question already
 * filled in, so the owner only has to write the answer. Remounted per open, so a previous
 * draft never leaks into the next conversation.
 */
export function AddAnswerDialog({
  open,
  onOpenChange,
  question,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  question: string;
}) {
  const t = useTranslations('conversations.addAnswer');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('title')} description={t('description')} className="max-w-lg">
        <AddTextCard
          bare
          initialQuestion={question}
          onClose={() => {
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
