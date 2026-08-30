import { NumericInput } from "@blueprintjs/core";
import { useRef } from "react";

export interface StepNumberProps {
  label: string;
  parameterId?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  variant?: "stepper" | "drag";
  onChange: (value: number) => void;
}

export function StepNumber({
  label,
  parameterId,
  value,
  min,
  max,
  step = 1,
  variant = "stepper",
  onChange,
}: StepNumberProps): React.JSX.Element {
  const previousFocus = useRef<HTMLElement | null>(null);
  const drag = useRef<{ pointerId: number; startY: number; startValue: number } | null>(null);
  const clamp = (nextValue: number) => {
    const stepped = min + Math.round((nextValue - min) / step) * step;
    onChange(Math.max(min, Math.min(max, stepped)));
  };
  const restoreFocus = () =>
    queueMicrotask(() => previousFocus.current?.focus({ preventScroll: true }));
  return (
    <div
      className={`ui-step-number ui-step-number--${variant}`}
      data-control-info={`${label}: ${value}`}
      data-parameter-id={parameterId}
      data-parameter-label={parameterId ? label : undefined}
      onMouseDownCapture={(event) => {
        if (variant === "drag") return;
        previousFocus.current = document.activeElement as HTMLElement | null;
        event.preventDefault();
      }}
      onPointerDown={(event) => {
        if (variant !== "drag" || event.button !== 0) return;
        previousFocus.current = document.activeElement as HTMLElement | null;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointerId: event.pointerId, startY: event.clientY, startValue: value };
      }}
      onPointerMove={(event) => {
        if (variant !== "drag" || drag.current?.pointerId !== event.pointerId) return;
        clamp(drag.current.startValue + (drag.current.startY - event.clientY) / 8);
      }}
      onPointerUp={(event) => {
        if (variant === "drag" && drag.current?.pointerId === event.pointerId) {
          drag.current = null;
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
        restoreFocus();
      }}
      onPointerCancel={() => {
        drag.current = null;
        restoreFocus();
      }}
    >
      <span className="ui-control-info" aria-hidden="true">
        {label}: {value}
      </span>
      {variant === "drag" ? (
        <span
          className="ui-step-number__drag-value"
          role="spinbutton"
          tabIndex={0}
          aria-label={label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          title={`${label}: drag up/down (${min} to ${max})`}
          onKeyDown={(event) => {
            if (event.key === "ArrowUp") {
              event.preventDefault();
              clamp(value + step);
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              clamp(value - step);
            } else if (event.key === "Home") {
              event.preventDefault();
              clamp(min);
            } else if (event.key === "End") {
              event.preventDefault();
              clamp(max);
            }
          }}
        >
          {value}
        </span>
      ) : (
        <NumericInput
          aria-label={label}
          min={min}
          max={max}
          stepSize={step}
          majorStepSize={step}
          minorStepSize={step}
          value={value}
          size="small"
          clampValueOnBlur
          selectAllOnFocus
          onValueChange={(nextValue) => {
            if (Number.isFinite(nextValue)) clamp(nextValue);
          }}
        />
      )}
    </div>
  );
}
