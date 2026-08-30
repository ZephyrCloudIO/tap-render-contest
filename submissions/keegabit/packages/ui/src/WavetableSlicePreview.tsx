export interface WavetableSlicePreviewProps {
  sample: (phase: number, position: number) => number;
  position?: number;
  accent?: string;
  highlight?: string;
  label?: string;
  frameCount?: number;
}

export function WavetableSlicePreview({
  sample,
  position = 0,
  accent = "#7ee787",
  highlight = "#eaff38",
  label = "Wavetable",
  frameCount = 18,
}: WavetableSlicePreviewProps): React.JSX.Element {
  const safeFrameCount = Math.max(4, Math.round(frameCount));
  const selectedFrame = Math.round(Math.max(0, Math.min(1, position)) * (safeFrameCount - 1));
  const frames = Array.from({ length: safeFrameCount }, (_, drawIndex) => {
    const frame = safeFrameCount - 1 - drawIndex;
    const morph = frame / (safeFrameCount - 1);
    const offsetX = morph * 27;
    const baseline = 96 - morph * 54;
    const points = Array.from({ length: 65 }, (_unused, pointIndex) => {
      const phase = pointIndex / 64;
      const x = 14 + phase * 244 + offsetX;
      const y = baseline - sample(phase, morph) * 17;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");
    return { id: `slice-${frame}`, frame, morph, points };
  });

  return (
    <svg
      className="ui-waveform ui-wavetable-slices"
      viewBox="0 0 300 120"
      role="img"
      aria-label={`${label} 3D wavetable slices, frame ${selectedFrame + 1} of ${safeFrameCount}`}
    >
      <path
        className="ui-wavetable-slices__box"
        d="M14 79L258 79L285 25L41 25ZM14 113L258 113M14 79V113M258 79V113M285 25V59"
      />
      {frames.map((frame) => {
        const selected = frame.frame === selectedFrame;
        return (
          <polyline
            key={frame.id}
            className={selected ? "is-selected" : undefined}
            points={frame.points}
            fill="none"
            stroke={selected ? highlight : accent}
            strokeWidth={selected ? 2.2 : 1}
            opacity={selected ? 1 : 0.28 + frame.morph * 0.3}
          />
        );
      })}
      <text className="ui-wavetable-slices__readout" x="287" y="112" textAnchor="end">
        {selectedFrame + 1} / {safeFrameCount}
      </text>
    </svg>
  );
}
