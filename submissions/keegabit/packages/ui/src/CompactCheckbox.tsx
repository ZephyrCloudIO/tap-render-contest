import { Checkbox } from "@blueprintjs/core";
import { useRef } from "react";

export interface CompactCheckboxProps {
  label: string;
  checked: boolean;
  parameterId?: string;
  onChange: (checked: boolean) => void;
}

export function CompactCheckbox({
  label,
  checked,
  parameterId,
  onChange,
}: CompactCheckboxProps): React.JSX.Element {
  const previousFocus = useRef<HTMLElement | null>(null);
  const preserveFocus = (event: React.PointerEvent) => {
    previousFocus.current = document.activeElement as HTMLElement | null;
    event.preventDefault();
  };

  return (
    <div
      className="ui-compact-checkbox"
      data-parameter-id={parameterId}
      data-control-info={`${label}: ${checked ? "On" : "Off"}`}
      onPointerDown={preserveFocus}
    >
      <span className="ui-control-info" aria-hidden="true">
        {label}: {checked ? "On" : "Off"}
      </span>
      <Checkbox
        aria-label={label}
        checked={checked}
        onPointerDown={preserveFocus}
        onChange={(event) => {
          onChange(event.currentTarget.checked);
          queueMicrotask(() => previousFocus.current?.focus({ preventScroll: true }));
        }}
      >
        {label}
      </Checkbox>
    </div>
  );
}
