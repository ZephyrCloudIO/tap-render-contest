import { type GridPoint, type PianoRollView, pitchToY, type Rectangle, stepToX } from "./geometry";
import { verticalGridLines } from "./grid";
import type { PianoRollScene } from "./scene";
import {
  DEFAULT_PIANO_ROLL_THEME,
  type PianoRollLoop,
  type PianoRollRenderStats,
  type PianoRollTheme,
  type PianoRollVerticalGridMode,
} from "./types";

const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);

export interface CanvasRenderOptions {
  scene: PianoRollScene;
  view: PianoRollView;
  stepsPerBar: number;
  beatsPerBar: number;
  snapStep: number;
  verticalGridMode?: PianoRollVerticalGridMode;
  maxVerticalGridLines?: number;
  emphasizedBarInterval?: number;
  selectedNoteIds: ReadonlySet<string>;
  activePitches: ReadonlySet<number>;
  previewedNoteIds: ReadonlySet<string>;
  showNotePitchLabels?: boolean;
  highlightActiveRows?: boolean;
  highlightActiveKeys?: boolean;
  playheadStep?: number;
  loop?: PianoRollLoop;
  patternEndStep?: number;
  hoverPoint?: GridPoint | null;
  selectionRectangle?: Rectangle | null;
  trackColor?: string;
  pitchLabel: (pitch: number) => string;
  theme?: Partial<PianoRollTheme>;
}

export interface PianoRollOverlayOptions {
  view: PianoRollView;
  scene?: PianoRollScene;
  snapStep: number;
  activePitches?: ReadonlySet<number>;
  previewedNoteIds?: ReadonlySet<string>;
  highlightActiveRows?: boolean;
  highlightActiveKeys?: boolean;
  previewNoteGlow?: boolean;
  playheadStep?: number;
  hoverPoint?: GridPoint | null;
  selectionRectangle?: Rectangle | null;
  trackColor?: string;
  theme?: Partial<PianoRollTheme>;
}

export interface PianoRollOverlayStats {
  readonly drawCalls: number;
  readonly frameMs: number;
}

function fillRectangle(
  context: CanvasRenderingContext2D,
  rectangle: Rectangle,
  color: string,
): void {
  context.fillStyle = color;
  context.fillRect(rectangle.x, rectangle.y, rectangle.width, rectangle.height);
}

export function shadeHexColor(color: string, factor: number): string | null {
  const match = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(color.trim());
  if (!match) return null;
  const hex =
    match[1].length === 3
      ? match[1]
          .split("")
          .map((character) => character.repeat(2))
          .join("")
      : match[1];
  const shade = Math.max(0, Math.min(1, factor));
  const channel = (offset: number) =>
    Math.round(Number.parseInt(hex.slice(offset, offset + 2), 16) * shade)
      .toString(16)
      .padStart(2, "0");
  return `#${channel(0)}${channel(2)}${channel(4)}`;
}

function drawNote(
  context: CanvasRenderingContext2D,
  rectangle: Rectangle,
  color: string,
  borderColor: string,
  selected: boolean,
  muted: boolean,
  previewing: boolean,
  previewGlow: string,
  transition?: "slide" | "portamento",
): number {
  const x = Math.round(rectangle.x) + 0.5;
  const y = Math.round(rectangle.y) + 0.5;
  const width = Math.max(2, Math.round(rectangle.width) - 1);
  const height = Math.max(2, Math.round(rectangle.height) - 1);
  context.save();
  context.globalAlpha = muted ? 0.38 : 1;
  if (previewing) {
    context.shadowColor = previewGlow;
    context.shadowBlur = 14;
  }
  context.fillStyle = color;
  context.fillRect(x, y, width, height);
  const noteBorder = shadeHexColor(color, 0.72) ?? borderColor;
  context.strokeStyle = selected ? "#ffffff" : noteBorder;
  context.lineWidth = selected ? 1.5 : 1;
  context.strokeRect(x, y, width, height);
  context.restore();
  if (previewing) {
    context.save();
    context.globalAlpha = 0.85;
    context.strokeStyle = previewGlow;
    context.lineWidth = 2;
    context.shadowColor = previewGlow;
    context.shadowBlur = 9;
    context.strokeRect(x, y, width, height);
    context.restore();
  }
  if (transition) {
    const transitionColor = shadeHexColor(color, 0.32) ?? "rgba(4, 9, 12, 0.76)";
    context.fillStyle = transitionColor;
    context.strokeStyle = transitionColor;
    context.beginPath();
    context.moveTo(x + width - 8, y + 2);
    context.lineTo(x + width - 2, y + height / 2);
    context.lineTo(x + width - 8, y + height - 2);
    context.closePath();
    if (transition === "slide") context.fill();
    else context.stroke();
  }
  return (transition ? 3 : 2) + (previewing ? 1 : 0);
}

