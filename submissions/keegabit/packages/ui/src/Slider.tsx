import { Slider as BlueprintSlider } from "@blueprintjs/core";
import { useRef } from "react";

export interface SliderProps {
  label: string;
  parameterId?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}

export function Slider({
  label,
  parameterId,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  onChange,
}: SliderProps): React.JSX.Element {
  const previousFocus = useRef<HTMLElement | null>(null);
  const displayValue = value.toFixed(step < 0.01 ? 2 : 1);
  return (
    <div
      className="ui-slider"
      data-control-info={`${label}: ${displayValue}`}
      data-parameter-id={parameterId}
      data-parameter-label={parameterId ? label : undefined}
      onMouseDownCapture={(event) => {
        previousFocus.current = document.activeElement as HTMLElement | null;
        event.preventDefault();
      }}
      onPointerUpCapture={() =>
        queueMicrotask(() => previousFocus.current?.focus({ preventScroll: true }))
      }
    >
      <span className="ui-control-info" aria-hidden="true">
        {label}: {displayValue}
      </span>
      <span>{label}</span>
      <BlueprintSlider
        aria-label={label}
        min={min}
        max={max}
        stepSize={step}
        value={value}
        labelRenderer={false}
        onChange={onChange}
      />
      <output>{displayValue}</output>
    </div>
  );
}
