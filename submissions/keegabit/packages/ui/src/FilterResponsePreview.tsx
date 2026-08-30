import { useId } from "react";

export interface FilterResponsePreviewProps {
  cutoff: number;
  resonance: number;
  shape?: "lowpass12" | "lowpass24" | "highpass12" | "highpass24" | "bandpass12" | "notch12";
  label?: string;
  accent?: string;
}

export function FilterResponsePreview({
  cutoff,
  resonance,
  shape = "lowpass24",
  label = "Low-pass 24 dB",
  accent = "#f6bd60",
}: FilterResponsePreviewProps): React.JSX.Element {
  const gradientId = useId().replaceAll(":", "");
  const safeCutoff = Math.max(20, Math.min(20000, cutoff));
  const safeResonance = Math.max(0, Math.min(1, resonance));
  const points = Array.from({ length: 81 }, (_, index) => {
    const normalized = index / 80;
    const frequency = 20 * 1000 ** normalized;
    const ratio = frequency / safeCutoff;
    const octaveDistance = Math.log2(Math.max(0.0001, ratio));
    const lowPass12 = 1 / Math.sqrt(1 + ratio ** 4);
    const lowPass24 = 1 / Math.sqrt(1 + ratio ** 8);
    const highPass12 = 1 / Math.sqrt(1 + (1 / Math.max(0.0001, ratio)) ** 4);
    const highPass24 = 1 / Math.sqrt(1 + (1 / Math.max(0.0001, ratio)) ** 8);
    const bandPass12 = Math.exp(-(octaveDistance ** 2) / 0.72);
    const notch12 = 1 - 0.9 * Math.exp(-(octaveDistance ** 2) / 0.18);
    const base =
      shape === "lowpass12"
        ? lowPass12
        : shape === "highpass12"
          ? highPass12
          : shape === "highpass24"
            ? highPass24
            : shape === "bandpass12"
              ? bandPass12
              : shape === "notch12"
                ? notch12
                : lowPass24;
    const resonancePeak = safeResonance * 0.72 * Math.exp(-(octaveDistance ** 2) / 0.14);
    const magnitude = Math.min(1.18, base + resonancePeak);
    return `${(normalized * 300).toFixed(1)},${(102 - magnitude * 78).toFixed(1)}`;
  }).join(" ");

  return (
    <svg
      className="ui-waveform ui-filter-response"
      viewBox="0 0 300 120"
      role="img"
      aria-label={`${label} response at ${Math.round(safeCutoff)} hertz with ${Math.round(safeResonance * 100)} percent resonance`}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={accent} stopOpacity="0.28" />
          <stop offset="1" stopColor={accent} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path
        className="ui-preview-grid"
        d="M0 20H300M0 60H300M0 100H300M75 0V120M150 0V120M225 0V120"
      />
      <polygon points={`0,102 ${points} 300,102`} fill={`url(#${gradientId})`} />
      <polyline points={points} fill="none" stroke={accent} strokeWidth="2.25" />
    </svg>
  );
}
