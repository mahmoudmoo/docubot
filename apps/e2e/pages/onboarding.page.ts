import type { AppLocale } from './auth.page';
import type { Locator, Page } from '@playwright/test';

/** UI copy the specs rely on, per locale (mirrors apps/web/messages `onboarding`). */
const COPY = {
  en: {
    businessTitle: 'Tell us about your business',
    documentsTitle: 'Upload your first documents',
    installTitle: 'Install on your website',
    finish: 'Go to dashboard',
    skip: 'Skip for now',
    copyCode: 'Copy code',
    copied: 'Copied',
    playground: 'Test in Playground',
    rotate: 'Rotate key',
    rotateConfirm: 'Rotate key',
    rotateTitle: 'Rotate the install key?',
    name: 'Company name',
    website: 'Website',
    language: 'Default answer language',
    languageAuto: "Auto — reply in the customer's language",
    languageArabic: 'Arabic',
    back: 'Back',
    next: 'Continue',
    progress: 'Setup progress',
    nameTooShort: 'Enter at least 2 characters.',
    websiteInvalid: 'Enter a valid domain, for example smilecare.example.',
  },
  ar: {
    businessTitle: 'حدّثنا عن نشاطك التجاري',
    documentsTitle: 'ارفع مستنداتك الأولى',
    installTitle: 'ثبّته على موقعك',
    finish: 'اذهب إلى لوحة التحكم',
    skip: 'تخطَّ الآن',
    copyCode: 'انسخ الكود',
    copied: 'تم النسخ',
    playground: 'جرّبه في ساحة التجربة',
    rotate: 'تغيير المفتاح',
    rotateConfirm: 'غيّر المفتاح',
    rotateTitle: 'تغيّر مفتاح التركيب؟',
    name: 'اسم الشركة',
    website: 'الموقع الإلكتروني',
    language: 'لغة الإجابة الافتراضية',
    languageAuto: 'تلقائي — الرد بلغة العميل',
    languageArabic: 'العربية',
    back: 'رجوع',
    next: 'متابعة',
    progress: 'تقدّم الإعداد',
    nameTooShort: 'اكتب حرفين على الأقل.',
    websiteInvalid: 'اكتب نطاقًا صحيحًا، مثل smilecare.example.',
  },
} as const;

/** Page Object for the onboarding wizard at /[locale]/onboarding. */
export class OnboardingPage {
  readonly copy: (typeof COPY)[AppLocale];
  readonly heading: Locator;
  readonly name: Locator;
  readonly website: Locator;
  readonly language: Locator;
  readonly back: Locator;
  readonly next: Locator;
  readonly pills: Locator;

  constructor(
    readonly page: Page,
    readonly locale: AppLocale,
  ) {
    this.copy = locale === 'ar' ? COPY.ar : COPY.en;
    this.heading = page.getByRole('heading', { level: 1 });
    this.name = page.getByLabel(this.copy.name);
    this.website = page.getByLabel(this.copy.website);
    this.language = page.getByLabel(this.copy.language);
    this.back = page.getByRole('button', { name: this.copy.back });
    this.next = page.getByRole('button', { name: this.copy.next });
    this.pills = page.getByRole('list', { name: this.copy.progress }).getByRole('listitem');
  }

  async goto(): Promise<void> {
    await this.page.goto(`/${this.locale}/onboarding`);
  }
}
