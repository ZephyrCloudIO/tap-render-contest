export interface UnisonPreviewProps {
  voices: number;
  detune: number;
  centerAccent?: string;
  sideAccent?: string;
}

export function UnisonPreview({
  voices,
  detune,
  centerAccent = "#f6ed4a",
  sideAccent = "#7df252",
}: UnisonPreviewProps): React.JSX.Element {
  const voiceCount = Math.max(1, Math.min(16, Math.round(voices)));
  const normalizedDetune = Math.max(0, Math.min(1, detune));
  const extent = 8 + normalizedDetune * 126;
  const centerIndices =
    voiceCount % 2 === 0
      ? new Set([voiceCount / 2 - 1, voiceCount / 2])
      : new Set([Math.floor(voiceCount / 2)]);
  const positions = Array.from({ length: voiceCount }, (_, index) => {
    if (voiceCount === 1) return 150;
    return 150 + ((index / (voiceCount - 1)) * 2 - 1) * extent;
  });

  return (
    <svg
      className="ui-waveform ui-unison-preview"
      viewBox="0 0 300 120"
      role="img"
      aria-label={`${voiceCount} unison ${voiceCount === 1 ? "voice" : "voices"}, ${Math.round(normalizedDetune * 100)} percent detune`}
    >
      <path
        className="ui-preview-grid"
        d="M0 20H300M0 60H300M0 100H300M75 0V120M150 0V120M225 0V120"
      />
      {positions.map((x, index) => {
        const isCenter = centerIndices.has(index);
        return (
          <line
            key={x}
            x1={x}
            x2={x}
            y1={isCenter ? 14 : 28}
            y2="106"
            stroke={isCenter ? centerAccent : sideAccent}
            strokeWidth={isCenter ? 2.4 : 1.8}
          />
        );
      })}
      <text x="10" y="113" className="ui-unison-preview__caption">
        {voiceCount}V
      </text>
      <text x="290" y="113" textAnchor="end" className="ui-unison-preview__caption">
        DETUNE {Math.round(normalizedDetune * 100)}%
      </text>
    </svg>
  );
}
