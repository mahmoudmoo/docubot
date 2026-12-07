import { useTranslations } from 'next-intl';

const USE_CASES = ['clinics', 'stores', 'telecom', 'training', 'realEstate', 'hr'] as const;

/** "Built for businesses with repeated questions": six example industries. */
export function UseCases() {
  const t = useTranslations('landing.useCases');

  return (
    <section
      aria-labelledby="use-cases-title"
      className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6"
    >
      <h2 id="use-cases-title" className="text-xl font-bold tracking-tight">
        {t('title')}
      </h2>
      <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {USE_CASES.map((useCase) => (
          <li key={useCase} className="bg-background border-border rounded-lg border p-5">
            <h3 className="text-base font-semibold">{t(`items.${useCase}.title`)}</h3>
            <p className="text-muted-foreground mt-1.5 text-sm leading-relaxed">
              {t(`items.${useCase}.body`)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
