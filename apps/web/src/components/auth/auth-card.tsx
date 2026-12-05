import { LanguageSwitcher } from '@/components/language-switcher';
import { Card } from '@/components/ui/card';

import type { ReactNode } from 'react';

interface AuthCardProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}

/** Centered card shared by the sign-up and log-in pages (prototype screen 03). */
export function AuthCard({ title, subtitle, children, footer }: AuthCardProps) {
  return (
    <main className="bg-muted/60 flex min-h-dvh flex-col items-center px-4 py-12 sm:py-16">
      <div className="absolute end-4 top-4">
        <LanguageSwitcher />
      </div>
      <Card className="w-full max-w-sm p-6">
        <h1 className="text-foreground text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-muted-foreground mt-1 text-sm">{subtitle}</p>
        <div className="mt-6">{children}</div>
        <p className="text-muted-foreground mt-5 text-center text-sm">{footer}</p>
      </Card>
    </main>
  );
}
