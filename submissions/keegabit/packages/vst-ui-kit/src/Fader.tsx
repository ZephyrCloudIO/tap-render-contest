import { useId } from "react";

export interface FaderProps {
  label: string;
  ariaLabel?: string;
  parameterId?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue?: string;
  onChange: (value: number) => void;
}

export function Fader({
  label,
  ariaLabel = label,
  parameterId,
  value,
  min,
  max,
  step,
  displayValue,
  onChange,
}: FaderProps): React.JSX.Element {
  const id = useId();
  const position = ((value - min) / (max - min || 1)) * 100;
  const updateValue = (next: number) => {
    const stepped = min + Math.round((next - min) / step) * step;
    onChange(Math.max(min, Math.min(max, Number(stepped.toFixed(6)))));
  };
  return (
    <label
      className="vst-fader"
      htmlFor={id}
      data-parameter-id={parameterId}
      data-parameter-label={parameterId ? ariaLabel : undefined}
      title={`${ariaLabel}: ${displayValue ?? value}`}
    >
      <span className="vst-fader__label">{label}</span>
      <span className="vst-fader__rail">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={ariaLabel}
          aria-orientation="vertical"
          aria-valuetext={displayValue}
          style={{ "--vst-fader-position": `${position}%` } as React.CSSProperties}
          onChange={(event) => onChange(Number(event.currentTarget.value))}
          onPointerUp={(event) => event.currentTarget.blur()}
          onKeyDown={(event) => {
            let handled = true;
            if (event.key === "ArrowUp" || event.key === "ArrowRight") {
              event.preventDefault();
              updateValue(value + step);
            } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
              event.preventDefault();
              updateValue(value - step);
            } else if (event.key === "Home") {
              event.preventDefault();
              updateValue(min);
            } else if (event.key === "End") {
              event.preventDefault();
              updateValue(max);
            } else handled = false;
            if (handled) event.currentTarget.blur();
          }}
        />
      </span>
      <output>{displayValue ?? value}</output>
    </label>
  );
}
