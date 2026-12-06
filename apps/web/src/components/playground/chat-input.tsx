'use client';

import { SendHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import { DirectionalIcon } from '@/components/ui/directional-icon';
import { controlClasses } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { CHAT_MESSAGE_MAX_LENGTH } from '@docubot/shared';

/** The character counter appears once a question is this close to the limit. */
export const COUNTER_THRESHOLD = CHAT_MESSAGE_MAX_LENGTH - 200;

export interface ChatInputProps {
  /** True while an answer streams: the input and the button are disabled. */
  busy: boolean;
  onSend: (question: string) => void;
}

/**
 * Single-line question box: Enter sends, at most 1 000 characters (the API's limit), with a
 * counter near the limit. Focus returns to the box once the answer has finished.
 */
export function ChatInput({ busy, onSend }: ChatInputProps) {
  const t = useTranslations('playground.chat');
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const sentFromHere = useRef(false);
  const counterId = useId();
  const showCounter = value.length >= COUNTER_THRESHOLD;
  const canSend = !busy && value.trim() !== '';

  useEffect(() => {
    if (!busy && sentFromHere.current) {
      sentFromHere.current = false;
      inputRef.current?.focus();
    }
  }, [busy]);

  return (
    <form
      className="border-border flex items-center gap-2 border-t p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSend) return;
        sentFromHere.current = true;
        onSend(value);
        setValue('');
      }}
    >
      <label htmlFor={`${counterId}-input`} className="sr-only">
        {t('inputLabel')}
      </label>
      <div className="relative flex-1">
        <input
          ref={inputRef}
          id={`${counterId}-input`}
          type="text"
          dir="auto"
          autoComplete="off"
          className={cn(controlClasses, 'h-11', showCounter && 'pe-24')}
          placeholder={t('placeholder')}
          maxLength={CHAT_MESSAGE_MAX_LENGTH}
          value={value}
          disabled={busy}
          aria-describedby={showCounter ? counterId : undefined}
          onChange={(event) => {
            setValue(event.target.value);
          }}
        />
        {showCounter ? (
          <span
            id={counterId}
            className={cn(
              'pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs tabular-nums',
              value.length >= CHAT_MESSAGE_MAX_LENGTH ? 'text-danger' : 'text-muted-foreground',
            )}
          >
            {t('counter', { count: value.length, max: CHAT_MESSAGE_MAX_LENGTH })}
          </span>
        ) : null}
      </div>
      <button
        type="submit"
        disabled={!canSend}
        aria-label={t('send')}
        className="bg-primary text-primary-foreground hover:bg-primary-hover focus-visible:ring-ring inline-flex size-11 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-60"
      >
        <DirectionalIcon icon={SendHorizontal} />
      </button>
    </form>
  );
}
