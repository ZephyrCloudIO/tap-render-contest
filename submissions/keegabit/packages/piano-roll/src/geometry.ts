import type { PianoRollNote } from "./types";

export interface PianoRollView {
  width: number;
  height: number;
  scrollLeft: number;
  scrollTop: number;
  stepWidth: number;
  rowHeight: number;
  keyWidth: number;
  rulerHeight: number;
  minPitch: number;
  maxPitch: number;
  totalSteps: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GridPoint {
  pitch: number;
  step: number;
}

export interface VisibleRange {
  minPitch: number;
  maxPitch: number;
  startStep: number;
  endStep: number;
}

export type PianoRollZoomAxis = "pitch" | "time";

export interface PianoRollShortcutModifiers {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey?: boolean;
}

export const DEFAULT_KEY_WIDTH = 76;
export const DEFAULT_RULER_HEIGHT = 28;

export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

/** Stable decimal snapping without bitwise/integer coercion. */
export function snap(value: number, quantum: number, mode: "floor" | "round" = "round"): number {
  if (!Number.isFinite(quantum) || quantum <= 0) return value;
  const scaled = value / quantum;
  const units = mode === "floor" ? Math.floor(scaled + 1e-9) : Math.round(scaled);
  return Number((units * quantum).toFixed(9));
}

/** Loop gestures always use a musical sixteenth, independent of the note-edit snap. */
export function loopSelectionRange(
  anchorStep: number,
  currentStep: number,
  totalSteps: number,
  stepsPerBar: number,
  beatsPerBar: number,
): { startStep: number; endStep: number } {
  const safeStepsPerBar = Number.isFinite(stepsPerBar) && stepsPerBar > 0 ? stepsPerBar : 16;
  const safeBeatsPerBar = Number.isFinite(beatsPerBar) && beatsPerBar > 0 ? beatsPerBar : 4;
  const quantum = safeStepsPerBar / (safeBeatsPerBar * 4);
  const maximumStart = Math.max(0, totalSteps - quantum);
  const snappedAnchor = clamp(snap(anchorStep, quantum, "floor"), 0, maximumStart);
  const snappedCurrent = clamp(snap(currentStep, quantum, "floor"), 0, maximumStart);
  return {
    startStep: Math.min(snappedAnchor, snappedCurrent),
    endStep: Math.min(totalSteps, Math.max(snappedAnchor, snappedCurrent) + quantum),
  };
}

export function contentSize(view: PianoRollView): { width: number; height: number } {
  return {
    width: view.keyWidth + view.totalSteps * view.stepWidth,
    height: view.rulerHeight + (view.maxPitch - view.minPitch + 1) * view.rowHeight,
  };
}

export function timelineEndForNotes(
  notes: readonly PianoRollNote[],
  maximumSteps: number,
  stepsPerBar: number,
  trailingEmptyBars = 2,
): number {
  const safeStepsPerBar = Number.isFinite(stepsPerBar) && stepsPerBar > 0 ? stepsPerBar : 16;
  const safeTrailingBars = Math.max(0, Math.floor(trailingEmptyBars));
  let occupiedEnd = 0;
  for (const note of notes) {
    occupiedEnd = Math.max(occupiedEnd, note.step + Math.max(0, note.lengthSteps));
  }
  const occupiedBarEnd = Math.ceil(occupiedEnd / safeStepsPerBar) * safeStepsPerBar;
  const desiredEnd = Math.max(safeStepsPerBar, occupiedBarEnd + safeStepsPerBar * safeTrailingBars);
  return clamp(desiredEnd, 0, maximumSteps);
}

export function pitchDeltaForShortcut(modifiers: PianoRollShortcutModifiers): number | null {
  if (modifiers.key !== "ArrowUp" && modifiers.key !== "ArrowDown") return null;
  const direction = modifiers.key === "ArrowUp" ? 1 : -1;
  if (modifiers.ctrlKey || modifiers.metaKey) return direction * 12;
  if (modifiers.shiftKey) return direction;
  return null;
}

export function stepToX(step: number, view: PianoRollView): number {
  return view.keyWidth + step * view.stepWidth - view.scrollLeft;
}

export function pitchToY(pitch: number, view: PianoRollView): number {
  return view.rulerHeight + (view.maxPitch - pitch) * view.rowHeight - view.scrollTop;
}

export function pointToGrid(point: Point, view: PianoRollView): GridPoint | null {
  if (point.x < view.keyWidth || point.y < view.rulerHeight) return null;
  const step = (point.x - view.keyWidth + view.scrollLeft) / view.stepWidth;
  const row = Math.floor((point.y - view.rulerHeight + view.scrollTop) / view.rowHeight);
  const pitch = view.maxPitch - row;
  if (step < 0 || step >= view.totalSteps || pitch < view.minPitch || pitch > view.maxPitch) {
    return null;
  }
  return { pitch, step };
}

export function pointToPitch(point: Point, view: PianoRollView): number | null {
  if (point.x >= view.keyWidth || point.y < view.rulerHeight) return null;
  const row = Math.floor((point.y - view.rulerHeight + view.scrollTop) / view.rowHeight);
  const pitch = view.maxPitch - row;
  return pitch < view.minPitch || pitch > view.maxPitch ? null : pitch;
}

export function pointToRulerStep(point: Point, view: PianoRollView): number | null {
  if (point.x < view.keyWidth || point.y >= view.rulerHeight) return null;
  return clamp((point.x - view.keyWidth + view.scrollLeft) / view.stepWidth, 0, view.totalSteps);
}

export function noteRectangle(note: PianoRollNote, view: PianoRollView): Rectangle {
  const visibleLength = note.durationMode === "infinite" ? 9 / view.stepWidth : note.lengthSteps;
  return {
    x: stepToX(note.step, view),
    y: pitchToY(note.pitch, view) + 2,
    width: Math.max(3, visibleLength * view.stepWidth),
    height: Math.max(3, view.rowHeight - 4),
  };
}

export function visibleRange(view: PianoRollView, overscanPixels = 64): VisibleRange {
  const stepOverscan = overscanPixels / view.stepWidth;
  const rowOverscan = Math.ceil(overscanPixels / view.rowHeight);
  const firstRow = Math.max(0, Math.floor(view.scrollTop / view.rowHeight) - rowOverscan);
  const lastRow = Math.min(
    view.maxPitch - view.minPitch,
    Math.ceil((view.scrollTop + view.height - view.rulerHeight) / view.rowHeight) + rowOverscan,
  );
  return {
    minPitch: Math.max(view.minPitch, view.maxPitch - lastRow),
    maxPitch: Math.min(view.maxPitch, view.maxPitch - firstRow),
    startStep: Math.max(0, view.scrollLeft / view.stepWidth - stepOverscan),
    endStep: Math.min(
      view.totalSteps,
      (view.scrollLeft + view.width - view.keyWidth) / view.stepWidth + stepOverscan,
    ),
  };
}

export function rectanglesIntersect(left: Rectangle, right: Rectangle): boolean {
  return (
    left.x < right.x + right.width &&
    left.x + left.width > right.x &&
    left.y < right.y + right.height &&
    left.y + left.height > right.y
  );
}

export function zoomScrollOffset(
  pointer: number,
  pinnedSize: number,
  oldScale: number,
  nextScale: number,
  scrollOffset: number,
): number {
  const logicalPosition = (pointer - pinnedSize + scrollOffset) / oldScale;
  return Math.max(0, logicalPosition * nextScale - (pointer - pinnedSize));
}

export function zoomAxisForModifiers(modifiers: {
  altKey: boolean;
  shiftKey: boolean;
}): PianoRollZoomAxis | null {
  if (modifiers.altKey) return "pitch";
  if (modifiers.shiftKey) return "time";
  return null;
}

export function placePopoverNearRectangle(
  anchor: Rectangle,
  viewport: { width: number; height: number },
  popover: { width: number; height: number },
  margin = 8,
  gap = 8,
): Point {
  const usableWidth = Math.max(0, viewport.width - margin * 2);
  const usableHeight = Math.max(0, viewport.height - margin * 2);
  const width = Math.min(popover.width, usableWidth);
  const height = Math.min(popover.height, usableHeight);
  const left = clamp(anchor.x, margin, Math.max(margin, viewport.width - width - margin));
  const below = anchor.y + anchor.height + gap;
  const above = anchor.y - height - gap;
  const top =
    below + height <= viewport.height - margin
      ? below
      : above >= margin
        ? above
        : clamp(below, margin, Math.max(margin, viewport.height - height - margin));
  return { x: left, y: top };
}
