import type { AnswerLanguage } from '../ai/language';
import type { FallbackMode } from '../generated/prisma/client';

/** The honest "not in our documents" reply, split so `SAY_ONLY` can drop the email request. */
const FALLBACK_COPY: Record<AnswerLanguage, { notFound: string; askEmail: string }> = {
  en: {
    notFound: "I couldn't find that in our documents.",
    askEmail: 'Leave your email and the team will get back to you.',
  },
  ar: {
    notFound: 'مش لاقي المعلومة دي في ملفاتنا.',
    askEmail: 'سيب إيميلك والفريق هيرد عليك.',
  },
};

/** The fallback reply in the question's language, adapted to the workspace's fallback mode. */
export function fallbackMessage(language: AnswerLanguage, mode: FallbackMode): string {
  const copy = language === 'ar' ? FALLBACK_COPY.ar : FALLBACK_COPY.en;
  return mode === 'ASK_EMAIL' ? `${copy.notFound} ${copy.askEmail}` : copy.notFound;
}
