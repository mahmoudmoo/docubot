import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import {
  type Bot,
  ErrorCode,
  hasSufficientContrast,
  type RotateKeyResponse,
  type UpdateBotInput,
} from '@docubot/shared';

import { AppConfigService } from '../config/app-config.service';
import { generatePublicKey } from '../database/seed/public-key';
import { type BotChanges, BotsRepository } from './bots.repository';

/**
 * The workspace's bot: branding, greeting, allowed domains and answer threshold. Every method
 * takes the workspace id from the authenticated principal, never from the request (Standards §10).
 */
@Injectable()
export class BotsService {
  constructor(
    private readonly bots: BotsRepository,
    private readonly config: AppConfigService,
  ) {}

  async get(workspaceId: string): Promise<Bot> {
    const bot = await this.bots.findByWorkspace(workspaceId);
    if (!bot) throw new NotFoundException('Bot not found');
    return bot;
  }

  /**
   * Applies the editable fields after the two rules the shared schema cannot express:
   * - white text on the colour must reach 4.5:1, or the header is unreadable (`LOW_CONTRAST`);
   * - `localhost` is only a valid allowed domain outside production, because in production it
   *   would let any page served from a visitor's own machine drive the widget.
   * The explicit field copy is a second wall against mass-assignment.
   */
  async update(workspaceId: string, input: UpdateBotInput): Promise<Bot> {
    if (input.color !== undefined && !hasSufficientContrast(input.color)) {
      throw new BadRequestException({
        code: ErrorCode.LOW_CONTRAST,
        message: 'Colour needs a contrast ratio of at least 4.5:1 against white text',
      });
    }
    if (
      input.allowedDomains?.includes('localhost') &&
      this.config.get('NODE_ENV') === 'production'
    ) {
      throw new BadRequestException({
        code: ErrorCode.BAD_REQUEST,
        message: 'localhost is not allowed in production',
      });
    }

    const changes: BotChanges = {};
    if (input.name !== undefined) changes.name = input.name;
    if (input.welcomeMessage !== undefined) changes.welcomeMessage = input.welcomeMessage;
    if (input.color !== undefined) changes.color = input.color;
    if (input.suggestedQuestions !== undefined) {
      changes.suggestedQuestions = input.suggestedQuestions;
    }
    if (input.allowedDomains !== undefined) changes.allowedDomains = input.allowedDomains;
    if (input.similarityThreshold !== undefined) {
      changes.similarityThreshold = input.similarityThreshold;
    }

    const updated = await this.bots.update(workspaceId, changes);
    if (!updated) throw new NotFoundException('Bot not found');
    return updated;
  }

  /** Issues a fresh public key. Embeds still using the old key stop resolving at once. */
  async rotateKey(workspaceId: string): Promise<RotateKeyResponse> {
    const rotated = await this.bots.rotateKey(workspaceId, generatePublicKey());
    if (!rotated) throw new NotFoundException('Bot not found');
    return { publicKey: rotated.publicKey };
  }
}
