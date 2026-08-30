import { Tooltip } from "@blueprintjs/core";
import { useLayoutEffect, useRef, useState } from "react";
import { automationSegmentValue } from "../automation";
import {
  automationPointFromNormalizedPosition,
  insertAutomationPoint,
  removeAutomationPoint,
  replaceAutomationCurve,
  replaceAutomationPoint,
} from "../automationEditorModel";
import { type AutomationPoint, type PlaylistAutomationItem, STEPS_PER_BAR } from "../model";
import { usePlayheadStep } from "../playheadStore";

interface AutomationEditorProps {
  item: PlaylistAutomationItem;
  targetLabel: string;
  automationActive: boolean;
  onBeginPointEdit: () => void;
  onPointsChange: (points: readonly AutomationPoint[]) => void;
  onSeek: (step: number) => void;
}

interface ViewPoint {
  x: number;
  y: number;
}

type DragTarget = { kind: "point" | "curve"; index: number } | { kind: "seek"; index?: never };

const VIEW_WIDTH = 1_000;
const VIEW_HEIGHT = 360;
const PLOT_TOP = 30;
const PLOT_BOTTOM = 342;
const VERTICAL_GRID_LINES = 32;
const HORIZONTAL_GRID_LINES = 8;
const POINT_HIT_RADIUS = 12;
const CURVE_HANDLE_HIT_RADIUS = 11;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function pointPosition(item: PlaylistAutomationItem, point: AutomationPoint): ViewPoint {
  const range = Math.max(Number.EPSILON, item.parameter.maxValue - item.parameter.minValue);
  return {
    x:
      (clamp(point.offsetBars, 0, item.lengthBars) / Math.max(Number.EPSILON, item.lengthBars)) *
      VIEW_WIDTH,
    y:
      PLOT_TOP +
      (1 - clamp((point.value - item.parameter.minValue) / range, 0, 1)) * (PLOT_BOTTOM - PLOT_TOP),
  };
}

function valuePosition(item: PlaylistAutomationItem, value: number): number {
  const range = Math.max(Number.EPSILON, item.parameter.maxValue - item.parameter.minValue);
  return (
    PLOT_TOP +
    (1 - clamp((value - item.parameter.minValue) / range, 0, 1)) * (PLOT_BOTTOM - PLOT_TOP)
  );
}

function curveHandlePosition(item: PlaylistAutomationItem, index: number): ViewPoint | null {
  const left = item.points[index];
  const right = item.points[index + 1];
  if (!left || !right) return null;
  const value = automationSegmentValue(
    left.value,
    right.value,
    0.5,
    left.curve ?? 0,
    item.parameter.minValue,
    item.parameter.maxValue,
  );
  return {
    x:
      ((left.offsetBars + right.offsetBars) / 2 / Math.max(Number.EPSILON, item.lengthBars)) *
      VIEW_WIDTH,
    y: valuePosition(item, value),
  };
}

function distance(left: ViewPoint, right: ViewPoint): number {
  return Math.hypot(left.x - right.x, left.y - right.y);
}

