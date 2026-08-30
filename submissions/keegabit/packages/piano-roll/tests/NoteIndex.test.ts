import { describe, expect, it } from "vitest";
import { NoteIndex } from "../src/NoteIndex";
import type { PianoRollNote } from "../src/types";

const notes: PianoRollNote[] = [
  { id: "long", step: 0, pitch: 60, lengthSteps: 10_000, velocity: 1 },
  { id: "fraction", step: 8.25, pitch: 60, lengthSteps: 0.5, velocity: 1 },
  { id: "other-pitch", step: 8, pitch: 61, lengthSteps: 4, velocity: 1 },
  { id: "later", step: 20, pitch: 60, lengthSteps: 2, velocity: 1 },
  {
    id: "infinite",
    step: 24,
    pitch: 62,
    lengthSteps: 1,
    velocity: 1,
    durationMode: "infinite",
  },
];

describe("NoteIndex", () => {
  it("finds intersecting notes without scanning unrelated pitches", () => {
    const index = new NoteIndex(notes);
    expect(index.query(60, 60, 8, 9).map((note) => note.id)).toEqual(["long", "fraction"]);
  });

  it("does not lose notes whose duration exceeds the visible timeline", () => {
    const index = new NoteIndex(notes);
    expect(index.queryPitch(60, 9_000, 9_001).map((note) => note.id)).toEqual(["long"]);
  });

  it("keeps infinite-duration notes indexed at every later timeline step", () => {
    const index = new NoteIndex(notes);
    expect(index.queryPitch(62, 9_000, 9_001).map((note) => note.id)).toEqual(["infinite"]);
  });

  it("returns the topmost exact fractional hit", () => {
    const index = new NoteIndex(notes);
    expect(index.hit(60, 8.4)?.id).toBe("fraction");
    expect(index.hit(61, 9)?.id).toBe("other-pitch");
  });
});
