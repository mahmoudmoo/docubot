'use client';

import { useTranslations } from 'next-intl';

import { passwordStrength } from '@/lib/password-strength';
import { cn } from '@/lib/utils';

/**
 * Three-segment strength bar with a text label (colour is never the only signal). Announced
 * politely so a screen-reader user hears the level change while typing.
 */
export function PasswordStrengthMeter({ password }: { password: string }) {
  const t = useTranslations('settings.password');
  const strength = passwordStrength(password);
  if (strength === 'empty') return null;

  const level = strength === 'weak' ? 1 : strength === 'fair' ? 2 : 3;
  const color =
    strength === 'weak' ? 'bg-danger' : strength === 'fair' ? 'bg-amber-500' : 'bg-emerald-600';

  return (
    <div className="flex items-center gap-2" aria-live="polite">
      <div className="flex flex-1 gap-1" aria-hidden="true">
        {[1, 2, 3].map((segment) => (
          <span
            key={segment}
            className={cn('h-1.5 flex-1 rounded-full', segment <= level ? color : 'bg-muted')}
          />
        ))}
      </div>
      <span className="text-muted-foreground text-xs">
        {t('strengthLabel')}: {t(`strength.${strength}`)}
      </span>
    </div>
  );
}
