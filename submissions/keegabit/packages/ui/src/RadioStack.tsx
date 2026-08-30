import { Radio, RadioGroup } from "@blueprintjs/core";
import { useRef } from "react";

export interface RadioStackOption<T extends string> {
  value: T;
  label: string;
}

export interface RadioStackProps<T extends string> {
  label: string;
  value: T;
  parameterId?: string;
  options: readonly RadioStackOption<T>[];
  onChange: (value: T) => void;
}

export function RadioStack<T extends string>({
  label,
  value,
  parameterId,
  options,
  onChange,
}: RadioStackProps<T>): React.JSX.Element {
  const previousFocus = useRef<HTMLElement | null>(null);
  const preserveFocus = (event: React.PointerEvent) => {
    previousFocus.current = document.activeElement as HTMLElement | null;
    event.preventDefault();
  };
  return (
    <RadioGroup
      className="ui-radio-stack"
      data-parameter-id={parameterId}
      aria-label={label}
      selectedValue={value}
      onPointerDown={preserveFocus}
      onChange={(event) => {
        onChange(event.currentTarget.value as T);
        queueMicrotask(() => previousFocus.current?.focus({ preventScroll: true }));
      }}
    >
      {options.map((option) => (
        <Radio
          key={option.value}
          value={option.value}
          label={option.label}
          data-control-info={`${label}: ${option.label}`}
          onPointerDown={preserveFocus}
        />
      ))}
    </RadioGroup>
  );
}