function formatValue(value: number): string {
  const magnitude = Math.abs(value);
  if (magnitude >= 1_000) return value.toLocaleString(undefined, { maximumFractionDigits: 0 });
  if (magnitude >= 10) return value.toFixed(1);
  return value.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

function drawAutomationCanvas(
  canvas: HTMLCanvasElement,
  item: PlaylistAutomationItem,
  selectedPointIndex: number,
  localPlayheadBar: number,
  showPlayhead: boolean,
): void {
  const bounds = canvas.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) return;
  const pixelRatio = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(bounds.width * pixelRatio));
  const height = Math.max(1, Math.round(bounds.height * pixelRatio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const context = canvas.getContext("2d");
  if (!context) return;
  context.setTransform(width / VIEW_WIDTH, 0, 0, height / VIEW_HEIGHT, 0, 0);
  context.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  context.fillStyle = "#253642";
  context.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  context.lineWidth = 1;
  for (let index = 0; index <= VERTICAL_GRID_LINES; index += 1) {
    const x = (index / VERTICAL_GRID_LINES) * VIEW_WIDTH;
    context.strokeStyle = index % 4 === 0 ? "#3b5261" : "#344a59";
    context.beginPath();
    context.moveTo(x, PLOT_TOP);
    context.lineTo(x, PLOT_BOTTOM);
    context.stroke();
  }
  for (let index = 0; index <= HORIZONTAL_GRID_LINES; index += 1) {
    const y = PLOT_TOP + (index / HORIZONTAL_GRID_LINES) * (PLOT_BOTTOM - PLOT_TOP);
    context.strokeStyle = index % 2 === 0 ? "#3b5261" : "#344a59";
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(VIEW_WIDTH, y);
    context.stroke();
  }

  const totalSteps = Math.max(1, Math.round(item.lengthBars * STEPS_PER_BAR));
  const labelInterval = Math.max(1, Math.ceil(totalSteps / 24));
  context.fillStyle = "#90a4af";
  context.font = "14px monospace";
  context.textBaseline = "alphabetic";
  for (let step = 0; step < totalSteps; step += labelInterval) {
    context.fillText(String(step + 1), (step / totalSteps) * VIEW_WIDTH + 8, 20);
  }

  const traceCurve = (): void => {
    context.beginPath();
    let started = false;
    for (let index = 0; index < item.points.length - 1; index += 1) {
      const left = item.points[index];
      const right = item.points[index + 1];
      for (let sample = index === 0 ? 0 : 1; sample <= 24; sample += 1) {
        const progress = sample / 24;
        const offsetBars = left.offsetBars + (right.offsetBars - left.offsetBars) * progress;
        const value = automationSegmentValue(
          left.value,
          right.value,
          progress,
          left.curve ?? 0,
          item.parameter.minValue,
          item.parameter.maxValue,
        );
        const x = (offsetBars / Math.max(Number.EPSILON, item.lengthBars)) * VIEW_WIDTH;
        const y = valuePosition(item, value);
        if (!started) context.moveTo(x, y);
        else context.lineTo(x, y);
        started = true;
      }
    }
  };
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = "rgba(0, 0, 0, 0.46)";
  context.lineWidth = 4;
  traceCurve();
  context.stroke();
  context.strokeStyle = "#e096c6";
  context.lineWidth = 2;
  traceCurve();
  context.stroke();

  if (showPlayhead) {
    const x = (localPlayheadBar / Math.max(Number.EPSILON, item.lengthBars)) * VIEW_WIDTH;
    context.save();
    context.shadowColor = "rgba(0, 0, 0, 0.7)";
    context.shadowBlur = 2;
    context.strokeStyle = "#f5e642";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(x, PLOT_TOP);
    context.lineTo(x, PLOT_BOTTOM);
    context.stroke();
    context.fillStyle = "#f5e642";
    context.beginPath();
    context.moveTo(x - 6, 0);
    context.lineTo(x + 6, 0);
    context.lineTo(x, 8);
    context.closePath();
    context.fill();
    context.restore();
  }

  for (let index = 0; index < item.points.length - 1; index += 1) {
    const handle = curveHandlePosition(item, index);
    if (!handle) continue;
    context.save();
    context.translate(handle.x, handle.y);
    context.rotate(Math.PI / 4);
    context.fillStyle = "#253642";
    context.strokeStyle = "#e096c6";
    context.lineWidth = 2;
    context.fillRect(-5, -5, 10, 10);
    context.strokeRect(-5, -5, 10, 10);
    context.restore();
  }

  for (let index = 0; index < item.points.length; index += 1) {
    const position = pointPosition(item, item.points[index]);
    const selected = selectedPointIndex === index;
    context.beginPath();
    context.arc(position.x, position.y, selected ? 6.5 : 5.5, 0, Math.PI * 2);
    context.fillStyle = selected ? "#e4e8ea" : "#28363f";
    context.strokeStyle = selected ? "#20282d" : "#e096c6";
    context.lineWidth = 2;
    context.fill();
    context.stroke();
  }
}

export function AutomationEditor({
  item,
  targetLabel,
  automationActive,
  onBeginPointEdit,
  onPointsChange,
  onSeek,
}: AutomationEditorProps): React.JSX.Element {
  const playheadStep = usePlayheadStep();
  const canvas = useRef<HTMLCanvasElement>(null);
  const dragTarget = useRef<DragTarget | null>(null);
  const dragStarted = useRef(false);
  const [selectedPointIndex, setSelectedPointIndex] = useState(0);
  const selectedPoint = item.points[selectedPointIndex] ?? item.points[0];
  const localPlayheadBar = playheadStep / STEPS_PER_BAR - item.startBar;
  const showPlayhead =
    automationActive && localPlayheadBar >= 0 && localPlayheadBar <= item.lengthBars;

  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const draw = () =>
      drawAutomationCanvas(element, item, selectedPointIndex, localPlayheadBar, showPlayhead);
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(element);
    return () => observer.disconnect();
  }, [item, localPlayheadBar, selectedPointIndex, showPlayhead]);

  const viewPointFromEvent = (event: React.PointerEvent | React.MouseEvent): ViewPoint => {
    const bounds = canvas.current?.getBoundingClientRect();
    if (!bounds) return { x: 0, y: PLOT_BOTTOM };
    return {
      x: clamp(
        ((event.clientX - bounds.left) / Math.max(1, bounds.width)) * VIEW_WIDTH,
        0,
        VIEW_WIDTH,
      ),
      y: clamp(
        ((event.clientY - bounds.top) / Math.max(1, bounds.height)) * VIEW_HEIGHT,
        0,
        VIEW_HEIGHT,
      ),
    };
  };

  const automationPointFromViewPoint = (position: ViewPoint): AutomationPoint =>
    automationPointFromNormalizedPosition(
      item,
      position.x / VIEW_WIDTH,
      (position.y - PLOT_TOP) / (PLOT_BOTTOM - PLOT_TOP),
    );

  const hitTarget = (position: ViewPoint): DragTarget | null => {
    for (let index = 0; index < item.points.length; index += 1) {
      if (distance(position, pointPosition(item, item.points[index])) <= POINT_HIT_RADIUS)
        return { kind: "point", index };
    }
    for (let index = 0; index < item.points.length - 1; index += 1) {
      const handle = curveHandlePosition(item, index);
      if (handle && distance(position, handle) <= CURVE_HANDLE_HIT_RADIUS)
        return { kind: "curve", index };
    }
    return null;
  };

  const seekFromViewPoint = (position: ViewPoint): void => {
    const localBar = clamp(position.x / VIEW_WIDTH, 0, 1) * item.lengthBars;
    onSeek((item.startBar + localBar) * STEPS_PER_BAR);
  };

  const finishDrag = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (canvas.current?.hasPointerCapture(event.pointerId))
      canvas.current.releasePointerCapture(event.pointerId);
    dragTarget.current = null;
    dragStarted.current = false;
  };

  return (
    <div className="automation-editor">
      <div className="automation-editor-commandbar">
        <strong>{item.name}</strong>
        <Tooltip content="LFO tools will be implemented later." placement="bottom">
          <span className="automation-editor-disabled-control">
            <button type="button" disabled aria-label="LFO tools (coming later)">
              <span aria-hidden="true" />
              LFO
            </button>
          </span>
        </Tooltip>
        <small>
          {formatValue(item.parameter.minValue)} – {formatValue(item.parameter.maxValue)}
        </small>
      </div>

      <div className="automation-editor-graph-shell">
        <canvas
          ref={canvas}
          className="automation-editor-graph"
          aria-label={`${item.parameter.label} automation curve. Click or drag to seek. Double-click to add a point.`}
          onDoubleClick={(event) => {
            const position = viewPointFromEvent(event);
            if (hitTarget(position)) return;
            onPointsChange(insertAutomationPoint(item, automationPointFromViewPoint(position)));
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            const target = hitTarget(viewPointFromEvent(event));
            if (target?.kind !== "point") return;
            const next = removeAutomationPoint(item, target.index);
            if (next.length !== item.points.length) {
              setSelectedPointIndex(Math.max(0, target.index - 1));
              onPointsChange(next);
            }
          }}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            const position = viewPointFromEvent(event);
            const target = hitTarget(position);
            dragTarget.current = target ?? { kind: "seek" };
            dragStarted.current = false;
            if (target?.kind === "point") setSelectedPointIndex(target.index);
            if (!target) seekFromViewPoint(position);
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const position = viewPointFromEvent(event);
            const target = dragTarget.current;
            if (!target) {
              const hover = hitTarget(position);
              event.currentTarget.style.cursor =
                hover?.kind === "point"
                  ? "grab"
                  : hover?.kind === "curve"
                    ? "ns-resize"
                    : "crosshair";
              return;
            }
            if (target.kind === "seek") {
              seekFromViewPoint(position);
              return;
            }
            if (!dragStarted.current) {
              dragStarted.current = true;
              onBeginPointEdit();
            }
            const requested = automationPointFromViewPoint(position);
            onPointsChange(
              target.kind === "point"
                ? replaceAutomationPoint(item, target.index, requested)
                : replaceAutomationCurve(item, target.index, requested.value),
            );
          }}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
        />
        <div className="automation-editor-vertical-scroll" aria-hidden="true">
          <span>⌃</span>
          <i />
          <span>⌄</span>
        </div>
        <div className="automation-editor-horizontal-scroll" aria-hidden="true">
          <span>‹</span>
          <i />
          <span>›</span>
        </div>
        <div className="automation-editor-scroll-corner" />
      </div>

      <div className="automation-editor-tools">
        <span aria-hidden="true">⌄</span>
        <strong aria-hidden="true">◯⌁</strong>
        <small>
          {selectedPoint
            ? `Point ${selectedPointIndex + 1} · bar ${selectedPoint.offsetBars.toFixed(2)} · ${formatValue(selectedPoint.value)}`
            : "Double-click the graph to add a point"}
        </small>
        <span aria-hidden="true">↔</span>
      </div>

      <section className="automation-editor-targets" aria-label="Target links">
        <header>
          <strong>Target links</strong>
          <span aria-hidden="true">＋</span>
          <span aria-hidden="true">×</span>
          <span aria-hidden="true">⌁</span>
          <i />
          <span aria-hidden="true">⌃</span>
        </header>
        <div className="automation-editor-target-row">{targetLabel}</div>
      </section>

      <div className="automation-editor-root-note">
        <strong>Root note: C5…</strong>
        <span aria-hidden="true">⌄</span>
      </div>
    </div>
  );
}
