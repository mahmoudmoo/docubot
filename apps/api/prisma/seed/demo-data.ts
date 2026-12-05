import type {
  ConversationSource,
  ConversationStatus,
  DocumentType,
  Feedback,
  Language,
} from '../../src/generated/prisma/client';

/**
 * The demo dental clinic from the approved prototype (docs/design/*.png).
 * Fictional data only: `.example` domains, placeholder phone numbers, no real people.
 */
export const DEMO_OWNER = {
  email: 'owner@smilecare.example',
  name: 'Smile Care Owner',
} as const;

export const DEMO_WORKSPACE = {
  name: 'Smile Care Dental Clinic',
  website: 'https://smilecare.example',
} as const;

export const DEMO_BOT = {
  name: 'Smile Assistant',
  welcomeMessage:
    'أهلًا بيك في Smile Care! اسألني عن الأسعار أو المواعيد أو التأمين.\nHi! Ask me about prices, opening hours or insurance.',
  color: '#4F46E5',
  suggestedQuestions: ['الكشف بكام؟', 'بتقبلوا تأمين إيه؟', 'What are your opening hours?'],
  allowedDomains: ['localhost'],
} as const;

export interface DemoDocument {
  /** File name shown in the knowledge base. */
  name: string;
  type: DocumentType;
  /** Extracted text, stored in prisma/fixtures/. */
  fixture: string;
  /** Upload date shown in the prototype (Dec 2–4). */
  addedDaysAgo: number;
}

export const DEMO_DOCUMENTS: readonly DemoDocument[] = [
  { name: 'prices-2026.pdf', type: 'PDF', fixture: 'prices-2026.txt', addedDaysAgo: 3 },
  {
    name: 'insurance-partners.pdf',
    type: 'PDF',
    fixture: 'insurance-partners.txt',
    addedDaysAgo: 3,
  },
  {
    name: 'clinic-hours-and-locations.md',
    type: 'MD',
    fixture: 'clinic-hours-and-locations.txt',
    addedDaysAgo: 2,
  },
  { name: 'booking-policy.docx', type: 'DOCX', fixture: 'booking-policy.txt', addedDaysAgo: 2 },
  { name: 'faq.txt', type: 'TXT', fixture: 'faq.txt', addedDaysAgo: 1 },
];

export interface DemoConversation {
  number: number;
  source: ConversationSource;
  language: Language;
  status: ConversationStatus;
  minutesAgo: number;
  question: string;
  answer: string;
  /** Document cited by the answer; omitted for fallback answers. */
  sourceDocument?: string;
  fallback?: boolean;
  feedback?: Feedback;
  leadEmail?: string;
}

/** Conversations #1038–#1042 from the Conversations screen (docs/design/13, 14). */
export const DEMO_CONVERSATIONS: readonly DemoConversation[] = [
  {
    number: 1042,
    source: 'WIDGET',
    language: 'AR',
    status: 'ANSWERED',
    minutesAgo: 2,
    question: 'بتقبلوا تأمين ميدنت؟',
    answer: 'أيوه، بنتعامل مع ميدنت وجلوب مد وأكسا. هات معاك كارت التأمين والبطاقة.',
    sourceDocument: 'insurance-partners.pdf',
  },
  {
    number: 1041,
    source: 'WIDGET',
    language: 'EN',
    status: 'ANSWERED',
    minutesAgo: 18,
    question: 'Do you offer teeth whitening?',
    answer:
      'Yes. In-office whitening is one session of about 60 minutes for 3,500 EGP, and a home whitening kit is 2,200 EGP.',
    sourceDocument: 'prices-2026.pdf',
  },
  {
    number: 1040,
    source: 'WIDGET',
    language: 'AR',
    status: 'UNANSWERED',
    minutesAgo: 60,
    question: 'بتعملوا زراعة شعر؟',
    answer: 'مش لاقي المعلومة دي في ملفات العيادة. سيب إيميلك وفريق العيادة هيرد عليك.',
    fallback: true,
    leadEmail: 'visitor@example.com',
  },
  {
    number: 1039,
    source: 'WIDGET',
    language: 'EN',
    status: 'ANSWERED',
    minutesAgo: 180,
    question: 'How much is a root canal?',
    answer:
      'Root canal treatment costs 1,800 EGP for a front tooth, 2,200 EGP for a premolar and 2,800 EGP for a molar.',
    sourceDocument: 'prices-2026.pdf',
    feedback: 'DOWN',
  },
  {
    number: 1038,
    source: 'WIDGET',
    language: 'AR',
    status: 'ANSWERED',
    minutesAgo: 24 * 60,
    question: 'فين فرع المعادي؟',
    answer: 'فرع المعادي في 12 شارع 9، المعادي، جنب محطة مترو المعادي، الدور التاني.',
    sourceDocument: 'clinic-hours-and-locations.md',
  },
];
