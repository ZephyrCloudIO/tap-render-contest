export interface WaveformPreviewProps {
  shape?: "sine" | "saw" | "triangle" | "noise";
  position?: number;
  accent?: string;
  sample?: (phase: number, position: number) => number;
  label?: string;
}

export function WaveformPreview({
  shape = "saw",
  position = 0,
  accent = "#67e8f9",
  sample,
  label,
}: WaveformPreviewProps): React.JSX.Element {
  const points = Array.from({ length: 65 }, (_, index) => {
    const x = (index / 64) * 300;
    const phase = index / 64;
    const sine = Math.sin(phase * Math.PI * 4);
    const saw = ((phase * 4) % 2) - 1;
    const triangle = 1 - 4 * Math.abs(Math.round(phase * 2 - 0.25) - (phase * 2 - 0.25));
    const noise = Math.sin(index * 12.9898) * 0.74;
    const base =
      shape === "sine" ? sine : shape === "triangle" ? triangle : shape === "noise" ? noise : saw;
    const mixed = sample
      ? sample(phase, position)
      : shape === "saw"
        ? sine * (1 - position) + saw * position
        : base;
    return `${x.toFixed(1)},${(60 - mixed * 42).toFixed(1)}`;
  }).join(" ");

  return (
    <svg
      className="ui-waveform"
      viewBox="0 0 300 120"
      role="img"
      aria-label={`${label ?? shape} waveform preview`}
    >
      <path
        className="ui-preview-grid"
        d="M0 20H300M0 60H300M0 100H300M75 0V120M150 0V120M225 0V120"
      />
      <polyline points={points} fill="none" stroke={accent} strokeWidth="2.25" />
    </svg>
  );
}
