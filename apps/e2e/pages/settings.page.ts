import type { AppLocale } from './auth.page';
import type { Locator, Page } from '@playwright/test';

/** UI copy the specs rely on, per locale (mirrors apps/web/messages `settings`). */
const COPY = {
  en: {
    title: 'Settings',
    name: 'Company name',
    language: 'Answer language',
    fallback: "When the bot can't answer",
    sayOnly: 'Say so only',
    save: 'Save changes',
    saved: 'Settings saved.',
    email: 'Email',
    changePassword: 'Change password',
    current: 'Current password',
    next: 'New password',
    confirm: 'Confirm new password',
    updatePassword: 'Update password',
    passwordSaved: 'Password updated. Your other devices were signed out.',
    wrongCurrent: 'The current password is incorrect.',
    deleteWorkspace: 'Delete workspace',
    deleteTitle: 'Delete this workspace?',
    deleteConfirm: 'Delete permanently',
  },
  ar: {
    title: 'الإعدادات',
    name: 'اسم الشركة',
    language: 'لغة الإجابة',
    fallback: 'عندما لا يستطيع البوت الإجابة',
    sayOnly: 'قول ذلك فقط',
    save: 'حفظ التغييرات',
    saved: 'تم حفظ الإعدادات.',
    email: 'البريد الإلكتروني',
    changePassword: 'تغيير كلمة المرور',
    current: 'كلمة المرور الحالية',
    next: 'كلمة المرور الجديدة',
    confirm: 'تأكيد كلمة المرور الجديدة',
    updatePassword: 'تحديث كلمة المرور',
    passwordSaved: 'تم تحديث كلمة المرور. تم تسجيل خروج أجهزتك الأخرى.',
    wrongCurrent: 'كلمة المرور الحالية غير صحيحة.',
    deleteWorkspace: 'حذف مساحة العمل',
    deleteTitle: 'حذف مساحة العمل هذه؟',
    deleteConfirm: 'حذف نهائيًا',
  },
} as const;

/** Page Object for /[locale]/settings. */
export class SettingsPage {
  readonly copy: (typeof COPY)[AppLocale];
  readonly heading: Locator;
  readonly name: Locator;
  readonly language: Locator;
  readonly fallback: Locator;
  readonly save: Locator;
  readonly email: Locator;
  readonly dialog: Locator;

  constructor(
    readonly page: Page,
    readonly locale: AppLocale,
  ) {
    this.copy = locale === 'ar' ? COPY.ar : COPY.en;
    const { copy } = this;
    this.heading = page.getByRole('main').getByRole('heading', { level: 1 });
    this.name = page.getByLabel(copy.name);
    this.language = page.getByLabel(copy.language);
    this.fallback = page.getByLabel(copy.fallback);
    this.save = page.getByRole('button', { name: copy.save });
    this.email = page.getByLabel(copy.email, { exact: true });
    this.dialog = page.getByRole('dialog');
  }

  async goto(): Promise<void> {
    await this.page.goto(`/${this.locale}/settings`);
  }

  /** Opens the change-password dialog and submits it. */
  async changePassword(current: string, next: string): Promise<void> {
    const { copy, dialog } = this;
    await this.page.getByRole('button', { name: copy.changePassword }).click();
    await dialog.getByLabel(copy.current, { exact: true }).fill(current);
    await dialog.getByLabel(copy.next, { exact: true }).fill(next);
    await dialog.getByLabel(copy.confirm, { exact: true }).fill(next);
    await dialog.getByRole('button', { name: copy.updatePassword }).click();
  }
}
