import { DocumentsController } from './documents.controller';
import { type CreateTextDocumentDto } from './dto/create-text-document.dto';
import { ListDocumentsQueryDto } from './dto/list-documents-query.dto';

import type { AuthPrincipal } from '../auth/token.service';
import type { DocumentsService } from './documents.service';

const principal: AuthPrincipal = { userId: 'u1', workspaceId: 'ws-1' };

function setup() {
  const service = {
    upload: jest.fn().mockResolvedValue([{ id: 'd1' }]),
    list: jest.fn().mockResolvedValue([]),
    createText: jest.fn().mockResolvedValue({ id: 't1' }),
    remove: jest.fn().mockResolvedValue(undefined),
    reindex: jest.fn().mockResolvedValue({ id: 'd1' }),
    reindexAll: jest.fn().mockResolvedValue([{ id: 'd1' }]),
  };
  return {
    service,
    controller: new DocumentsController(service as unknown as DocumentsService),
  };
}

describe('DocumentsController', () => {
  it('uploads into the principal workspace', async () => {
    const { controller, service } = setup();
    const files = [{ originalname: 'faq.txt' }] as Express.Multer.File[];
    await expect(controller.upload(principal, files)).resolves.toEqual([{ id: 'd1' }]);
    expect(service.upload).toHaveBeenCalledWith('ws-1', files);
  });

  it('passes an empty list when the request had no files', async () => {
    const { controller, service } = setup();
    await controller.upload(principal, undefined);
    expect(service.upload).toHaveBeenCalledWith('ws-1', []);
  });

  it('lists the principal workspace documents with the validated query', async () => {
    const { controller, service } = setup();
    await controller.list(
      principal,
      Object.assign(new ListDocumentsQueryDto(), { status: 'PROCESSING' as const }),
    );
    expect(service.list).toHaveBeenCalledWith('ws-1', { status: 'PROCESSING' });
  });

  it('adds text into the principal workspace', async () => {
    const { controller, service } = setup();
    const body = { question: 'Open on Friday?', answer: 'Yes, from 2 PM.' };
    await expect(
      controller.createText(principal, body as unknown as CreateTextDocumentDto),
    ).resolves.toEqual({ id: 't1' });
    expect(service.createText).toHaveBeenCalledWith('ws-1', body);
  });

  it('deletes and re-indexes inside the principal workspace', async () => {
    const { controller, service } = setup();
    await controller.remove(principal, 'd1');
    expect(service.remove).toHaveBeenCalledWith('ws-1', 'd1');
    await expect(controller.reindex(principal, 'd1')).resolves.toEqual({ id: 'd1' });
    expect(service.reindex).toHaveBeenCalledWith('ws-1', 'd1');
  });

  it('re-indexes every ready document of the principal workspace', async () => {
    const { controller, service } = setup();
    await expect(controller.reindexAll(principal)).resolves.toEqual([{ id: 'd1' }]);
    expect(service.reindexAll).toHaveBeenCalledWith('ws-1');
  });
});
