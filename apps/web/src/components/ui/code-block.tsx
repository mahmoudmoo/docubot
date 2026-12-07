'use client';

import { Check, Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { Button } from './button';

/** How long the "Copied" confirmation stays before the button returns to its idle label. */
export const COPIED_RESET_MS = 1500;

type CopyState = 'idle' | 'copied' | 'selected';

/** Selects the node's text so the user can press Ctrl/Cmd+C; returns whether the browser copied it. */
function selectAndCopy(node: HTMLElement): boolean {
  const selection = window.getSelection();
  if (!selection) return false;
  const range = document.createRange();
  range.selectNodeContents(node);
  selection.removeAllRanges();
  selection.addRange(range);
  try {
    // Deprecated but the only copy path on plain-http pages, where navigator.clipboard is absent.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    return document.execCommand('copy');
  } catch {
    return false;
  }
}

export interface CodeBlockProps {
  code: string;
  /** Idle label of the copy button. Defaults to the generic "Copy". */
  copyLabel?: string;
}

/**
 * Code is always left-to-right, even on Arabic pages (`dir="ltr"`), with a copy button.
 * Copy uses the async Clipboard API; where it is missing or refused (insecure context, denied
 * permission) the text is selected instead so the user can copy it by hand. The code is rendered
 * as a text node, never as HTML, so a snippet that contains markup cannot execute.
 */
export function CodeBlock({ code, copyLabel }: CodeBlockProps) {
  const t = useTranslations('common');
  const [state, setState] = useState<CopyState>('idle');
  const codeRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (state !== 'copied') return;
    const timer = setTimeout(() => {
      setState('idle');
    }, COPIED_RESET_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setState('copied');
    } catch {
      const node = codeRef.current;
      setState(node && selectAndCopy(node) ? 'copied' : 'selected');
    }
  }

  const message = state === 'copied' ? t('copied') : state === 'selected' ? t('copySelected') : '';

  return (
    <div dir="ltr" className="border-border bg-muted relative rounded-lg border text-start">
      <pre
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- scrollable region must be keyboard reachable
        tabIndex={0}
        className="focus-visible:ring-ring overflow-x-auto rounded-lg p-4 pe-32 font-mono text-xs whitespace-pre-wrap break-all focus-visible:ring-2 focus-visible:outline-none"
      >
        <code ref={codeRef}>{code}</code>
      </pre>
      <Button
        variant="ghost"
        className="absolute end-2 top-2 px-2 py-1 text-xs"
        onClick={() => void copy()}
      >
        {state === 'copied' ? (
          <Check className="size-3.5" aria-hidden="true" />
        ) : (
          <Copy className="size-3.5" aria-hidden="true" />
        )}
        {state === 'copied' ? t('copied') : (copyLabel ?? t('copy'))}
      </Button>
      <span aria-live="polite" className="sr-only">
        {message}
      </span>
    </div>
  );
}
