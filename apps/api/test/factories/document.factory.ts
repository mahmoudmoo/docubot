import {
  type Document,
  type DocumentStatus,
  type DocumentType,
  type PrismaClient,
} from '../../src/generated/prisma/client';
import { nextSequence } from './sequence';

export interface DocumentOverrides {
  name?: string;
  type?: DocumentType;
  status?: DocumentStatus;
  content?: string;
}

export function createDocument(
  prisma: PrismaClient,
  workspaceId: string,
  overrides: DocumentOverrides = {},
): Promise<Document> {
  const content = overrides.content ?? 'Opening hours: Saturday to Thursday, 10 AM to 10 PM.';
  return prisma.document.create({
    data: {
      workspaceId,
      name: overrides.name ?? `document-${nextSequence()}.txt`,
      type: overrides.type ?? 'TXT',
      status: overrides.status ?? 'READY',
      content,
      sizeBytes: Buffer.byteLength(content, 'utf8'),
    },
  });
}
