import { useId } from "react";

export interface EnvelopeValueReadout {
  label: string;
  value: string;
}

export interface EnvelopePreviewProps {
  attack: number;
  hold: number;
  decay: number;
  sustain: number;
  release: number;
  name?: string;
  lastChanged?: EnvelopeValueReadout | null;
  accent?: string;
}

const width = 600;
const height = 230;
const plotLeft = 10;
const plotRight = 590;
const plotTop = 12;
const baseline = 214;
const visibleSeconds = 3.2;
const sustainPreviewSeconds = 0.48;

function timeToX(seconds: number): number {
  return plotLeft + (Math.max(0, seconds) / visibleSeconds) * (plotRight - plotLeft);
}

function pointOnLine(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  amount: number,
): { x: number; y: number } {
  return {
    x: startX + (endX - startX) * amount,
    y: startY + (endY - startY) * amount,
  };
}

export function EnvelopePreview({
  attack,
  hold,
  decay,
  sustain,
  release,
  name = "Envelope",
  lastChanged = null,
  accent = "#38a5ff",
}: EnvelopePreviewProps): React.JSX.Element {
  const gradientId = useId().replaceAll(":", "");
  const attackEndX = timeToX(attack);
  const holdEndX = timeToX(attack + hold);
  const decayEndX = timeToX(attack + hold + decay);
  const sustainEndX = timeToX(attack + hold + decay + sustainPreviewSeconds);
  const releaseEndX = timeToX(attack + hold + decay + sustainPreviewSeconds + release);
  const sustainY = plotTop + (1 - Math.max(0, Math.min(1, sustain))) * (baseline - plotTop);
  const decayControlX = holdEndX + (decayEndX - holdEndX) * 0.42;
  const releaseControlX = sustainEndX + (releaseEndX - sustainEndX) * 0.34;
  const outline = [
    `M ${plotLeft} ${baseline}`,
    `L ${attackEndX} ${plotTop}`,
    `L ${holdEndX} ${plotTop}`,
    `C ${decayControlX} ${plotTop}, ${decayControlX} ${sustainY}, ${decayEndX} ${sustainY}`,
    `L ${sustainEndX} ${sustainY}`,
    `C ${releaseControlX} ${sustainY}, ${releaseControlX} ${baseline}, ${releaseEndX} ${baseline}`,
  ].join(" ");
  const attackHandle = pointOnLine(plotLeft, baseline, attackEndX, plotTop, 0.45);
  const decayHandle = {
    x: holdEndX + (decayEndX - holdEndX) * 0.52,
    y: plotTop + (sustainY - plotTop) * 0.72,
  };
  const releaseHandle = {
    x: sustainEndX + (releaseEndX - sustainEndX) * 0.42,
    y: sustainY + (baseline - sustainY) * 0.62,
  };
  const readout = lastChanged ? `${name} ${lastChanged.label}: ${lastChanged.value}` : null;

  return (
    <svg
      className="ui-envelope"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`${name} ADSR envelope preview`}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={accent} stopOpacity="0.28" />
          <stop offset="1" stopColor={accent} stopOpacity="0.04" />
        </linearGradient>
      </defs>
      <g className="ui-envelope__grid">
        {Array.from({ length: 13 }, (_, index) => index * 0.25).map((seconds) => {
          const x = timeToX(seconds);
          return <line key={`v-${seconds}`} x1={x} x2={x} y1={plotTop} y2={baseline} />;
        })}
        {[plotTop, 62.5, 113, 163.5, baseline].map((y) => (
          <line key={`h-${y}`} x1={plotLeft} x2={plotRight} y1={y} y2={y} />
        ))}
      </g>
      <path
        d={`${outline} L ${releaseEndX} ${baseline} L ${plotLeft} ${baseline} Z`}
        fill={`url(#${gradientId})`}
      />
      <path className="ui-envelope__line" d={outline} stroke={accent} />
      {[
        { id: "start", x: plotLeft, y: baseline },
        { id: "attack", x: attackEndX, y: plotTop },
        { id: "hold", x: holdEndX, y: plotTop },
        { id: "decay", x: decayEndX, y: sustainY },
        { id: "sustain", x: sustainEndX, y: sustainY },
        { id: "release", x: releaseEndX, y: baseline },
      ].map((point) => (
        <circle key={point.id} className="ui-envelope__node" cx={point.x} cy={point.y} r="4.5" />
      ))}
      {[
        { id: "attack-handle", ...attackHandle },
        { id: "decay-handle", ...decayHandle },
        { id: "release-handle", ...releaseHandle },
      ].map((point) => (
        <circle
          key={point.id}
          className="ui-envelope__handle"
          cx={point.x}
          cy={point.y}
          r="4.5"
          stroke={accent}
        />
      ))}
      {[1, 2, 3].map((second) => (
        <text
          key={second}
          className="ui-envelope__time"
          x={timeToX(second)}
          y="209"
          textAnchor="middle"
        >
          {second} s
        </text>
      ))}
      {readout && (
        <text className="ui-envelope__readout" x="580" y="31" textAnchor="end">
          {readout}
        </text>
      )}
    </svg>
  );
}
