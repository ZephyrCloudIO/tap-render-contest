/** A minimal note shape accepted by the MIDI layout renderers. */
export interface MidiLayoutNote {
  step: number;
  pitch: number;
  lengthSteps: number;
  durationMode?: "finite" | "infinite";
}

export interface MidiLayoutOptions {
  /** The logical output width in pixels. */
  width: number;
  /** The logical output height in pixels. */
  height: number;
  /** The number of sequencer steps represented by the output width. */
  totalSteps: number;
  backgroundColor?: string;
  gridColor?: string;
  noteColor?: string;
  /** Draw this sequencer step as a playhead, if supplied. */
  playheadStep?: number;
  playheadColor?: string;
}

export interface MidiLayoutRectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MidiLayout {
  width: number;
  height: number;
  noteRectangles: MidiLayoutRectangle[];
  playheadX?: number;
}

export interface MidiLayoutVector {
  svg: string;
  dataUri: string;
}

export interface MidiLayoutImage {
  width: number;
  height: number;
  /** RGBA pixels, ready for CanvasRenderingContext2D.putImageData. */
  data: Uint8ClampedArray;
}

/** Selects the vector or raster result a host should display. */
export type MidiLayoutRenderMode = "vector" | "image";

const DEFAULT_BACKGROUND = "#171d21";
const DEFAULT_GRID = "#687983";
const DEFAULT_NOTE = "#d87a43";
const DEFAULT_PLAYHEAD = "#f4d35e";

function positiveInteger(value: number, name: string): number {
  if (!Number.isInteger(value) || value < 1) {
    throw new RangeError(`${name} must be a positive integer.`);
  }
  return value;
}

function normalizeOptions(options: MidiLayoutOptions): Required<MidiLayoutOptions> {
  return {
    width: positiveInteger(options.width, "width"),
    height: positiveInteger(options.height, "height"),
    totalSteps: positiveInteger(options.totalSteps, "totalSteps"),
    backgroundColor: options.backgroundColor ?? DEFAULT_BACKGROUND,
    gridColor: options.gridColor ?? DEFAULT_GRID,
    noteColor: options.noteColor ?? DEFAULT_NOTE,
    playheadStep: options.playheadStep ?? Number.NaN,
    playheadColor: options.playheadColor ?? DEFAULT_PLAYHEAD,
  };
}

/**
 * Converts sequencer notes into a compact, resolution-independent piano-roll layout.
 * Invalid notes are ignored so a malformed MIDI event cannot break a whole preview.
 */
export function layoutMidiNotes(
  notes: readonly MidiLayoutNote[],
  options: MidiLayoutOptions,
): MidiLayout {
  const settings = normalizeOptions(options);
  const validNotes = notes.filter(
    (note) =>
      Number.isFinite(note.step) &&
      Number.isFinite(note.pitch) &&
      Number.isFinite(note.lengthSteps),
  );
  const pitches = validNotes.map((note) => note.pitch);
  const lowestPitch = Math.min(...pitches, 60);
  const highestPitch = Math.max(...pitches, 60);
  const pitchSpan = Math.max(1, highestPitch - lowestPitch + 1);
  const verticalPadding = settings.height * 0.08;
  const pitchAreaHeight = Math.max(1, settings.height - verticalPadding * 2);
  // Preserve the familiar thicker single-note preview, then reduce note height as more
  // semitone lanes are visible so notes in a wide octave range do not overlap.
  const noteHeight = Math.max(
    1,
    Math.min(settings.height * 0.17, (pitchAreaHeight / pitchSpan) * 0.72),
  );
  const availableHeight = Math.max(0, pitchAreaHeight - noteHeight);

  const noteRectangles = validNotes.flatMap((note) => {
    const lengthSteps =
      note.durationMode === "infinite"
        ? Math.max(settings.totalSteps * 0.007, 0.36)
        : Math.max(1, note.lengthSteps);
    const x = (note.step / settings.totalSteps) * settings.width;
    const width = Math.max(3, (lengthSteps / settings.totalSteps) * settings.width);
    if (x >= settings.width || x + width <= 0) return [];
    const y =
      pitchSpan === 1
        ? (settings.height - noteHeight) / 2
        : verticalPadding + ((highestPitch - note.pitch) / (pitchSpan - 1)) * availableHeight;
    return [
      {
        x: Math.max(0, x),
        y: Math.max(0, Math.min(settings.height - noteHeight, y)),
        width: Math.min(settings.width - Math.max(0, x), width),
        height: noteHeight,
      },
    ];
  });

  const playheadX = Number.isFinite(settings.playheadStep)
    ? ((((settings.playheadStep % settings.totalSteps) + settings.totalSteps) %
        settings.totalSteps) /
        settings.totalSteps) *
      settings.width
    : undefined;

  return { width: settings.width, height: settings.height, noteRectangles, playheadX };
}

function pathForRectangles(rectangles: readonly MidiLayoutRectangle[]): string {
  return rectangles
    .map(
      ({ x, y, width, height }) =>
        `M${x.toFixed(2)} ${y.toFixed(2)}h${width.toFixed(2)}v${height.toFixed(2)}h-${width.toFixed(2)}Z`,
    )
    .join("");
}

