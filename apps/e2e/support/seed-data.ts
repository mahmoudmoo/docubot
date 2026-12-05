import { E2E_OWNER_PASSWORD } from './env';

/**
 * What `globalSetup` seeds (the Smile Care demo from apps/api/prisma/seed/demo-data.ts).
 * Mirrored here instead of imported so the E2E package doesn't compile API sources; a drift
 * makes the specs that use it fail loudly.
 */
export const SEEDED_WORKSPACE = {
  owner: {
    email: 'owner@smilecare.example',
    name: 'Smile Care Owner',
    password: E2E_OWNER_PASSWORD,
  },
  workspace: { name: 'Smile Care Dental Clinic', website: 'https://smilecare.example' },
  bot: { name: 'Smile Assistant', color: '#4F46E5' },
  documents: [
    'prices-2026.pdf',
    'insurance-partners.pdf',
    'clinic-hours-and-locations.md',
    'booking-policy.docx',
    'faq.txt',
  ],
} as const;

export type SeededWorkspace = typeof SEEDED_WORKSPACE;
