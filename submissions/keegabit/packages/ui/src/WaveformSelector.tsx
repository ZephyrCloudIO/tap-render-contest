import { Button, ButtonGroup } from "@blueprintjs/core";

export type WaveformSelectorShape = "sine" | "rounded" | "triangle" | "saw" | "square" | "pulse";

export interface WaveformSelectorOption {
  value: WaveformSelectorShape;
  label: string;
}

export interface WaveformSelectorProps {
  label: string;
  parameterId?: string;
  options: readonly WaveformSelectorOption[];
  value: WaveformSelectorShape;
  onChange: (value: WaveformSelectorShape) => void;
  accent?: string;
  className?: string;
}

function sampleWaveform(shape: WaveformSelectorShape, phase: number): number {
  const sine = Math.sin(phase * Math.PI * 2);
  switch (shape) {
    case "sine":
      return sine;
    case "rounded":
      return Math.tanh((2 / Math.PI) * Math.asin(sine) * 1.8) / Math.tanh(1.8);
    case "triangle":
      return (2 / Math.PI) * Math.asin(sine);
    case "saw":
      return 1 - phase * 2;
    case "square":
      return phase < 0.5 ? 1 : -1;
    case "pulse":
      return phase < 0.28 ? 1 : -1;
  }
}

function waveformPoints(shape: WaveformSelectorShape): string {
  return Array.from({ length: 33 }, (_, index) => {
    const phase = index / 32;
    return `${(phase * 30 + 1).toFixed(2)},${(9 - sampleWaveform(shape, phase) * 6.5).toFixed(2)}`;
  }).join(" ");
}

export function WaveformSelector({
  label,
  parameterId,
  options,
  value,
  onChange,
  accent = "#a7f3d0",
  className = "",
}: WaveformSelectorProps): React.JSX.Element {
  return (
    <ButtonGroup
      className={`ui-waveform-selector ${className}`.trim()}
      data-parameter-id={parameterId}
      aria-label={label}
      role="radiogroup"
      fill
      style={{ "--ui-waveform-accent": accent } as React.CSSProperties}
    >
      {options.map((option) => (
        <Button
          key={option.value}
          aria-label={option.label}
          aria-checked={option.value === value}
          role="radio"
          title={option.label}
          active={option.value === value}
          variant="minimal"
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => onChange(option.value)}
        >
          <svg viewBox="0 0 32 18" aria-hidden="true">
            <polyline points={waveformPoints(option.value)} />
          </svg>
        </Button>
      ))}
    </ButtonGroup>
  );
}
