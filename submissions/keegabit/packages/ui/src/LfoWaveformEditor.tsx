import { useRef } from "react";

export interface LfoCurvePoint {
  id: string;
  x: number;
  y: number;
  curve?: number;
}

export interface LfoWaveformEditorProps {
  label: string;
  points: readonly LfoCurvePoint[];
  onChange: (points: readonly LfoCurvePoint[]) => void;
  accent?: string;
  playhead?: number;
  grid?: number;
}

type DragTarget =
  | { kind: "point"; id: string; pointerId: number; offsetX: number; offsetY: number }
  | { kind: "curve"; id: string; pointerId: number; offsetY: number };

type DragIntent = { kind: "point"; id: string } | { kind: "curve"; id: string };

let nextLfoPointId = 1;

const plot = { left: 8, right: 592, top: 8, bottom: 212 } as const;
const plotWidth = plot.right - plot.left;
const plotHeight = plot.bottom - plot.top;

function clamp(value: number, minimum = 0, maximum = 1): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function snap(value: number, divisions: number): number {
  return clamp(Math.round(value * divisions) / divisions);
}

function pointToSvg(point: LfoCurvePoint): { x: number; y: number } {
  return {
    x: plot.left + clamp(point.x) * plotWidth,
    y: plot.bottom - clamp(point.y) * plotHeight,
  };
}

function clientToPlotPosition(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const screenMatrix = svg.getScreenCTM();
  if (screenMatrix) {
    const cursor = svg.createSVGPoint();
    cursor.x = clientX;
    cursor.y = clientY;
    const local = cursor.matrixTransform(screenMatrix.inverse());
    return {
      x: clamp((local.x - plot.left) / plotWidth),
      y: clamp((plot.bottom - local.y) / plotHeight),
    };
  }

  const bounds = svg.getBoundingClientRect();
  const localX = ((clientX - bounds.left) / Math.max(1, bounds.width)) * 600;
  const localY = ((clientY - bounds.top) / Math.max(1, bounds.height)) * 220;
  return {
    x: clamp((localX - plot.left) / plotWidth),
    y: clamp((plot.bottom - localY) / plotHeight),
  };
}

function sortPoints(points: readonly LfoCurvePoint[]): LfoCurvePoint[] {
  return [...points].sort((first, second) => first.x - second.x);
}

