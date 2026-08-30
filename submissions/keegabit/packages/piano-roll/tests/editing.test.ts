import { describe, expect, it } from "vitest";
import {
  createNoteAt,
  deleteNotes,
  duplicateNotes,
  moveNotes,
  noteDefaults,
  notesInRange,
  resizeNote,
  resizeNotesByDelta,
  updateNote,
  updateNotes,
} from "../src/editing";
import type { PianoRollNote } from "../src/types";

const bounds = { minPitch: 0, maxPitch: 127, totalSteps: 64, minimumLength: 0.01 };
const notes: PianoRollNote[] = [
  { id: "a", step: 1.25, pitch: 60, lengthSteps: 2.5, velocity: 0.7 },
  { id: "b", step: 4, pitch: 64, lengthSteps: 4, velocity: 0.8, transition: "slide" },
  { id: "c", step: 62, pitch: 127, lengthSteps: 2, velocity: 1 },
];

describe("piano-roll editing", () => {
  it("carries all non-positional values from the last placed note", () => {
    expect(
      noteDefaults({
        id: "remember-me",
        pitch: 72,
        step: 12,
        lengthSteps: 3.5,
        velocity: 0.42,
        transition: "slide",
        pan: -0.25,
        color: "#5bc0be",
      }),
    ).toEqual({
      lengthSteps: 3.5,
      velocity: 0.42,
      transition: "slide",
      pan: -0.25,
      color: "#5bc0be",
    });
  });
  it("creates backward-compatible notes on fractional snap lines", () => {
    const note = createNoteAt("new", 60, 5.49, 1, 1 / 3, bounds);
    expect(note).toMatchObject({ id: "new", pitch: 60, velocity: 0.8 });
    expect(note.step).toBeCloseTo(16 / 3, 8);
  });

  it("can reposition a newly created note before its create transaction commits", () => {
    const created = createNoteAt("new", 60, 5.1, 1, 0.25, bounds);
    const preview = moveNotes([created], new Set([created.id]), 3, 2.7, 0.25, bounds);
    expect(preview[0]).toMatchObject({ id: "new", pitch: 63, step: 7.75 });
  });

  it("moves a selection as a rigid group and clamps the group at score bounds", () => {
    const moved = moveNotes(notes, new Set(["b", "c"]), 12, 20, 0.25, bounds);
    const b = moved.find((note) => note.id === "b");
    const c = moved.find((note) => note.id === "c");
    expect(b).toBeDefined();
    expect(c).toBeDefined();
    if (!b || !c) throw new Error("Moved notes are missing.");
    expect(c.pitch).toBe(127);
    expect(c.step + c.lengthSteps).toBe(64);
    expect(c.pitch - b.pitch).toBe(63);
    expect(c.step - b.step).toBe(58);
  });

  it("resizes precisely and converts infinite notes back to finite", () => {
    const source = [{ ...notes[0], durationMode: "infinite" as const }];
    const resized = resizeNote(source, "a", 7 / 3, 1 / 3, bounds)[0];
    expect(resized.lengthSteps).toBeCloseTo(7 / 3, 8);
    expect(resized.durationMode).toBe("finite");
  });

  it("resizes a selection by one shared delta and stops at its shortest note", () => {
    const source: PianoRollNote[] = [
      { id: "short", step: 1, pitch: 60, lengthSteps: 0.5, velocity: 0.8 },
      { id: "long", step: 4, pitch: 64, lengthSteps: 2, velocity: 0.8 },
    ];
    const ids = new Set(["short", "long"]);
    const smaller = resizeNotesByDelta(source, ids, "long", -4, 0.25, bounds);
    expect(smaller.map((note) => note.lengthSteps)).toEqual([0.01, 1.51]);
    const larger = resizeNotesByDelta(source, ids, "long", 1, 0.25, bounds);
    expect(larger.map((note) => note.lengthSteps)).toEqual([1.5, 3]);
  });

  it("selects notes by interval intersection rather than start cell", () => {
    expect(notesInRange(notes, 59, 61, 3.5, 4)).toEqual(["a"]);
  });

  it("deletes only requested notes", () => {
    expect(deleteNotes(notes, new Set(["b"])).map((note) => note.id)).toEqual(["a", "c"]);
  });

  it("duplicates selected notes with fresh ids while preserving their properties", () => {
    const duplicated = duplicateNotes(
      notes,
      new Set(["a", "b"]),
      (() => {
        let nextId = 0;
        return () => `copy-${nextId++}`;
      })(),
    );
    expect(duplicated.duplicateIds).toEqual(["copy-0", "copy-1"]);
    expect(duplicated.notes).toHaveLength(5);
    expect(duplicated.notes.at(-2)).toMatchObject({
      id: "copy-0",
      step: notes[0].step,
      pitch: notes[0].pitch,
    });
    expect(duplicated.notes.at(-2)?.transition).toBeUndefined();
    expect(duplicated.notes.at(-1)).toMatchObject({
      id: "copy-1",
      step: notes[1].step,
      pitch: notes[1].pitch,
      transition: "slide",
    });
  });

  it("updates optional future properties without changing legacy fields", () => {
    const updated = updateNote(notes, "a", { pan: -0.35, muted: true, finePitch: 12.5 }, bounds)[0];
    expect(updated).toMatchObject({
      id: "a",
      step: 1.25,
      pitch: 60,
      lengthSteps: 2.5,
      velocity: 0.7,
      pan: -0.35,
      muted: true,
      finePitch: 12.5,
    });
  });

  it("applies a property patch to every targeted note and leaves the rest intact", () => {
    const updated = updateNotes(notes, new Set(["a", "b"]), { velocity: 0.25, pan: -0.5 }, bounds);
    expect(updated[0]).toMatchObject({ id: "a", velocity: 0.25, pan: -0.5 });
    expect(updated[1]).toMatchObject({ id: "b", velocity: 0.25, pan: -0.5 });
    expect(updated[2]).toBe(notes[2]);
  });
});
