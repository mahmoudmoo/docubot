export type UiLanguage = 'en' | 'ar';

const en = {
  openChat: 'Open chat',
  closeChat: 'Close chat',
  chatLabel: '{name} chat',
  subtitle: "Answers from {business}'s documents",
  placeholder: 'Type your question...',
  inputLabel: 'Your question',
  send: 'Send',
  poweredBy: 'Powered by DocuBot',
  source: 'Source',
  helpful: 'Helpful',
  notHelpful: 'Not helpful',
  typing: 'Typing…',
  error: 'Something went wrong. Please try again.',
  retry: 'Retry',
  rateLimited: "You're sending messages too quickly. Please wait {seconds} seconds and try again.",
  suggestions: 'Suggested questions',
  leadLabel: 'Your email',
  leadSend: 'Send',
  leadInvalid: 'Please enter a valid email.',
  leadThanks: 'Thanks! The team will contact you.',
};

export type Messages = typeof en;

const ar: Messages = {
  openChat: 'فتح المحادثة',
  closeChat: 'إغلاق المحادثة',
  chatLabel: 'محادثة {name}',
  subtitle: 'إجابات من مستندات {business}',
  placeholder: 'اكتب سؤالك...',
  inputLabel: 'سؤالك',
  send: 'إرسال',
  poweredBy: 'مدعوم من DocuBot',
  source: 'المصدر',
  helpful: 'مفيدة',
  notHelpful: 'غير مفيدة',
  typing: 'جارٍ الكتابة…',
  error: 'حدث خطأ. حاول مرة أخرى.',
  retry: 'إعادة المحاولة',
  rateLimited: 'أنت ترسل رسائل بسرعة كبيرة. انتظر {seconds} ثانية ثم حاول مرة أخرى.',
  suggestions: 'أسئلة مقترحة',
  leadLabel: 'إيميلك',
  leadSend: 'ابعت',
  leadInvalid: 'اكتب إيميل صحيح.',
  leadThanks: 'تمام! الفريق هيتواصل معاك.',
};

/** UI strings of a language. */
export function messagesFor(language: UiLanguage): Messages {
  return language === 'ar' ? ar : en;
}

/** Replaces `{name}` placeholders. Values are inserted as text, never parsed as HTML. */
export function format(template: string, values: Record<string, string | number>): string {
  const known = new Map(Object.entries(values));
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = known.get(key);
    return value === undefined ? match : String(value);
  });
}

const ARABIC_LETTER = /\p{Script=Arabic}/u;
const ANY_LETTER = /\p{L}/u;

/**
 * Writing direction of a message: right-to-left when at least 30 % of its letters are Arabic
 * (the API's language rule), so a mixed "AXA تأمين" question still reads right-to-left.
 */
export function textDirection(text: string): 'rtl' | 'ltr' {
  let letters = 0;
  let arabic = 0;
  for (const char of text) {
    if (!ANY_LETTER.test(char)) continue;
    letters++;
    if (ARABIC_LETTER.test(char)) arabic++;
  }
  return letters > 0 && arabic >= letters * 0.3 ? 'rtl' : 'ltr';
}
