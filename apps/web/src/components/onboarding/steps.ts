import type { Workspace } from '@docubot/shared';

import { BotStep } from './bot-step';
import { BusinessStep } from './business-step';
import { ComingSoonStep } from './coming-soon-step';
import { DocumentsStep } from './documents-step';

import type { ComponentType } from 'react';

/**
 * What the wizard hands to every step. A step renders one `<form id={formId}>`: the shell's
 * Continue button submits it, so every step gets the same footer, focus order and Enter-to-submit
 * behaviour without knowing about navigation.
 */
export interface StepProps {
  workspace: Workspace;
  formId: string;
  /**
   * Call from the form's submit handler. Runs `save` (if any) and, only when it succeeds, moves
   * the wizard on; failures are shown by the shell. Resolves either way.
   */
  onContinue: (save?: () => Promise<Workspace>) => Promise<void>;
  /** Enables or disables the shell's Continue button (enabled by default on every step). */
  setCanContinue: (canContinue: boolean) => void;
}

export type StepId = 'business' | 'documents' | 'bot' | 'install';

export interface StepDefinition {
  id: StepId;
  Component: ComponentType<StepProps>;
}

/**
 * The wizard's steps in order (index + 1 = `Workspace.onboardingStep`). Plug a real step in by
 * replacing its `ComingSoonStep` entry: DOC-19 (install).
 */
export const STEPS: readonly StepDefinition[] = [
  { id: 'business', Component: BusinessStep },
  { id: 'documents', Component: DocumentsStep },
  { id: 'bot', Component: BotStep },
  { id: 'install', Component: ComingSoonStep },
];
