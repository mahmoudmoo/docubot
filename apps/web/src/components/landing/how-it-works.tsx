import { useTranslations } from 'next-intl';

const STEPS = ['upload', 'customize', 'install'] as const;

/** "How it works": three numbered cards. */
export function HowItWorks() {
  const t = useTranslations('landing.how');

  return (
    <section aria-labelledby="how-title" className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <h2 id="how-title" className="text-xl font-bold tracking-tight">
        {t('title')}
      </h2>
      <ol className="mt-5 grid gap-4 md:grid-cols-3">
        {STEPS.map((step, index) => (
          <li key={step} className="bg-background border-border rounded-lg border p-5">
            <span className="text-primary text-xs font-semibold">{index + 1}</span>
            <h3 className="mt-2 text-base font-semibold">{t(`steps.${step}.title`)}</h3>
            <p className="text-muted-foreground mt-1.5 text-sm leading-relaxed">
              {t(`steps.${step}.body`)}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
