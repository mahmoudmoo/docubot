import { type AppConfigService } from '../config/app-config.service';
import { createPrismaClient, prismaClientOptions } from './prisma-client';
import { PrismaService } from './prisma.service';

const URL = 'postgresql://user:pass@localhost:5432/db';

describe('prismaClientOptions', () => {
  it('configures the pg driver adapter', () => {
    expect(prismaClientOptions(URL).adapter).toBeDefined();
  });
});

describe('createPrismaClient', () => {
  it('returns a Prisma client without connecting', async () => {
    const client = createPrismaClient(URL);

    expect(typeof client.$queryRaw).toBe('function');
    await client.$disconnect();
  });
});

describe('PrismaService', () => {
  const get = jest.fn().mockReturnValue(URL);
  const config = { get } as unknown as AppConfigService;

  it('reads DATABASE_URL from config', () => {
    const service = new PrismaService(config);

    expect(typeof service.$queryRaw).toBe('function');
    expect(get).toHaveBeenCalledWith('DATABASE_URL');
  });

  it('disconnects when the Nest module is destroyed (graceful shutdown)', async () => {
    const service = new PrismaService(config);
    const disconnect = jest.spyOn(service, '$disconnect').mockResolvedValue();

    await service.onModuleDestroy();

    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
