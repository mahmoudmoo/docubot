import type { Locator, Page } from '@playwright/test';

export type AppLocale = 'en' | 'ar';

/** UI copy the specs rely on, per locale (mirrors apps/web/messages). */
const COPY = {
  en: {
    signupTitle: 'Create your account',
    loginTitle: 'Log in',
    name: 'Full name',
    workEmail: 'Work email',
    email: 'Email',
    password: 'Password',
    createAccount: 'Create account',
    logIn: 'Log in',
    logOut: 'Log out',
    invalidCredentials: 'The email or password is incorrect.',
    showPassword: 'Show password',
    onboardingTitle: 'Tell us about your business',
    dashboardTitle: 'Dashboard',
  },
  ar: {
    signupTitle: 'أنشئ حسابك',
    loginTitle: 'تسجيل الدخول',
    name: 'الاسم بالكامل',
    workEmail: 'البريد الإلكتروني للعمل',
    email: 'البريد الإلكتروني',
    password: 'كلمة المرور',
    createAccount: 'إنشاء الحساب',
    logIn: 'تسجيل الدخول',
    logOut: 'تسجيل الخروج',
    invalidCredentials: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
    showPassword: 'إظهار كلمة المرور',
    onboardingTitle: 'حدّثنا عن نشاطك التجاري',
    dashboardTitle: 'لوحة التحكم',
  },
} as const;

export type AuthCopy = (typeof COPY)[AppLocale];

/** Page Object for /[locale]/signup and /[locale]/login. */
export class AuthPage {
  readonly copy: AuthCopy;
  readonly heading: Locator;
  readonly alert: Locator;

  constructor(
    readonly page: Page,
    readonly locale: AppLocale,
  ) {
    this.copy = locale === 'ar' ? COPY.ar : COPY.en;
    this.heading = page.getByRole('heading', { level: 1 });
    this.alert = page.getByRole('main').getByRole('alert');
  }

  async gotoSignup(): Promise<void> {
    await this.page.goto(`/${this.locale}/signup`);
  }

  async gotoLogin(): Promise<void> {
    await this.page.goto(`/${this.locale}/login`);
  }

  async signup(user: { name: string; email: string; password: string }): Promise<void> {
    await this.page.getByLabel(this.copy.name).fill(user.name);
    await this.page.getByLabel(this.copy.workEmail).fill(user.email);
    await this.page.getByLabel(this.copy.password, { exact: true }).fill(user.password);
    await this.page.getByRole('button', { name: this.copy.createAccount }).click();
  }

  async login(credentials: { email: string; password: string }): Promise<void> {
    await this.page.getByLabel(this.copy.email, { exact: true }).fill(credentials.email);
    await this.page.getByLabel(this.copy.password, { exact: true }).fill(credentials.password);
    await this.page.getByRole('button', { name: this.copy.logIn, exact: true }).click();
  }

  async logout(): Promise<void> {
    await this.page.getByRole('button', { name: this.copy.logOut }).click();
  }
}
