'use client';

import { useLocale } from 'next-intl';

import { getDirection, type Locale } from '@/i18n/routing';
import { cn } from '@/lib/utils';

import type { LucideIcon } from 'lucide-react';

export interface DirectionalIconProps {
  /** An icon that points "forward" (arrows, chevrons); mirrored under `dir="rtl"`. */
  icon: LucideIcon;
  className?: string;
}

/** Decorative icon that flips horizontally in right-to-left locales. */
export function DirectionalIcon({ icon: Icon, className }: DirectionalIconProps) {
  const rtl = getDirection(useLocale() as Locale) === 'rtl';
  return (
    <Icon
      aria-hidden="true"
      data-rtl={rtl}
      className={cn('size-4 shrink-0', rtl && '-scale-x-100', className)}
    />
  );
}