function escapeAttribute(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

/** Returns a self-contained SVG image. All note rectangles are packed into one path. */
export function renderMidiLayoutVector(
  notes: readonly MidiLayoutNote[],
  options: MidiLayoutOptions,
): MidiLayoutVector {
  const settings = normalizeOptions(options);
  const layout = layoutMidiNotes(notes, settings);
  const verticalGrid = [0.25, 0.5, 0.75]
    .map((position) => `M${(layout.width * position).toFixed(2)} 0V${layout.height}`)
    .join("");
  const horizontalGrid = [0.25, 0.5, 0.75]
    .map((position) => `M0 ${(layout.height * position).toFixed(2)}H${layout.width}`)
    .join("");
  const notePath = pathForRectangles(layout.noteRectangles);
  const playhead =
    layout.playheadX === undefined
      ? ""
      : `<path d="M${layout.playheadX.toFixed(2)} 0V${layout.height}" stroke="${escapeAttribute(settings.playheadColor)}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${layout.width} ${layout.height}" preserveAspectRatio="none"><rect width="100%" height="100%" fill="${escapeAttribute(settings.backgroundColor)}"/><path d="${verticalGrid}${horizontalGrid}" stroke="${escapeAttribute(settings.gridColor)}" stroke-opacity=".25"/><path d="${notePath}" fill="${escapeAttribute(settings.noteColor)}"/>${playhead}</svg>`;
  return { svg, dataUri: `data:image/svg+xml,${encodeURIComponent(svg)}` };
}

interface RgbaColor {
  red: number;
  green: number;
  blue: number;
  alpha: number;
}

function parseColor(color: string): RgbaColor {
  const hex = color.trim().replace(/^#/, "");
  if (/^[\da-f]{3}$/i.test(hex)) {
    return {
      red: Number.parseInt(hex[0] + hex[0], 16),
      green: Number.parseInt(hex[1] + hex[1], 16),
      blue: Number.parseInt(hex[2] + hex[2], 16),
      alpha: 255,
    };
  }
  if (/^[\da-f]{6}$/i.test(hex)) {
    return {
      red: Number.parseInt(hex.slice(0, 2), 16),
      green: Number.parseInt(hex.slice(2, 4), 16),
      blue: Number.parseInt(hex.slice(4, 6), 16),
      alpha: 255,
    };
  }
  throw new TypeError(`Unsupported color "${color}". Use a 3- or 6-digit hex color.`);
}

function blendColor(base: RgbaColor, overlay: RgbaColor, opacity: number): RgbaColor {
  return {
    red: Math.round(base.red * (1 - opacity) + overlay.red * opacity),
    green: Math.round(base.green * (1 - opacity) + overlay.green * opacity),
    blue: Math.round(base.blue * (1 - opacity) + overlay.blue * opacity),
    alpha: 255,
  };
}

function paintRectangle(
  data: Uint8ClampedArray,
  canvasWidth: number,
  canvasHeight: number,
  rectangle: MidiLayoutRectangle,
  color: RgbaColor,
): void {
  const left = Math.max(0, Math.floor(rectangle.x));
  const top = Math.max(0, Math.floor(rectangle.y));
  const right = Math.min(canvasWidth, Math.ceil(rectangle.x + rectangle.width));
  const bottom = Math.min(canvasHeight, Math.ceil(rectangle.y + rectangle.height));
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const index = (y * canvasWidth + x) * 4;
      data[index] = color.red;
      data[index + 1] = color.green;
      data[index + 2] = color.blue;
      data[index + 3] = color.alpha;
    }
  }
}

/**
 * Returns an RGBA bitmap that can be painted into a canvas or encoded by a host app.
 * This implementation has no DOM dependency, so it also works in workers and tests.
 */
export function renderMidiLayoutImage(
  notes: readonly MidiLayoutNote[],
  options: MidiLayoutOptions,
): MidiLayoutImage {
  const settings = normalizeOptions(options);
  const layout = layoutMidiNotes(notes, settings);
  const background = parseColor(settings.backgroundColor);
  const grid = blendColor(background, parseColor(settings.gridColor), 0.25);
  const note = parseColor(settings.noteColor);
  const playhead = parseColor(settings.playheadColor);
  const data = new Uint8ClampedArray(layout.width * layout.height * 4);

  paintRectangle(
    data,
    layout.width,
    layout.height,
    { x: 0, y: 0, width: layout.width, height: layout.height },
    background,
  );
  for (const position of [0.25, 0.5, 0.75]) {
    paintRectangle(
      data,
      layout.width,
      layout.height,
      { x: layout.width * position, y: 0, width: 1, height: layout.height },
      grid,
    );
    paintRectangle(
      data,
      layout.width,
      layout.height,
      { x: 0, y: layout.height * position, width: layout.width, height: 1 },
      grid,
    );
  }
  for (const rectangle of layout.noteRectangles) {
    paintRectangle(data, layout.width, layout.height, rectangle, note);
  }
  if (layout.playheadX !== undefined) {
    paintRectangle(
      data,
      layout.width,
      layout.height,
      { x: layout.playheadX, y: 0, width: 1, height: layout.height },
      playhead,
    );
  }
  return { width: layout.width, height: layout.height, data };
}
