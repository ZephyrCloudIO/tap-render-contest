import { Switch } from "@blueprintjs/core";
import { useRef } from "react";

export interface ToggleSwitchProps {
  label: string;
  checked: boolean;
  parameterId?: string;
  compact?: boolean;
  variant?: "track" | "indicator";
  onChange: (checked: boolean) => void;
}

export function ToggleSwitch({
  label,
  checked,
  parameterId,
  compact = false,
  variant = "track",
  onChange,
}: ToggleSwitchProps): React.JSX.Element {
  const previousFocus = useRef<HTMLElement | null>(null);
  const preserveFocus = (event: React.PointerEvent) => {
    previousFocus.current = document.activeElement as HTMLElement | null;
    event.preventDefault();
  };
  return (
    <div
      className={`ui-toggle ${compact ? "ui-toggle--compact" : ""} ${variant === "indicator" ? "ui-toggle--indicator" : ""}`}
      data-parameter-id={parameterId}
      data-control-info={`${label}: ${checked ? "On" : "Off"}`}
      onPointerDown={preserveFocus}
    >
      <span className="ui-control-info" aria-hidden="true">
        {label}: {checked ? "On" : "Off"}
      </span>
      <Switch
        aria-label={label}
        checked={checked}
        onPointerDown={preserveFocus}
        onChange={(event) => {
          onChange(event.currentTarget.checked);
          queueMicrotask(() => previousFocus.current?.focus({ preventScroll: true }));
        }}
      >
        {label}
      </Switch>
    </div>
  );
}
