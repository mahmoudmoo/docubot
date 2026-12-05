import { DocumentsController } from './documents.controller';
import { ListDocumentsQueryDto } from './dto/list-documents-query.dto';

import type { AuthPrincipal } from '../auth/token.service';
import type { DocumentsService } from './documents.service';

const principal: AuthPrincipal = { userId: 'u1', workspaceId: 'ws-1' };

function setup() {
  const service = {
    upload: jest.fn().mockResolvedValue([{ id: 'd1' }]),
    list: jest.fn().mockResolvedValue([]),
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
});
