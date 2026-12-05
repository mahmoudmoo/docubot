import { notFound } from 'next/navigation';

import { UiKitDemo } from './ui-kit-demo';

// Read the flag per request: a static render would freeze it at build time.
export const dynamic = 'force-dynamic';

/**
 * Dev-only showcase of the UI kit for visual review (`/ar/_ui`, `/en/_ui`). It is a 404 in
 * production unless `ENABLE_UI_KIT=true` is set at runtime, which only the E2E server does so
 * axe can scan the page against the production build.
 */
export default function UiKitPage() {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_UI_KIT !== 'true') notFound();

  return <UiKitDemo />;
}
