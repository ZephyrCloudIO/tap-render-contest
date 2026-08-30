import { describe, expect, it } from "vitest";
import {
  finishDragAudition,
  previewNotesAtStep,
  previewPitchesAtStep,
  transitionChordPreview,
  transitionDragAudition,
} from "../src/audition";

describe("drag audition lifecycle", () => {
  it("stays silent for a click or sub-threshold pointer jitter", () => {
    const idle = { activePitch: null };
    expect(transitionDragAudition(idle, 0, 60)).toEqual({ state: idle });
    expect(transitionDragAudition(idle, 1.99, 60)).toEqual({ state: idle });
    expect(finishDragAudition(idle)).toBeNull();
  });

  it("starts only after the note is dragged", () => {
    expect(transitionDragAudition({ activePitch: null }, 2, 60)).toEqual({
      state: { activePitch: 60 },
      startPitch: 60,
    });
  });

  it("releases the previous pitch before auditioning a new drag lane", () => {
    expect(transitionDragAudition({ activePitch: 60 }, 18, 61)).toEqual({
      state: { activePitch: 61 },
      stopPitch: 60,
      startPitch: 61,
    });
  });

  it("returns the active pitch that must be stopped on release", () => {
    expect(finishDragAudition({ activePitch: 64 })).toBe(64);
  });
});

describe("Alt-right chord preview", () => {
  const notes = [
    { id: "root", step: 4, pitch: 60, lengthSteps: 4, velocity: 0.8 },
    { id: "third", step: 4, pitch: 64, lengthSteps: 2, velocity: 0.7 },
    { id: "muted", step: 4, pitch: 67, lengthSteps: 8, velocity: 0.6, muted: true },
    {
      id: "pedal",
      step: 6,
      pitch: 72,
      lengthSteps: 1,
      velocity: 0.5,
      durationMode: "infinite" as const,
    },
  ];

  it("finds every unmuted MIDI pitch sounding at an exact timeline step", () => {
    expect(previewPitchesAtStep(notes, 3.999)).toEqual([]);
    expect(previewPitchesAtStep(notes, 4)).toEqual([60, 64]);
    expect(previewPitchesAtStep(notes, 6)).toEqual([60, 72]);
    expect(previewPitchesAtStep(notes, 8)).toEqual([72]);
  });

  it("returns the exact note identities used by the canvas preview glow", () => {
    expect(previewNotesAtStep(notes, 6).map((note) => note.id)).toEqual(["root", "pedal"]);
  });

  it("stops departed voices before starting newly intersected pitches", () => {
    expect(transitionChordPreview([60, 64], [60, 72])).toEqual({
      activePitches: [60, 72],
      stopPitches: [64],
      startPitches: [72],
    });
  });
});
