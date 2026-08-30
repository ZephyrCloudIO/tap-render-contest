import { describe, expect, it } from "vitest";
import type { PianoRollView, Rectangle } from "../src/geometry";
import {
  renderPianoRollCanvas,
  renderPianoRollOverlayCanvas,
  shadeHexColor,
} from "../src/renderCanvas";
import type { PianoRollScene } from "../src/scene";
import { DEFAULT_PIANO_ROLL_THEME, type PianoRollNote } from "../src/types";

interface RecordedFill {
  color: string;
  rectangle: Rectangle;
}

interface RecordedText {
  text: string;
  x: number;
}

function recordingContext(): {
  context: CanvasRenderingContext2D;
  fills: RecordedFill[];
  texts: RecordedText[];
} {
  const fills: RecordedFill[] = [];
  const texts: RecordedText[] = [];
  const state: Record<PropertyKey, unknown> = { fillStyle: "#000000" };
  const context = new Proxy(state, {
    get(target, property) {
      if (property === "fillRect") {
        return (x: number, y: number, width: number, height: number) =>
          fills.push({
            color: String(target.fillStyle),
            rectangle: { x, y, width, height },
          });
      }
      if (property === "fillText") {
        return (text: string, x: number) => texts.push({ text, x });
      }
      if (property in target) return target[property];
      return () => undefined;
    },
    set(target, property, value) {
      target[property] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { context, fills, texts };
}

const view: PianoRollView = {
  width: 600,
  height: 180,
  scrollLeft: 0,
  scrollTop: 0,
  stepWidth: 28,
  rowHeight: 24,
  keyWidth: 76,
  rulerHeight: 28,
  minPitch: 60,
  maxPitch: 60,
  totalSteps: 16,
};

const note: PianoRollNote = {
  id: "middle-c",
  step: 1,
  pitch: 60,
  lengthSteps: 2,
  velocity: 0.8,
};

const scene: PianoRollScene = {
  notes: [{ note, rectangle: { x: 104, y: 30, width: 56, height: 20 } }],
  ghostNotes: [],
  firstPitch: 60,
  lastPitch: 60,
  startStep: 0,
  endStep: 16,
};

function render(
  context: CanvasRenderingContext2D,
  overrides: Partial<Parameters<typeof renderPianoRollCanvas>[1]> = {},
): void {
  renderPianoRollCanvas(context, {
    scene,
    view,
    stepsPerBar: 16,
    beatsPerBar: 4,
    snapStep: 1,
    selectedNoteIds: new Set(),
    activePitches: new Set([60]),
    previewedNoteIds: new Set(),
    pitchLabel: () => "C4",
    ...overrides,
  });
}

describe("configurable canvas visualizations", () => {
  it("derives note borders and transition icons from each note's own color", () => {
    expect(shadeHexColor("#5bc0be", 0.72)).toBe("#428a89");
    expect(shadeHexColor("#5bc0be", 0.32)).toBe("#1d3d3d");
  });

  it("keeps active notes and the playhead on the lightweight overlay", () => {
    const rendered = recordingContext();
    const stats = renderPianoRollOverlayCanvas(rendered.context, {
      view,
      scene,
      snapStep: 1 / 16,
      activePitches: new Set([60]),
      previewedNoteIds: new Set([note.id]),
      playheadStep: 1.125,
    });

    expect(stats.drawCalls).toBe(5);
    expect(rendered.fills).toContainEqual({
      color: DEFAULT_PIANO_ROLL_THEME.activeRow,
      rectangle: { x: 76, y: 28, width: 524, height: 24 },
    });
  });
  it("draws subtle pitch labels inside sufficiently wide visible notes", () => {
    const enabled = recordingContext();
    render(enabled.context);
    expect(enabled.texts).toContainEqual({ text: "C4", x: 108 });

    const disabled = recordingContext();
    render(disabled.context, { showNotePitchLabels: false });
    expect(disabled.texts).not.toContainEqual({ text: "C4", x: 108 });
  });

  it("draws active pitch rows in one canvas fill and honors the feature switch", () => {
    const enabled = recordingContext();
    render(enabled.context);
    expect(enabled.fills).toContainEqual({
      color: DEFAULT_PIANO_ROLL_THEME.activeRow,
      rectangle: { x: 76, y: 28, width: 524, height: 24 },
    });

    const disabled = recordingContext();
    render(disabled.context, { highlightActiveRows: false });
    expect(disabled.fills.some((fill) => fill.color === DEFAULT_PIANO_ROLL_THEME.activeRow)).toBe(
      false,
    );
  });
});
