import { cn } from '@/lib/utils';

export interface StepPillsProps {
  /** Pill labels in order. */
  labels: readonly string[];
  /** 1-based current step. */
  current: number;
  /** Accessible name of the list, e.g. "Setup progress". */
  label: string;
}

/**
 * Progress pills: every step up to the current one is filled. They are not buttons — the server
 * decides how far a user may move (one step forward at a time), so navigation is Back/Continue.
 */
export function StepPills({ labels, current, label }: StepPillsProps) {
  return (
    <ol aria-label={label} className="grid grid-cols-4 gap-2 sm:gap-3">
      {labels.map((text, index) => {
        const step = index + 1;
        const reached = step <= current;
        return (
          <li
            key={text}
            aria-current={step === current ? 'step' : undefined}
            data-reached={reached}
            className={cn(
              'truncate rounded-md px-2 py-2 text-center text-xs font-semibold sm:px-3',
              reached ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
            )}
          >
            {step} · {text}
          </li>
        );
      })}
    </ol>
  );
}
