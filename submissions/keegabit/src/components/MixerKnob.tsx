import { type CSSProperties, type PointerEvent, useRef } from "react";

interface MixerKnobProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  color: string;
  ariaLabel: string;
  compact?: boolean;
  onChange: (value: number) => void;
}

const DRAG_PIXELS_PER_FULL_RANGE = 180;

function clampAndSnap(value: number, min: number, max: number, step: number): number {
  const clamped = Math.max(min, Math.min(max, value));
  return Math.round((clamped - min) / step) * step + min;
}

/** A compact mixer dial with a pointer that follows its value. */
export function MixerKnob({
  value,
  min,
  max,
  step = 0.01,
  color,
  ariaLabel,
  compact = false,
  onChange,
}: MixerKnobProps): React.JSX.Element {
  const drag = useRef<{ pointerId: number; startValue: number; startY: number } | null>(null);
  const normalized = max === min ? 0 : Math.max(0, Math.min(1, (value - min) / (max - min)));
  const style = {
    "--mixer-knob-angle": `${-135 + normalized * 270}deg`,
    "--mixer-knob-color": color,
  } as CSSProperties;

  const updateFromDrag = (event: PointerEvent<HTMLSpanElement>) => {
    const activeDrag = drag.current;
    if (!activeDrag || activeDrag.pointerId !== event.pointerId) return;
    const range = max - min;
    const nextValue =
      activeDrag.startValue +
      ((activeDrag.startY - event.clientY) / DRAG_PIXELS_PER_FULL_RANGE) * range;
    onChange(clampAndSnap(nextValue, min, max, step));
  };

  return (
    <span
      className={`mixer-knob ${compact ? "is-compact" : ""}`}
      style={style}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        drag.current = { pointerId: event.pointerId, startValue: value, startY: event.clientY };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={updateFromDrag}
      onPointerUp={(event) => {
        if (drag.current?.pointerId === event.pointerId) drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      <span className="mixer-knob-tip" aria-hidden="true" />
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={ariaLabel}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </span>
  );
}
