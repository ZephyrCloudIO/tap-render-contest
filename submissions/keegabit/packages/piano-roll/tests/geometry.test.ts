import { describe, expect, it } from "vitest";
import {
  loopSelectionRange,
  noteRectangle,
  type PianoRollView,
  pitchDeltaForShortcut,
  pitchToY,
  placePopoverNearRectangle,
  pointToGrid,
  snap,
  stepToX,
  timelineEndForNotes,
  zoomAxisForModifiers,
  zoomScrollOffset,
} from "../src/geometry";

const view: PianoRollView = {
  width: 900,
  height: 500,
  scrollLeft: 123.5,
  scrollTop: 240,
  stepWidth: 30,
  rowHeight: 24,
  keyWidth: 76,
  rulerHeight: 28,
  minPitch: 0,
  maxPitch: 127,
  totalSteps: 1024,
};

describe("continuous piano-roll geometry", () => {
  it("round-trips fractional timing without integer coercion", () => {
    const step = 16 / 3;
    const pitch = 60;
    const point = {
      x: stepToX(step, view) + 0.001,
      y: pitchToY(pitch, view) + view.rowHeight / 2,
    };
    const grid = pointToGrid(point, view);
    expect(grid?.pitch).toBe(pitch);
    expect(grid?.step).toBeCloseTo(step, 4);
  });

  it("represents fractional note start and duration exactly in pixels", () => {
    const rectangle = noteRectangle(
      { id: "fractional", step: 8.25, pitch: 64, lengthSteps: 3.75, velocity: 0.5 },
      view,
    );
    expect(rectangle.x).toBeCloseTo(76 + 8.25 * 30 - 123.5, 8);
    expect(rectangle.width).toBeCloseTo(3.75 * 30, 8);
  });

  it("supports straight, triplet, and decimal snap values stably", () => {
    expect(snap(5.49, 0.25)).toBe(5.5);
    expect(snap(5.49, 1 / 3)).toBeCloseTo(16 / 3, 8);
    expect(snap(5.49, 1 / 6, "floor")).toBeCloseTo(16 / 3, 8);
    expect(snap(5.49, 0)).toBe(5.49);
  });

  it("snaps loop selections to sixteenth notes independently of the edit grid", () => {
    expect(loopSelectionRange(3.9, 7.9, 64, 16, 4)).toEqual({
      startStep: 3,
      endStep: 8,
    });
    expect(loopSelectionRange(7.9, 3.9, 64, 16, 4)).toEqual({
      startStep: 3,
      endStep: 8,
    });
  });

  it("keeps a sixteenth-note loop inside the timeline at its final boundary", () => {
    expect(loopSelectionRange(64, 64, 64, 16, 4)).toEqual({
      startStep: 63,
      endStep: 64,
    });
  });

  it("shows two empty bars by default and keeps the padding configurable", () => {
    expect(timelineEndForNotes([], 1024, 16)).toBe(32);
    expect(
      timelineEndForNotes(
        [{ id: "note", step: 48, pitch: 60, lengthSteps: 4, velocity: 0.8 }],
        1024,
        16,
      ),
    ).toBe(96);
    expect(timelineEndForNotes([], 1024, 16, 4)).toBe(64);
  });

  it("grows at bar boundaries and respects the hard project ceiling", () => {
    const notes = [{ id: "late", step: 300, pitch: 60, lengthSteps: 4, velocity: 0.8 }];
    expect(timelineEndForNotes(notes, 1024, 16)).toBe(336);
    expect(timelineEndForNotes(notes, 340, 16)).toBe(336);
    expect(timelineEndForNotes(notes, 1024, 12)).toBe(336);
  });

  it("keeps the logical point under the cursor stable while zooming", () => {
    const pointer = 450;
    const nextScroll = zoomScrollOffset(pointer, 76, 30, 60, 123.5);
    const before = (pointer - 76 + 123.5) / 30;
    const after = (pointer - 76 + nextScroll) / 60;
    expect(after).toBeCloseTo(before, 10);
  });

  it("maps Shift to time zoom, Alt to pitch zoom, and leaves Ctrl unused", () => {
    expect(zoomAxisForModifiers({ shiftKey: true, altKey: false })).toBe("time");
    expect(zoomAxisForModifiers({ shiftKey: false, altKey: true })).toBe("pitch");
    expect(zoomAxisForModifiers({ shiftKey: false, altKey: false })).toBeNull();
  });

  it("maps transpose shortcuts to semitone and octave deltas", () => {
    expect(pitchDeltaForShortcut({ key: "ArrowUp", shiftKey: true, ctrlKey: false })).toBe(1);
    expect(pitchDeltaForShortcut({ key: "ArrowDown", shiftKey: false, ctrlKey: true })).toBe(-12);
    expect(pitchDeltaForShortcut({ key: "ArrowUp", shiftKey: false, ctrlKey: false })).toBeNull();
  });

  it("places note popovers below when possible and flips them above at the bottom edge", () => {
    expect(
      placePopoverNearRectangle(
        { x: 120, y: 100, width: 80, height: 20 },
        { width: 800, height: 600 },
        { width: 360, height: 220 },
      ),
    ).toEqual({ x: 120, y: 128 });
    expect(
      placePopoverNearRectangle(
        { x: 700, y: 560, width: 80, height: 20 },
        { width: 800, height: 600 },
        { width: 360, height: 220 },
      ),
    ).toEqual({ x: 432, y: 332 });
  });
});
