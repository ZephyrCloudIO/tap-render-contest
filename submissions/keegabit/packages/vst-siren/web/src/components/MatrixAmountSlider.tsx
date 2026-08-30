import { BlueprintSlider } from "@tap-daw/ui";
import { useRef } from "react";

interface MatrixAmountSliderProps {
  label: string;
  value: number;
  accent?: string;
  onChange: (value: number) => void;
}

export function MatrixAmountSlider({
  label,
  value,
  accent = "#68d8de",
  onChange,
}: MatrixAmountSliderProps): React.JSX.Element {
  const previousFocus = useRef<HTMLElement | null>(null);
  return (
    <div
      className="siren-matrix-amount"
      style={{ "--matrix-accent": accent } as React.CSSProperties}
      onMouseDownCapture={(event) => {
        previousFocus.current = document.activeElement as HTMLElement | null;
        event.preventDefault();
      }}
      onPointerUpCapture={() =>
        queueMicrotask(() => previousFocus.current?.focus({ preventScroll: true }))
      }
    >
      <BlueprintSlider
        aria-label={label}
        min={-1}
        max={1}
        stepSize={0.001}
        value={value}
        initialValue={0}
        labelRenderer={false}
        onChange={(nextValue) => onChange(Number(nextValue.toFixed(3)))}
      />
      <output>{Math.round(value * 100)}</output>
    </div>
  );
}
