import type { AppLocale } from './auth.page';
import type { Locator, Page } from '@playwright/test';

/** Sidebar sections: route, and the label/heading per locale (mirrors apps/web/messages). */
export const SECTIONS = [
  { path: '/dashboard', en: 'Dashboard', ar: 'لوحة التحكم' },
  { path: '/knowledge-base', en: 'Knowledge base', ar: 'قاعدة المعرفة' },
  { path: '/playground', en: 'Playground', ar: 'ساحة التجربة' },
  { path: '/conversations', en: 'Conversations', ar: 'المحادثات' },
  { path: '/widget', en: 'Widget & install', ar: 'الأداة والتركيب' },
  { path: '/settings', en: 'Settings', ar: 'الإعدادات' },
] as const;

const COPY = {
  en: {
    navLabel: 'Main navigation',
    logOut: 'Log out',
    openMenu: 'Open menu',
    banner: 'Finish setting up your bot',
    demo: 'View demo site',
  },
  ar: {
    navLabel: 'التنقل الرئيسي',
    logOut: 'تسجيل الخروج',
    openMenu: 'فتح القائمة',
    banner: 'أكمل إعداد البوت الخاص بك',
    demo: 'عرض الموقع التجريبي',
  },
} as const;

/** Page Object for the authenticated dashboard frame. */
export class ShellPage {
  readonly copy: (typeof COPY)[AppLocale];
  readonly nav: Locator;
  readonly heading: Locator;

  constructor(
    readonly page: Page,
    readonly locale: AppLocale,
  ) {
    this.copy = locale === 'ar' ? COPY.ar : COPY.en;
    this.nav = page.getByRole('navigation', { name: this.copy.navLabel });
    this.heading = page.getByRole('main').getByRole('heading', { level: 1 });
  }

  label(section: (typeof SECTIONS)[number]): string {
    return this.locale === 'ar' ? section.ar : section.en;
  }

  async goto(path = '/dashboard'): Promise<void> {
    await this.page.goto(`/${this.locale}${path}`);
  }
}
