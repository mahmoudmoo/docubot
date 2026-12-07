import { useLocale, useTranslations } from 'next-intl';

const NAV = ['services', 'prices', 'branches', 'contact'] as const;
const SERVICES = ['checkups', 'cleaning', 'fillings'] as const;
const INFO = ['prices', 'branches', 'contact'] as const;

interface DemoSiteProps {
  /** Public key of the demo bot (`NEXT_PUBLIC_DEMO_BOT_KEY`, validated by the page). */
  botKey: string;
}

/**
 * The public live demo (DOC-24): a fictional dental clinic's website that embeds the real
 * DocuBot widget exactly like a customer would — the production `/widget.js` and the install
 * snippet's attributes — so visitors chat with the real public API, domain check and limits.
 *
 * Links that leave this page are plain `<a>` (full page loads): the widget mounts into
 * `document.body`, so a client-side navigation would carry the chat bubble onto other pages.
 */
export function DemoSite({ botKey }: Readonly<DemoSiteProps>) {
  const t = useTranslations('demo');
  const locale = useLocale();
  const otherLocale = locale === 'ar' ? 'en' : 'ar';

  return (
    <div className="min-h-dvh bg-white text-slate-900">
      <aside
        aria-label={t('banner.label')}
        className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-slate-900 px-4 py-2 text-center text-xs text-slate-100"
      >
        <p>{t('banner.text')}</p>
        <a href={`/${locale}`} className="font-medium underline underline-offset-2">
          {t('banner.about')}
        </a>
        <a
          href={`/${otherLocale}/demo`}
          lang={otherLocale}
          className="font-medium underline underline-offset-2"
        >
          {t('banner.switchLanguage')}
        </a>
      </aside>

      <header className="border-b border-slate-100">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-3">
          <p className="text-lg">
            <span className="font-semibold text-[#0F766E]">{t('brand.name')}</span>{' '}
            <span>{t('brand.suffix')}</span>
          </p>
          <nav aria-label={t('nav.label')}>
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-700">
              {NAV.map((key) => (
                <li key={key}>
                  <a href={`#${key}`} className="hover:text-[#0F766E] hover:underline">
                    {t(`nav.${key}`)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>

      <main>
        <section className="bg-[#F0FDFA]">
          <div className="mx-auto max-w-5xl px-6 py-12">
            <p className="text-xs font-semibold text-[#0F766E]">{t('hero.tag')}</p>
            <h1 className="mt-2 max-w-xl text-3xl font-bold tracking-tight sm:text-4xl">
              {t('hero.title')}
            </h1>
            <p className="mt-4 max-w-md text-base text-slate-700">{t('hero.subtitle')}</p>
          </div>
        </section>

        <section id="services" aria-labelledby="services-title" className="scroll-mt-4">
          <div className="mx-auto max-w-5xl px-6 py-8">
            <h2 id="services-title" className="sr-only">
              {t('nav.services')}
            </h2>
            <ul className="grid gap-3 sm:grid-cols-3">
              {SERVICES.map((key) => (
                <li key={key} className="rounded-lg border border-slate-200 px-4 py-3">
                  <h3 className="font-semibold">{t(`services.${key}.title`)}</h3>
                  <p className="text-sm text-slate-600">{t(`services.${key}.body`)}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <div className="mx-auto grid max-w-5xl gap-6 px-6 pb-24 sm:grid-cols-3">
          {INFO.map((key) => (
            <section key={key} id={key} aria-labelledby={`${key}-title`} className="scroll-mt-4">
              <h2 id={`${key}-title`} className="text-sm font-semibold">
                {t(`nav.${key}`)}
              </h2>
              <p className="mt-1 text-sm text-slate-600">{t(`info.${key}`)}</p>
            </section>
          ))}
        </div>
      </main>

      {/* The customer install snippet, verbatim (docs/widget.md). */}
      <script src="/widget.js" data-bot={botKey} async />
    </div>
  );
}
