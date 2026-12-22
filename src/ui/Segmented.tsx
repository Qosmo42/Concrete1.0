import { useId } from "react";
import type { ReactNode } from "react";

type SegmentedProps<T extends string> = {
  label: string;
  hideLabel?: boolean;
  options: readonly { value: T; label: string; icon?: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
};

/** Native radio buttons, so arrow keys and screen readers work without any code here. */
export function Segmented<T extends string>(props: SegmentedProps<T>) {
  const { label, hideLabel = false, options, value, onChange } = props;
  const name = useId();
  return (
    <fieldset className="field" role="radiogroup">
      <legend className={hideLabel ? "visually-hidden" : "field-label"}>{label}</legend>
      <div className="segmented">
        {options.map((option) => (
          <label className="segmented-option" key={option.value}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span className="segmented-face">
              {option.icon}
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
