import { fileURLToPath } from 'node:url';

import type { AppLocale } from './auth.page';
import type { Locator, Page } from '@playwright/test';

/** Sample uploads shared with the API tests (apps/api/test/fixtures/documents). */
export const DOCUMENT_FIXTURES = fileURLToPath(
  new URL('../../api/test/fixtures/documents/', import.meta.url),
);

/** File names in messages are wrapped in bidi isolates (U+2068 ... U+2069), as the app does. */
const isolate = (name: string) =>
  `${String.fromCodePoint(0x2068)}${name}${String.fromCodePoint(0x2069)}`;

/** UI copy the specs rely on, per locale (mirrors apps/web/messages `kb`). */
const COPY = {
  en: {
    title: 'Knowledge base',
    upload: 'Upload files',
    table: 'Documents',
    empty: 'No documents yet — upload your FAQs, price lists or policies.',
    dropzone: 'Drop files here or click to upload',
    processing: 'Processing',
    ready: 'Ready',
    processingOrReady: /Processing|Ready/,
    failed: 'Failed',
    embeddingFailed: 'The AI service could not process this file. Try again later.',
    unsupported: (name: string) =>
      `${isolate(name)}: only PDF, DOCX, TXT and MD files are supported.`,
  },
  ar: {
    title: 'قاعدة المعرفة',
    upload: 'رفع ملفات',
    table: 'المستندات',
    empty: 'لا توجد مستندات بعد — ارفع أسئلتك الشائعة أو قوائم الأسعار أو السياسات.',
    dropzone: 'أفلت الملفات هنا أو انقر للرفع',
    processing: 'قيد المعالجة',
    ready: 'جاهز',
    processingOrReady: /قيد المعالجة|جاهز/,
    failed: 'فشل',
    embeddingFailed: 'تعذّر على خدمة الذكاء الاصطناعي معالجة هذا الملف. حاول مرة أخرى لاحقًا.',
    unsupported: (name: string) => `${isolate(name)}: الملفات المدعومة هي PDF وDOCX وTXT وMD فقط.`,
  },
} as const;

/** Page Object for /[locale]/knowledge-base (also the uploader inside onboarding step 2). */
export class KnowledgeBasePage {
  readonly copy: (typeof COPY)[AppLocale];
  readonly heading: Locator;
  readonly uploadButton: Locator;
  readonly table: Locator;
  readonly dropzone: Locator;
  /** The hidden multi-file input the drop zone and the Upload button open. */
  readonly fileInput: Locator;

  constructor(
    readonly page: Page,
    readonly locale: AppLocale,
  ) {
    this.copy = locale === 'ar' ? COPY.ar : COPY.en;
    this.heading = page.getByRole('heading', { level: 1 });
    this.uploadButton = page.getByRole('button', { name: this.copy.upload, exact: true });
    this.table = page.getByRole('region', { name: this.copy.table });
    this.dropzone = page.getByRole('button', { name: this.copy.dropzone });
    this.fileInput = page.locator('input[type="file"]');
  }

  async goto(): Promise<void> {
    await this.page.goto(`/${this.locale}/knowledge-base`);
  }

  row(name: string): Locator {
    return this.table.getByRole('row').filter({ hasText: name });
  }

  /** The "Chunks" cell of a document row (a number once the document is Ready). */
  chunkCell(name: string): Locator {
    return this.row(name).getByRole('cell').nth(3);
  }

  /** Picks fixture files (by name) through the hidden input, as the OS file dialog would. */
  async pickFixtures(...names: string[]): Promise<void> {
    await this.fileInput.setInputFiles(names.map((name) => `${DOCUMENT_FIXTURES}${name}`));
  }
}
