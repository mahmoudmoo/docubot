import { useTranslations } from 'next-intl';

import { paintableColor } from './bot-values';

export interface WidgetPreviewProps {
  name: string;
  welcomeMessage: string;
  color: string;
  suggestedQuestions: readonly string[];
}

/**
 * The chat panel exactly as a visitor will see it, driven by the unsaved form state. The real
 * widget (DOC-17) renders the same structure: header in the bot colour, greeting bubble that
 * keeps line breaks, suggested chips, input and the "Powered by" line. Purely presentational.
 */
export function WidgetPreview({
  name,
  welcomeMessage,
  color,
  suggestedQuestions,
}: WidgetPreviewProps) {
  const t = useTranslations('widget');
  const accent = paintableColor(color);
  const questions = suggestedQuestions.map((question) => question.trim()).filter(Boolean);

  return (
    <section
      aria-label={t('previewTitle')}
      className="border-border bg-background overflow-hidden rounded-xl border shadow-md"
    >
      <header
        className="px-4 py-3 text-sm font-semibold text-white"
        style={{ backgroundColor: accent }}
        dir="auto"
        data-testid="preview-header"
      >
        {name.trim() || ' '}
      </header>
      <div className="flex flex-col gap-3 p-3">
        {/* One direction per line: an Arabic line and an English line must each align and punctuate on their own. */}
        <p
          className="bg-muted text-foreground rounded-lg px-3 py-2 text-sm whitespace-pre-line"
          data-testid="preview-welcome"
        >
          {welcomeMessage.split('\n').map((line, index) => (
            // Lines have no identity beyond their position.
            <span key={index} className="block min-h-[1lh]" dir="auto">
              {line}
            </span>
          ))}
        </p>
        {questions.length > 0 ? (
          <ul aria-label={t('preview.suggestedLabel')} className="flex flex-wrap gap-2">
            {questions.map((question, index) => (
              <li
                key={`${question}-${String(index)}`}
                className="rounded-full border px-3 py-1 text-xs"
                style={{ borderColor: accent, color: accent }}
                dir="auto"
              >
                {question}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="border-border text-muted-foreground border-t px-4 py-2.5 text-sm">
        {t('preview.placeholder')}
      </div>
      <p className="text-muted-foreground pb-2 text-center text-[11px]">{t('preview.powered')}</p>
    </section>
  );
}
