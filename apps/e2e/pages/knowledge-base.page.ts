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
    addText: 'Add text / FAQ',
    question: 'Question',
    answer: 'Answer',
    save: 'Save to knowledge base',
    reindex: 'Re-index',
    reindexAll: 'Re-index all',
    reindexAllStarted: 'Re-indexing started. Each source shows Ready again when it is done.',
    delete: 'Delete',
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
    addText: 'إضافة نص / أسئلة شائعة',
    question: 'السؤال',
    answer: 'الإجابة',
    save: 'حفظ في قاعدة المعرفة',
    reindex: 'إعادة الفهرسة',
    reindexAll: 'إعادة فهرسة الكل',
    reindexAllStarted: 'بدأت إعادة الفهرسة. سيظهر كل مصدر «جاهز» مرة أخرى عند انتهائه.',
    delete: 'حذف',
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

  /** Header action that re-indexes every Ready source (asks for confirmation first). */
  get reindexAllButton(): Locator {
    return this.page.getByRole('button', { name: this.copy.reindexAll, exact: true });
  }

  get addTextButton(): Locator {
    return this.page.getByRole('button', { name: this.copy.addText, exact: true });
  }

  /** Opens the inline card, fills it in and saves. */
  async addFaq(question: string, answer: string): Promise<void> {
    await this.addTextButton.click();
    await this.page.getByLabel(this.copy.question).fill(question);
    await this.page.getByLabel(this.copy.answer).fill(answer);
    await this.page.getByRole('button', { name: this.copy.save }).click();
  }

  /** The row action button (accessible name is "<action> <file name>"). */
  action(name: string, action: 'reindex' | 'delete'): Locator {
    const label = action === 'reindex' ? this.copy.reindex : this.copy.delete;
    return this.row(name).getByRole('button').filter({ hasText: label });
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
