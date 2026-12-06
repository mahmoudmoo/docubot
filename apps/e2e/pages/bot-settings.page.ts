import type { AppLocale } from './auth.page';
import type { Locator, Page } from '@playwright/test';

/** UI copy the specs rely on, per locale (mirrors apps/web/messages `widget`). */
const COPY = {
  en: {
    widgetTitle: 'Widget & install',
    botTitle: 'Customize your bot',
    name: 'Bot name',
    welcome: 'Welcome message',
    teal: 'Teal',
    pink: 'Pink',
    preview: 'Live preview',
    save: 'Save changes',
    saved: 'Bot settings saved.',
    skip: 'Skip for now',
    next: 'Continue',
    addQuestion: 'Add a question',
    question1: 'Suggested question 1',
    unsavedTitle: 'Discard unsaved changes?',
    stay: 'Keep editing',
    lowContrast: 'hard to read',
    customColor: 'Custom colour',
  },
  ar: {
    widgetTitle: 'الأداة والتركيب',
    botTitle: 'خصّص البوت',
    name: 'اسم البوت',
    welcome: 'رسالة الترحيب',
    teal: 'أخضر مزرق',
    pink: 'وردي',
    preview: 'معاينة مباشرة',
    save: 'حفظ التغييرات',
    saved: 'تم حفظ إعدادات البوت.',
    skip: 'تخطَّ الآن',
    next: 'متابعة',
    addQuestion: 'أضف سؤال',
    question1: 'السؤال المقترح 1',
    unsavedTitle: 'تتجاهل التغييرات غير المحفوظة؟',
    stay: 'كمّل التعديل',
    lowContrast: 'صعب القراءة',
    customColor: 'لون مخصص',
  },
} as const;

/** Page Object for the bot settings (Widget page and onboarding step 3). */
export class BotSettingsPage {
  readonly copy: (typeof COPY)[AppLocale];
  readonly name: Locator;
  readonly welcome: Locator;
  readonly customColor: Locator;
  readonly preview: Locator;
  readonly previewHeader: Locator;
  readonly save: Locator;

  constructor(
    readonly page: Page,
    readonly locale: AppLocale,
  ) {
    this.copy = locale === 'ar' ? COPY.ar : COPY.en;
    this.name = page.getByLabel(this.copy.name);
    this.welcome = page.getByLabel(this.copy.welcome);
    this.customColor = page.getByLabel(this.copy.customColor);
    this.preview = page.getByRole('region', { name: this.copy.preview });
    this.previewHeader = this.preview.locator('header');
    this.save = page.getByRole('button', { name: this.copy.save });
  }

  swatch(color: 'teal' | 'pink'): Locator {
    return this.page.getByRole('radio', {
      name: color === 'teal' ? this.copy.teal : this.copy.pink,
    });
  }

  async gotoWidget(): Promise<void> {
    await this.page.goto(`/${this.locale}/widget`);
  }
}
