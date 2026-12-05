import { Check } from 'lucide-react';
import { useId } from 'react';

export interface ColorOption {
  /** CSS colour, e.g. `#4F46E5`. */
  value: string;
  /** Localized colour name, announced by screen readers. */
  label: string;
}

export interface ColorSwatchPickerProps {
  options: readonly ColorOption[];
  value: string;
  onChange: (value: string) => void;
  /** Accessible name of the group. */
  label: string;
}

/** Radio group rendered as swatches; native radios give arrow-key navigation for free. */
export function ColorSwatchPicker({ options, value, onChange, label }: ColorSwatchPickerProps) {
  const name = useId();

  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <label
            key={option.value}
            className="focus-within:ring-ring relative flex size-9 cursor-pointer items-center justify-center rounded-full focus-within:ring-2 focus-within:ring-offset-2"
            style={{ backgroundColor: option.value }}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={selected}
              onChange={() => {
                onChange(option.value);
              }}
              aria-label={option.label}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            {selected ? <Check className="size-4 text-white" aria-hidden="true" /> : null}
          </label>
        );
      })}
    </div>
  );
}
