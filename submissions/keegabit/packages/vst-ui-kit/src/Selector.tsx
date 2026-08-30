import { useId } from "react";

export interface SelectorOption {
  label: string;
  value: number;
}

export interface SelectorProps {
  label: string;
  parameterId?: string;
  value: number;
  options: readonly SelectorOption[];
  onChange: (value: number) => void;
}

export function Selector({
  label,
  parameterId,
  value,
  options,
  onChange,
}: SelectorProps): React.JSX.Element {
  const id = useId();
  return (
    <label
      className="vst-selector"
      htmlFor={id}
      data-parameter-id={parameterId}
      data-parameter-label={parameterId ? label : undefined}
    >
      <span>{label}</span>
      <select
        id={id}
        aria-label={label}
        value={value}
        onChange={(event) => {
          onChange(Number(event.currentTarget.value));
          event.currentTarget.blur();
        }}
      >
        {options.map((option) => (
          <option key={`${option.value}:${option.label}`} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
