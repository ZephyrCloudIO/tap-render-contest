import { useId, useRef, useState } from "react";

export interface KnobModulationHandle {
  label: string;
  amount: number;
  onChange: (amount: number) => void;
}

export interface KnobProps {
  label: string;
  parameterId?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  curve?: "linear" | "logarithmic";
  unit?: string;
  size?: "small" | "medium";
  modulationRange?: readonly [start: number, end: number];
  modulationLabel?: string;
  modulationHandle?: KnobModulationHandle;
  title?: string;
  formatValue?: (value: number) => string;
  onChange: (value: number) => void;
}

export function Knob({
  label,
  parameterId,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  curve = "linear",
  unit = "",
  size = "medium",
  modulationRange,
  modulationLabel,
  modulationHandle,
  title,
  formatValue,
  onChange,
}: KnobProps): React.JSX.Element {
  const id = useId();
  const drag = useRef<{ pointerId: number; startY: number; startNormalized: number } | null>(null);
  const modulationDrag = useRef<{
    pointerId: number;
    startY: number;
    startAmount: number;
  } | null>(null);
  const [modulationDragging, setModulationDragging] = useState(false);
  const normalize = (candidate: number) =>
    curve === "logarithmic" && min > 0
      ? Math.log(candidate / min) / Math.log(max / min)
      : (candidate - min) / (max - min || 1);
  const fromNormalized = (position: number) =>
    curve === "logarithmic" && min > 0
      ? min * (max / min) ** position
      : min + position * (max - min);
  const normalized = Math.max(0, Math.min(1, normalize(value)));
  const angle = -135 + normalized * 270;
  const modulationStart = Math.max(0, Math.min(1, modulationRange?.[0] ?? 0));
  const modulationEnd = Math.max(0, Math.min(1, modulationRange?.[1] ?? 0));
  const modulationArc = (() => {
    if (!modulationRange || modulationEnd - modulationStart < 0.001) return "";
    const radius = 45;
    const point = (position: number) => {
      const radians = ((-135 + position * 270 - 90) * Math.PI) / 180;
      return {
        x: 50 + radius * Math.cos(radians),
        y: 50 + radius * Math.sin(radians),
      };
    };
    const start = point(modulationStart);
    const end = point(modulationEnd);
    const sweep = (modulationEnd - modulationStart) * 270;
    return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${sweep > 180 ? 1 : 0} 1 ${end.x} ${end.y}`;
  })();
  const displayValue = formatValue
    ? formatValue(value)
    : `${Number.isInteger(step) ? value.toFixed(0) : value.toFixed(step < 0.01 ? 2 : 1)}${unit}`;
  const updateValue = (nextValue: number) => {
    const stepped = min + Math.round((nextValue - min) / step) * step;
    const precision = Math.max(0, (step.toString().split(".")[1] ?? "").length);
    onChange(Number(Math.max(min, Math.min(max, stepped)).toFixed(precision)));
  };
  const updateModulationAmount = (nextAmount: number) => {
    modulationHandle?.onChange(Number(Math.max(-1, Math.min(1, nextAmount)).toFixed(2)));
  };
  const modulationAmountText = (modulationHandle?.amount ?? 0)
    .toFixed(2)
    .replace(/^(-?)0\./, "$1.");

  return (
    <label
      className={`ui-knob ui-knob--${size}`}
      htmlFor={id}
      title={title}
      data-control-info={`${label}: ${displayValue}`}
      data-parameter-id={parameterId}
      data-parameter-label={parameterId ? label : undefined}
    >
      <span className="ui-control-info" aria-hidden="true">
        {label}: {displayValue}
      </span>
      <span className="ui-knob__value">{displayValue}</span>
      <span
        className={`ui-knob__dial${modulationHandle ? " is-modulated" : ""}`}
        style={{ "--knob-angle": `${angle}deg` } as React.CSSProperties}
      >
        {modulationArc || modulationHandle ? (
          <>
            {modulationArc ? (
              <svg className="ui-knob__modulation" viewBox="0 0 100 100" aria-hidden="true">
                <path d={modulationArc} />
              </svg>
            ) : null}
            {modulationHandle ? (
              <span
                className={`ui-knob__modulation-source${modulationDragging ? " is-dragging" : ""}`}
                title={modulationLabel ?? "Modulated"}
                role="slider"
                tabIndex={0}
                aria-label={`${modulationHandle.label} modulation amount`}
                aria-valuemin={-1}
                aria-valuemax={1}
                aria-valuenow={modulationHandle.amount}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                }}
                onKeyDown={(event) => {
                  if (["ArrowUp", "ArrowRight"].includes(event.key)) {
                    event.preventDefault();
                    updateModulationAmount(modulationHandle.amount + 0.01);
                  } else if (["ArrowDown", "ArrowLeft"].includes(event.key)) {
                    event.preventDefault();
                    updateModulationAmount(modulationHandle.amount - 0.01);
                  }
                }}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  event.currentTarget.setPointerCapture(event.pointerId);
                  modulationDrag.current = {
                    pointerId: event.pointerId,
                    startY: event.clientY,
                    startAmount: modulationHandle.amount,
                  };
                  setModulationDragging(true);
                }}
                onPointerMove={(event) => {
                  if (modulationDrag.current?.pointerId !== event.pointerId) return;
                  const delta = (modulationDrag.current.startY - event.clientY) / 80;
                  updateModulationAmount(modulationDrag.current.startAmount + delta);
                }}
                onPointerUp={(event) => {
                  if (modulationDrag.current?.pointerId !== event.pointerId) return;
                  modulationDrag.current = null;
                  setModulationDragging(false);
                  event.currentTarget.releasePointerCapture(event.pointerId);
                }}
                onPointerCancel={() => {
                  modulationDrag.current = null;
                  setModulationDragging(false);
                }}
              />
            ) : null}
            {modulationDragging && modulationHandle ? (
              <span className="ui-knob__modulation-popup" aria-live="polite">
                {modulationHandle.label}: <strong>{modulationAmountText}</strong>
              </span>
            ) : null}
          </>
        ) : null}
        <span className="ui-knob__indicator" />
        <input
          id={id}
          aria-label={label}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          onKeyDown={(event) => {
            let handled = true;
            if (["ArrowUp", "ArrowRight"].includes(event.key)) {
              event.preventDefault();
              updateValue(value + step);
            } else if (["ArrowDown", "ArrowLeft"].includes(event.key)) {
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
          onPointerDown={(event) => {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = {
              pointerId: event.pointerId,
              startY: event.clientY,
              startNormalized: normalized,
            };
          }}
          onPointerMove={(event) => {
            if (drag.current?.pointerId !== event.pointerId) return;
            const nextNormalized = Math.max(
              0,
              Math.min(
                1,
                drag.current.startNormalized +
                  (drag.current.startY - event.clientY) / (event.ctrlKey ? 1200 : 120),
              ),
            );
            updateValue(fromNormalized(nextNormalized));
          }}
          onPointerUp={(event) => {
            if (drag.current?.pointerId !== event.pointerId) return;
            drag.current = null;
            event.currentTarget.releasePointerCapture(event.pointerId);
            event.currentTarget.blur();
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        />
      </span>
      <span className="ui-knob__label">{label}</span>
    </label>
  );
}