export function noteName(pitch: number): string {
  const names = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
  return `${names[((pitch % 12) + 12) % 12]}${Math.floor(pitch / 12) - 1}`;
}

/** Paints only frame-driven interaction state onto a transparent overlay canvas. */
export function renderPianoRollOverlayCanvas(
  context: CanvasRenderingContext2D,
  options: PianoRollOverlayOptions,
): PianoRollOverlayStats {
  const startedAt = performance.now();
  const { view } = options;
  const theme = { ...DEFAULT_PIANO_ROLL_THEME, ...options.theme };
  let drawCalls = 0;
  context.clearRect(0, 0, view.width, view.height);

  if (options.activePitches && options.activePitches.size > 0) {
    for (const pitch of options.activePitches) {
      const y = pitchToY(pitch, view);
      if (y + view.rowHeight < view.rulerHeight || y > view.height) continue;
      if (options.highlightActiveRows !== false) {
        context.fillStyle = theme.activeRow;
        context.fillRect(view.keyWidth, y, view.width - view.keyWidth, view.rowHeight);
        drawCalls += 1;
      }
      if (options.highlightActiveKeys !== false) {
        const pitchClass = ((pitch % 12) + 12) % 12;
        const keyWidth = BLACK_PITCH_CLASSES.has(pitchClass) ? view.keyWidth * 0.69 : view.keyWidth;
        context.fillStyle = "#ef9b53";
        context.fillRect(0, y, keyWidth, view.rowHeight - 1);
        drawCalls += 1;
      }
    }
  }

  if (options.previewNoteGlow !== false && options.scene && options.previewedNoteIds) {
    context.save();
    context.strokeStyle = theme.previewGlow;
    context.lineWidth = 2;
    context.shadowColor = theme.previewGlow;
    context.shadowBlur = 9;
    for (const { note, rectangle } of options.scene.notes) {
      if (!options.previewedNoteIds.has(note.id)) continue;
      context.strokeRect(
        Math.round(rectangle.x) + 0.5,
        Math.round(rectangle.y) + 0.5,
        Math.max(2, Math.round(rectangle.width) - 1),
        Math.max(2, Math.round(rectangle.height) - 1),
      );
      drawCalls += 1;
    }
    context.restore();
  }

  context.save();
  context.beginPath();
  context.rect(
    view.keyWidth,
    view.rulerHeight,
    view.width - view.keyWidth,
    view.height - view.rulerHeight,
  );
  context.clip();
  if (options.hoverPoint) {
    const hoverX = stepToX(options.hoverPoint.step, view);
    const hoverY = pitchToY(options.hoverPoint.pitch, view) + 3;
    context.globalAlpha = 0.3;
    context.fillStyle = options.trackColor ?? theme.note;
    context.fillRect(
      hoverX,
      hoverY,
      Math.max(3, options.snapStep * view.stepWidth),
      Math.max(3, view.rowHeight - 6),
    );
    context.globalAlpha = 1;
    drawCalls += 1;
  }

  if (options.selectionRectangle) {
    context.fillStyle = "rgba(255, 255, 255, 0.08)";
    context.strokeStyle = theme.selection;
    context.setLineDash([4, 3]);
    context.fillRect(
      options.selectionRectangle.x,
      options.selectionRectangle.y,
      options.selectionRectangle.width,
      options.selectionRectangle.height,
    );
    context.strokeRect(
      options.selectionRectangle.x + 0.5,
      options.selectionRectangle.y + 0.5,
      options.selectionRectangle.width,
      options.selectionRectangle.height,
    );
    context.setLineDash([]);
    drawCalls += 2;
  }
  context.restore();

  if (options.playheadStep !== undefined) {
    const x = Math.round(stepToX(options.playheadStep, view)) + 0.5;
    context.strokeStyle = theme.playhead;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, view.height);
    context.stroke();
    context.fillStyle = theme.playhead;
    context.beginPath();
    context.moveTo(x - 5, 0);
    context.lineTo(x + 5, 0);
    context.lineTo(x, 8);
    context.closePath();
    context.fill();
    drawCalls += 2;
  }

  return { drawCalls, frameMs: performance.now() - startedAt };
}