export function LfoWaveformEditor({
  label,
  points,
  onChange,
  accent = "#35a7ff",
  playhead,
  grid = 8,
}: LfoWaveformEditorProps): React.JSX.Element {
  const dragTarget = useRef<DragTarget | null>(null);
  const gridDivisions = Math.max(2, Math.min(32, Math.round(grid)));
  const gridLines = Array.from({ length: gridDivisions + 1 }, (_, index) => index / gridDivisions);
  const orderedPoints = sortPoints(points);
  const segments = orderedPoints.slice(0, -1).map((start, index) => {
    const end = orderedPoints[index + 1];
    const startSvg = pointToSvg(start);
    const endSvg = pointToSvg(end);
    const middleX = (startSvg.x + endSvg.x) * 0.5;
    const linearMiddleY = (startSvg.y + endSvg.y) * 0.5;
    const handleY = linearMiddleY - clamp(start.curve ?? 0, -1, 1) * plotHeight * 0.24;
    const controlY = handleY * 2 - linearMiddleY;
    return {
      id: `${start.id}-${end.id}`,
      start,
      end,
      startSvg,
      endSvg,
      handle: { x: middleX, y: handleY },
      control: { x: middleX, y: controlY },
    };
  });
  const firstPoint = orderedPoints[0]
    ? pointToSvg(orderedPoints[0])
    : { x: plot.left, y: plot.bottom };
  const curvePath = segments.reduce(
    (path, segment) =>
      `${path} Q ${segment.control.x.toFixed(2)} ${segment.control.y.toFixed(2)} ${segment.endSvg.x.toFixed(2)} ${segment.endSvg.y.toFixed(2)}`,
    `M ${firstPoint.x.toFixed(2)} ${firstPoint.y.toFixed(2)}`,
  );
  const playheadPhase = playhead === undefined ? undefined : clamp(playhead);
  const playheadSegment =
    playheadPhase === undefined
      ? undefined
      : (segments.find(
          (segment) => playheadPhase >= segment.start.x && playheadPhase <= segment.end.x,
        ) ?? segments.at(-1));
  const playheadPosition = (() => {
    if (playheadPhase === undefined || !playheadSegment) return undefined;
    const segmentWidth = Math.max(0.000001, playheadSegment.end.x - playheadSegment.start.x);
    const time = clamp((playheadPhase - playheadSegment.start.x) / segmentWidth);
    const inverse = 1 - time;
    return {
      x: plot.left + playheadPhase * plotWidth,
      y:
        inverse * inverse * playheadSegment.startSvg.y +
        2 * inverse * time * playheadSegment.control.y +
        time * time * playheadSegment.endSvg.y,
    };
  })();

  const eventPosition = (
    event: React.PointerEvent<SVGSVGElement> | React.MouseEvent<SVGSVGElement>,
  ) => clientToPlotPosition(event.currentTarget, event.clientX, event.clientY);

  const updatePoint = (id: string, next: Partial<LfoCurvePoint>) => {
    onChange(
      sortPoints(orderedPoints.map((point) => (point.id === id ? { ...point, ...next } : point))),
    );
  };

  const beginDrag = (event: React.PointerEvent<SVGCircleElement>, target: DragIntent) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.detail > 1) {
      dragTarget.current = null;
      return;
    }
    const svg = event.currentTarget.ownerSVGElement;
    if (!svg) return;

    const cursor = clientToPlotPosition(svg, event.clientX, event.clientY);
    if (target.kind === "point") {
      const point = orderedPoints.find((candidate) => candidate.id === target.id);
      if (!point) return;
      dragTarget.current = {
        ...target,
        pointerId: event.pointerId,
        offsetX: point.x - cursor.x,
        offsetY: point.y - cursor.y,
      };
    } else {
      const segment = segments.find((candidate) => candidate.start.id === target.id);
      if (!segment) return;
      dragTarget.current = {
        ...target,
        pointerId: event.pointerId,
        offsetY: clamp((plot.bottom - segment.handle.y) / plotHeight) - cursor.y,
      };
    }
    svg.setPointerCapture(event.pointerId);
  };

  return (
    <svg
      className="ui-lfo-editor"
      viewBox="0 0 600 220"
      role="application"
      aria-label={`${label} waveform editor`}
      style={{ "--lfo-accent": accent } as React.CSSProperties}
      onPointerDown={(event) => event.preventDefault()}
      onPointerMove={(event) => {
        const target = dragTarget.current;
        if (!target || target.pointerId !== event.pointerId) return;
        const next = eventPosition(event);
        if (target.kind === "point") {
          const pointIndex = orderedPoints.findIndex((point) => point.id === target.id);
          if (pointIndex < 0) return;
          const isEndpoint = pointIndex === 0 || pointIndex === orderedPoints.length - 1;
          updatePoint(target.id, {
            x: isEndpoint
              ? orderedPoints[pointIndex].x
              : snap(next.x + target.offsetX, gridDivisions),
            y: snap(next.y + target.offsetY, gridDivisions),
          });
          return;
        }
        const segment = segments.find((candidate) => candidate.start.id === target.id);
        if (!segment) return;
        const linearMiddleY = (segment.startSvg.y + segment.endSvg.y) * 0.5;
        const pointerY = plot.bottom - clamp(next.y + target.offsetY) * plotHeight;
        updatePoint(target.id, {
          curve: clamp((linearMiddleY - pointerY) / (plotHeight * 0.24), -1, 1),
        });
      }}
      onPointerUp={(event) => {
        if (dragTarget.current?.pointerId === event.pointerId) dragTarget.current = null;
      }}
      onPointerCancel={() => {
        dragTarget.current = null;
      }}
      onDoubleClick={(event) => {
        const target = event.target as SVGElement;
        if (target.closest(".ui-lfo-editor__anchor, .ui-lfo-editor__curve-handle")) return;
        const next = eventPosition(event);
        onChange(
          sortPoints([
            ...orderedPoints,
            {
              id: `lfo-point-${nextLfoPointId++}`,
              x: snap(next.x, gridDivisions),
              y: snap(next.y, gridDivisions),
              curve: 0,
            },
          ]),
        );
      }}
    >
      <defs>
        <linearGradient id={`lfo-fill-${label.replaceAll(" ", "-")}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={accent} stopOpacity="0.3" />
          <stop offset="1" stopColor={accent} stopOpacity="0.04" />
        </linearGradient>
      </defs>
      <g className="ui-lfo-editor__grid">
        {gridLines.map((value) => (
          <line
            key={`vertical-${value}`}
            x1={plot.left + value * plotWidth}
            x2={plot.left + value * plotWidth}
            y1={plot.top}
            y2={plot.bottom}
          />
        ))}
        {gridLines.map((value) => (
          <line
            key={`horizontal-${value}`}
            x1={plot.left}
            x2={plot.right}
            y1={plot.top + value * plotHeight}
            y2={plot.top + value * plotHeight}
          />
        ))}
      </g>
      <path
        className="ui-lfo-editor__fill"
        d={`${curvePath} L ${pointToSvg(orderedPoints.at(-1) ?? { id: "end", x: 1, y: 0 }).x} ${plot.bottom} L ${firstPoint.x} ${plot.bottom} Z`}
        fill={`url(#lfo-fill-${label.replaceAll(" ", "-")})`}
      />
      <path className="ui-lfo-editor__curve" d={curvePath} />
      {playheadPosition && (
        <g className="ui-lfo-editor__playhead">
          <line x1={playheadPosition.x} x2={playheadPosition.x} y1={plot.top} y2={plot.bottom} />
          <circle cx={playheadPosition.x} cy={playheadPosition.y} r="3.5" />
        </g>
      )}
      {segments.map((segment) => (
        <circle
          key={`curve-${segment.id}`}
          className="ui-lfo-editor__curve-handle"
          aria-label={`Bend segment from ${Math.round(segment.start.x * 100)} to ${Math.round(segment.end.x * 100)} percent`}
          cx={segment.handle.x}
          cy={segment.handle.y}
          r="4.2"
          onPointerDown={(event) => beginDrag(event, { kind: "curve", id: segment.start.id })}
        />
      ))}
      {orderedPoints.map((point, index) => {
        const svgPoint = pointToSvg(point);
        const removable = index > 0 && index < orderedPoints.length - 1;
        return (
          // biome-ignore lint/a11y/noStaticElementInteractions: SVG drag handles intentionally avoid keyboard focus so performance keys remain playable.
          <circle
            key={point.id}
            className="ui-lfo-editor__anchor"
            aria-label={`LFO point at ${Math.round(point.x * 100)} percent, level ${Math.round(point.y * 100)} percent`}
            data-removable={removable ? "true" : "false"}
            cx={svgPoint.x}
            cy={svgPoint.y}
            r="5"
            onPointerDown={(event) => beginDrag(event, { kind: "point", id: point.id })}
            onDoubleClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (removable)
                onChange(orderedPoints.filter((candidate) => candidate.id !== point.id));
            }}
          />
        );
      })}
      <text className="ui-lfo-editor__hint" x="586" y="20" textAnchor="end">
        Drag · Double-click to add/remove
      </text>
    </svg>
  );
}
