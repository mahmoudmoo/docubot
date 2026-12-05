import { type PrismaClient, type Workspace } from '../../src/generated/prisma/client';
import { nextSequence } from './sequence';
import { createUser } from './user.factory';

export interface WorkspaceOverrides {
  ownerId?: string;
  name?: string;
  onboardingStep?: number;
}

/** Creates a workspace; creates its owner too unless `ownerId` is given. */
export async function createWorkspace(
  prisma: PrismaClient,
  overrides: WorkspaceOverrides = {},
): Promise<Workspace> {
  const ownerId = overrides.ownerId ?? (await createUser(prisma)).id;
  return prisma.workspace.create({
    data: {
      name: overrides.name ?? `Workspace ${nextSequence()}`,
      onboardingStep: overrides.onboardingStep ?? 1,
      ownerId,
    },
  });
}
