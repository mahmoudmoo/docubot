import type { ReactNode } from 'react';

/** Server-side failure shown above a form; `role="alert"` makes screen readers announce it. */
export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="border-danger/40 bg-danger/5 text-danger rounded-md border px-3 py-2 text-sm"
    >
      {children}
    </p>
  );
}
