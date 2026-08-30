import type { PipCanvasSize } from "@tap-daw/minimap";
import { clamp, type PianoRollView } from "./geometry";
import type { PianoRollNote } from "./types";

export const MINIMAP_MINIMUM_PITCH_SPAN = 24;
export const MINIMAP_PITCH_PADDING = 3;
export const MINIMAP_HANDLE_MAX_VIEWPORT_RATIO = 0.8;

export function minimapHandleLength(viewportLength: number, preferredLength: number): number {
  const cappedLength = Math.min(
    Math.max(0, preferredLength),
    Math.max(0, viewportLength) * MINIMAP_HANDLE_MAX_VIEWPORT_RATIO,
  );
  return Math.floor(cappedLength * 4) / 4;
}

export interface MinimapDomain {
  startStep: number;
  endStep: number;
  minPitch: number;
  maxPitch: number;
}

export interface NormalizedViewport {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type MinimapViewportEdge = "bottom" | "left" | "right" | "top";

export interface PianoRollMinimapGlyph {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly color: string;
  readonly muted: boolean;
}

export interface PianoRollMinimapScene {
  readonly glyphs: readonly PianoRollMinimapGlyph[];
  readonly glyphsById: ReadonlyMap<string, PianoRollMinimapGlyph>;
}

const MINIMAP_PADDING = 7;

export function buildPianoRollMinimapScene(
  notes: readonly PianoRollNote[],
  domain: MinimapDomain,
  trackColor: string,
): PianoRollMinimapScene {
  const stepSpan = Math.max(Number.EPSILON, domain.endStep - domain.startStep);
  const pitchCount = Math.max(1, domain.maxPitch - domain.minPitch + 1);
  const glyphs: PianoRollMinimapGlyph[] = [];
  const glyphsById = new Map<string, PianoRollMinimapGlyph>();
  for (const note of notes) {
    if (note.pitch < domain.minPitch || note.pitch > domain.maxPitch) continue;
    const duration = note.durationMode === "infinite" ? 0.2 : note.lengthSteps;
    const glyph: PianoRollMinimapGlyph = {
      id: note.id,
      x: (note.step - domain.startStep) / stepSpan,
      y: (domain.maxPitch - note.pitch + 0.5) / pitchCount,
      width: duration / stepSpan,
      height: 1 / pitchCount,
      color: note.color ?? trackColor,
      muted: note.muted ?? false,
    };
    glyphs.push(glyph);
    glyphsById.set(glyph.id, glyph);
  }
  return { glyphs, glyphsById };
}

function renderMinimapGlyph(
  context: CanvasRenderingContext2D,
  size: PipCanvasSize,
  glyph: PianoRollMinimapGlyph,
): void {
  const innerWidth = Math.max(1, size.width - MINIMAP_PADDING * 2);
  const innerHeight = Math.max(1, size.height - MINIMAP_PADDING * 2);
  context.fillStyle = glyph.color;
  context.fillRect(
    MINIMAP_PADDING + glyph.x * innerWidth,
    MINIMAP_PADDING + glyph.y * innerHeight,
    Math.max(1, glyph.width * innerWidth),
    Math.max(1, glyph.height * innerHeight),
  );
}

export function renderPianoRollMinimapBase(
  context: CanvasRenderingContext2D,
  size: PipCanvasSize,
  scene: PianoRollMinimapScene,
): number {
  context.fillStyle = "rgba(4, 10, 14, 0.78)";
  context.fillRect(0, 0, size.width, size.height);
  context.strokeStyle = "rgba(156, 179, 190, 0.34)";
  context.strokeRect(0.5, 0.5, size.width - 1, size.height - 1);
  for (const glyph of scene.glyphs) {
    context.globalAlpha = glyph.muted ? 0.28 : 0.72;
    renderMinimapGlyph(context, size, glyph);
  }
  context.globalAlpha = 1;
  return scene.glyphs.length;
}

export function renderPianoRollMinimapSelection(
  context: CanvasRenderingContext2D,
  size: PipCanvasSize,
  scene: PianoRollMinimapScene,
  selectedNoteIds: ReadonlySet<string>,
): number {
  let notesDrawn = 0;
  context.globalAlpha = 1;
  for (const id of selectedNoteIds) {
    const glyph = scene.glyphsById.get(id);
    if (!glyph || glyph.muted) continue;
    renderMinimapGlyph(context, size, glyph);
    notesDrawn += 1;
  }
  return notesDrawn;
}

export function renderPianoRollMinimap(
  context: CanvasRenderingContext2D,
  size: PipCanvasSize,
  notes: readonly PianoRollNote[],
  selectedNoteIds: ReadonlySet<string>,
  domain: MinimapDomain,
  trackColor: string,
): void {
  const scene = buildPianoRollMinimapScene(notes, domain, trackColor);
  renderPianoRollMinimapBase(context, size, scene);
  renderPianoRollMinimapSelection(context, size, scene, selectedNoteIds);
}

function fitPitchInterval(
  contentMin: number,
  contentMax: number,
  minimumCount: number,
  minPitch: number,
  maxPitch: number,
): { minPitch: number; maxPitch: number } {
  const availableCount = maxPitch - minPitch + 1;
  const count = Math.min(availableCount, Math.max(contentMax - contentMin + 1, minimumCount));
  const center = (contentMin + contentMax) / 2;
  const nextMin = clamp(Math.floor(center - (count - 1) / 2), minPitch, maxPitch - count + 1);
  return { minPitch: nextMin, maxPitch: nextMin + count - 1 };
}

export function minimapDomainForNotes(
  notes: readonly PianoRollNote[],
  bounds: { totalSteps: number; minPitch: number; maxPitch: number },
): MinimapDomain {
  const { totalSteps, minPitch, maxPitch } = bounds;
  let contentMinPitch = clamp(60, minPitch, maxPitch);
  let contentMaxPitch = contentMinPitch;

  if (notes.length > 0) {
    contentMinPitch = Number.POSITIVE_INFINITY;
    contentMaxPitch = Number.NEGATIVE_INFINITY;
    for (const note of notes) {
      contentMinPitch = Math.min(contentMinPitch, note.pitch);
      contentMaxPitch = Math.max(contentMaxPitch, note.pitch);
    }
  }

  const pitch = fitPitchInterval(
    Math.max(minPitch, contentMinPitch - MINIMAP_PITCH_PADDING),
    Math.min(maxPitch, contentMaxPitch + MINIMAP_PITCH_PADDING),
    MINIMAP_MINIMUM_PITCH_SPAN,
    minPitch,
    maxPitch,
  );
  return {
    startStep: 0,
    endStep: totalSteps,
    minPitch: pitch.minPitch,
    maxPitch: pitch.maxPitch,
  };
}

export function normalizedViewportForView(
  view: PianoRollView,
  domain: MinimapDomain = {
    startStep: 0,
    endStep: view.totalSteps,
    minPitch: view.minPitch,
    maxPitch: view.maxPitch,
  },
): NormalizedViewport {
  const stepSpan = Math.max(Number.EPSILON, domain.endStep - domain.startStep);
  const pitchSpan = Math.max(1, domain.maxPitch - domain.minPitch + 1);
  const gridWidth = Math.max(0, view.width - view.keyWidth);
  const gridHeight = Math.max(0, view.height - view.rulerHeight);
  const visibleStepSpan = gridWidth / view.stepWidth;
  const visiblePitchSpan = gridHeight / view.rowHeight;
  const width = clamp(visibleStepSpan / stepSpan, 0, 1);
  const height = clamp(visiblePitchSpan / pitchSpan, 0, 1);
  const visibleStartStep = view.scrollLeft / view.stepWidth;
  const domainTopRow = view.maxPitch - domain.maxPitch;
  const visibleTopRow = view.scrollTop / view.rowHeight;
  return {
    x: clamp((visibleStartStep - domain.startStep) / stepSpan, 0, Math.max(0, 1 - width)),
    y: clamp((visibleTopRow - domainTopRow) / pitchSpan, 0, Math.max(0, 1 - height)),
    width,
    height,
  };
}

export function panNormalizedViewport(
  viewport: NormalizedViewport,
  deltaX: number,
  deltaY: number,
): NormalizedViewport {
  return {
    ...viewport,
    x: clamp(viewport.x + deltaX, 0, Math.max(0, 1 - viewport.width)),
    y: clamp(viewport.y + deltaY, 0, Math.max(0, 1 - viewport.height)),
  };
}

export function zoomNormalizedViewport(
  viewport: NormalizedViewport,
  anchorX: number,
  anchorY: number,
  scale: number,
  minimumWidth = 0,
  minimumHeight = 0,
): NormalizedViewport {
  const localX = clamp(anchorX, 0, 1);
  const localY = clamp(anchorY, 0, 1);
  const domainX = viewport.x + localX * viewport.width;
  const domainY = viewport.y + localY * viewport.height;
  const width = clamp(viewport.width * scale, minimumWidth, 1);
  const height = clamp(viewport.height * scale, minimumHeight, 1);
  return {
    x: clamp(domainX - localX * width, 0, Math.max(0, 1 - width)),
    y: clamp(domainY - localY * height, 0, Math.max(0, 1 - height)),
    width,
    height,
  };
}

export function resizeNormalizedViewport(
  viewport: NormalizedViewport,
  edge: MinimapViewportEdge,
  delta: number,
  minimumSize: number,
): NormalizedViewport {
  if (edge === "left") {
    const right = viewport.x + viewport.width;
    const x = clamp(viewport.x + delta, 0, right - minimumSize);
    return { ...viewport, x, width: right - x };
  }
  if (edge === "right") {
    return {
      ...viewport,
      width: clamp(viewport.width + delta, minimumSize, 1 - viewport.x),
    };
  }
  if (edge === "top") {
    const bottom = viewport.y + viewport.height;
    const y = clamp(viewport.y + delta, 0, bottom - minimumSize);
    return { ...viewport, y, height: bottom - y };
  }
  return {
    ...viewport,
    height: clamp(viewport.height + delta, minimumSize, 1 - viewport.y),
  };
}