/** Paints a complete frame. Runtime is proportional to visible rows, grid lines, and notes. */
export function renderPianoRollCanvas(
  context: CanvasRenderingContext2D,
  options: CanvasRenderOptions,
): PianoRollRenderStats {
  const startedAt = performance.now();
  const { view, scene } = options;
  const theme = { ...DEFAULT_PIANO_ROLL_THEME, ...options.theme };
  let drawCalls = 0;
  context.clearRect(0, 0, view.width, view.height);
  fillRectangle(context, { x: 0, y: 0, width: view.width, height: view.height }, theme.background);
  drawCalls += 2;

  for (let pitch = scene.firstPitch; pitch >= scene.lastPitch; pitch -= 1) {
    const y = pitchToY(pitch, view);
    if (y + view.rowHeight < view.rulerHeight || y > view.height) continue;
    const pitchClass = ((pitch % 12) + 12) % 12;
    const rowColor = BLACK_PITCH_CLASSES.has(pitchClass)
      ? theme.blackKeyRow
      : pitch % 2 === 0
        ? theme.alternateRow
        : theme.background;
    fillRectangle(
      context,
      { x: view.keyWidth, y, width: view.width - view.keyWidth, height: view.rowHeight },
      rowColor,
    );
    context.fillStyle = theme.gridMinor;
    context.fillRect(view.keyWidth, Math.round(y + view.rowHeight) - 1, view.width, 1);
    drawCalls += 2;
  }

  let visualQuantum = options.snapStep;
  while (visualQuantum * view.stepWidth < 7) visualQuantum *= 2;
  const gridLines = verticalGridLines({
    startStep: scene.startStep,
    endStep: scene.endStep,
    minimumStepInterval: visualQuantum,
    stepsPerBar: options.stepsPerBar,
    beatsPerBar: options.beatsPerBar,
    mode: options.verticalGridMode ?? "limited",
    maxLines:
      options.maxVerticalGridLines ??
      Math.min(4096, Math.ceil((scene.endStep - scene.startStep) / visualQuantum) + 2),
    emphasizedBarInterval: options.emphasizedBarInterval ?? 4,
  });
  for (const line of gridLines) {
    const x = Math.round(stepToX(line.step, view));
    if (x < view.keyWidth || x > view.width) continue;
    context.fillStyle =
      options.verticalGridMode === "all-bars" && !line.emphasized
        ? theme.gridMinor
        : line.isBar
          ? theme.gridBar
          : line.isBeat
            ? theme.gridBeat
            : theme.gridMinor;
    context.fillRect(x, view.rulerHeight, line.width, view.height - view.rulerHeight);
    drawCalls += 1;
  }

  if (options.patternEndStep !== undefined && options.patternEndStep < view.totalSteps) {
    const tailX = stepToX(options.patternEndStep, view);
    if (tailX < view.width) {
      fillRectangle(
        context,
        {
          x: Math.max(view.keyWidth, tailX),
          y: view.rulerHeight,
          width: view.width - Math.max(view.keyWidth, tailX),
          height: view.height - view.rulerHeight,
        },
        theme.tail,
      );
      drawCalls += 1;
    }
  }

  if (options.highlightActiveRows !== false) {
    context.fillStyle = theme.activeRow;
    for (const pitch of options.activePitches) {
      const y = pitchToY(pitch, view);
      if (y + view.rowHeight < view.rulerHeight || y > view.height) continue;
      context.fillRect(view.keyWidth, y, view.width - view.keyWidth, view.rowHeight);
      drawCalls += 1;
    }
  }

  for (const { note, rectangle } of scene.ghostNotes) {
    context.globalAlpha = 0.46;
    context.fillStyle = note.color ?? theme.ghost;
    context.fillRect(
      rectangle.x,
      rectangle.y + 2,
      rectangle.width,
      Math.max(2, rectangle.height - 4),
    );
    context.globalAlpha = 1;
    drawCalls += 1;
  }

  for (const { note, rectangle } of scene.notes) {
    drawCalls += drawNote(
      context,
      rectangle,
      note.color ?? options.trackColor ?? theme.note,
      theme.noteBorder,
      options.selectedNoteIds.has(note.id),
      Boolean(note.muted),
      options.previewedNoteIds.has(note.id),
      theme.previewGlow,
      note.transition,
    );
    if (options.showNotePitchLabels !== false && rectangle.width >= 24 && rectangle.height >= 10) {
      const fontSize = Math.max(7, Math.min(9, Math.floor(rectangle.height * 0.46)));
      context.font = `${fontSize}px ui-monospace, SFMono-Regular, Consolas, monospace`;
      context.textAlign = "left";
      context.textBaseline = "middle";
      context.fillStyle = theme.noteLabel;
      context.globalAlpha = note.muted ? 0.45 : 1;
      context.fillText(
        options.pitchLabel(note.pitch),
        rectangle.x + 4,
        rectangle.y + rectangle.height / 2,
        rectangle.width - 8,
      );
      context.globalAlpha = 1;
      drawCalls += 1;
    }
    const velocityWidth =
      Math.max(0, Math.min(1, note.velocity)) * Math.max(0, rectangle.width - 4);
    context.globalAlpha = 0.28;
    context.fillStyle = "#ffffff";
    context.fillRect(rectangle.x + 2, rectangle.y + rectangle.height - 3, velocityWidth, 1);
    context.globalAlpha = 1;
    drawCalls += 1;
  }

  if (options.hoverPoint) {
    const hoverX = stepToX(options.hoverPoint.step, view);
    const hoverY = pitchToY(options.hoverPoint.pitch, view) + 3;
    context.globalAlpha = 0.3;
    context.fillStyle = options.trackColor ?? theme.note;
    context.fillRect(
      hoverX,
      hoverY,
      Math.max(3, options.snapStep * view.stepWidth),
      Math.max(3, view.rowHeight - 6),
    );
    context.globalAlpha = 1;
    drawCalls += 1;
  }

  if (options.selectionRectangle) {
    context.fillStyle = "rgba(255, 255, 255, 0.08)";
    context.strokeStyle = theme.selection;
    context.setLineDash([4, 3]);
    context.fillRect(
      options.selectionRectangle.x,
      options.selectionRectangle.y,
      options.selectionRectangle.width,
      options.selectionRectangle.height,
    );
    context.strokeRect(
      options.selectionRectangle.x + 0.5,
      options.selectionRectangle.y + 0.5,
      options.selectionRectangle.width,
      options.selectionRectangle.height,
    );
    context.setLineDash([]);
    drawCalls += 2;
  }

  fillRectangle(context, { x: 0, y: 0, width: view.width, height: view.rulerHeight }, theme.ruler);
  fillRectangle(
    context,
    { x: 0, y: 0, width: view.keyWidth, height: view.height },
    theme.keyboardWhite,
  );
  drawCalls += 2;

  context.font = "10px ui-monospace, SFMono-Regular, Consolas, monospace";
  context.textBaseline = "middle";
  for (const line of gridLines) {
    if (!line.isBar || (options.verticalGridMode === "all-bars" && !line.emphasized)) continue;
    const x = stepToX(line.step, view);
    if (x < view.keyWidth - 30 || x > view.width) continue;
    context.fillStyle = theme.rulerText;
    context.fillText(
      String(Math.round(line.step / options.stepsPerBar) + 1),
      x + 5,
      view.rulerHeight / 2,
    );
    drawCalls += 1;
  }

  if (options.loop?.enabled) {
    const startX = stepToX(options.loop.startStep, view);
    const endX = stepToX(options.loop.endStep, view);
    context.globalAlpha = 0.23;
    context.fillStyle = theme.loop;
    context.fillRect(startX, 0, endX - startX, view.rulerHeight);
    context.globalAlpha = 1;
    context.fillStyle = theme.loop;
    context.fillRect(startX, view.rulerHeight - 3, endX - startX, 3);
    drawCalls += 2;
  }

  for (let pitch = scene.firstPitch; pitch >= scene.lastPitch; pitch -= 1) {
    const y = pitchToY(pitch, view);
    if (y + view.rowHeight < view.rulerHeight || y > view.height) continue;
    const pitchClass = ((pitch % 12) + 12) % 12;
    const isBlack = BLACK_PITCH_CLASSES.has(pitchClass);
    const keyWidth = isBlack ? view.keyWidth * 0.69 : view.keyWidth;
    context.fillStyle =
      options.highlightActiveKeys !== false && options.activePitches.has(pitch)
        ? "#ef9b53"
        : isBlack
          ? theme.keyboardBlack
          : theme.keyboardWhite;
    context.fillRect(0, y, keyWidth, view.rowHeight - 1);
    context.fillStyle = isBlack ? "#bac5ca" : theme.keyboardText;
    context.textAlign = "right";
    context.fillText(options.pitchLabel(pitch), keyWidth - 6, y + view.rowHeight / 2);
    drawCalls += 2;
  }
  context.textAlign = "left";
  context.fillStyle = theme.gridBar;
  context.fillRect(view.keyWidth - 1, 0, 1, view.height);
  context.fillRect(0, view.rulerHeight - 1, view.width, 1);
  drawCalls += 2;

  if (options.playheadStep !== undefined) {
    const x = Math.round(stepToX(options.playheadStep, view)) + 0.5;
    context.strokeStyle = theme.playhead;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, view.height);
    context.stroke();
    context.fillStyle = theme.playhead;
    context.beginPath();
    context.moveTo(x - 5, 0);
    context.lineTo(x + 5, 0);
    context.lineTo(x, 8);
    context.closePath();
    context.fill();
    drawCalls += 2;
  }

  return {
    frameMs: performance.now() - startedAt,
    visibleNotes: scene.notes.length,
    totalNotes: scene.notes.length,
    drawCalls,
  };
}
