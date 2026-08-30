import { describe, expect, it } from "vitest";
import { NoteIndex } from "../src/NoteIndex";
import { buildPianoRollScene } from "../src/scene";
import type { PianoRollNote } from "../src/types";

function stressNotes(count: number): PianoRollNote[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `n-${index}`,
    step: (index * 7.125) % 4096,
    pitch: index % 128,
    lengthSteps: 0.125 + (index % 16) / 4,
    velocity: (index % 100) / 100,
  }));
}

describe("viewport scene generation", () => {
  it("keeps a 50,000-note score proportional to visible content", () => {
    const notes = stressNotes(50_000);
    const scene = buildPianoRollScene(new NoteIndex(notes), new NoteIndex([]), {
      width: 1200,
      height: 700,
      scrollLeft: 20_000,
      scrollTop: 1_100,
      stepWidth: 24,
      rowHeight: 22,
      keyWidth: 76,
      rulerHeight: 28,
      minPitch: 0,
      maxPitch: 127,
      totalSteps: 4096,
    });
    expect(scene.notes.length).toBeGreaterThan(0);
    expect(scene.notes.length).toBeLessThan(1_000);
  });

  it("retains exact fractional rectangle geometry", () => {
    const note: PianoRollNote = {
      id: "sentinel",
      step: 16 / 3,
      pitch: 60,
      lengthSteps: 7 / 3,
      velocity: 0.731,
    };
    const scene = buildPianoRollScene(new NoteIndex([note]), new NoteIndex([]), {
      width: 1200,
      height: 700,
      scrollLeft: 0,
      scrollTop: 1_200,
      stepWidth: 30,
      rowHeight: 24,
      keyWidth: 76,
      rulerHeight: 28,
      minPitch: 0,
      maxPitch: 127,
      totalSteps: 64,
    });
    expect(scene.notes[0].rectangle.x).toBeCloseTo(76 + (16 / 3) * 30, 8);
    expect(scene.notes[0].rectangle.width).toBeCloseTo((7 / 3) * 30, 8);
  });
});
