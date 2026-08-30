import { noteRectangle, type PianoRollView, type Rectangle, visibleRange } from "./geometry";
import type { NoteIndex } from "./NoteIndex";
import type { PianoRollGhostNote, PianoRollNote } from "./types";

export interface SceneNote<T extends PianoRollNote | PianoRollGhostNote> {
  note: T;
  rectangle: Rectangle;
}

export interface PianoRollScene {
  notes: SceneNote<PianoRollNote>[];
  ghostNotes: SceneNote<PianoRollGhostNote>[];
  firstPitch: number;
  lastPitch: number;
  startStep: number;
  endStep: number;
}

/** Produces only viewport-adjacent geometry, independent of total score size. */
export function buildPianoRollScene(
  noteIndex: NoteIndex<PianoRollNote>,
  ghostIndex: NoteIndex<PianoRollGhostNote>,
  view: PianoRollView,
  overscanPixels = 64,
): PianoRollScene {
  const range = visibleRange(view, overscanPixels);
  return {
    notes: noteIndex
      .query(range.minPitch, range.maxPitch, range.startStep, range.endStep)
      .map((note) => ({ note, rectangle: noteRectangle(note, view) })),
    ghostNotes: ghostIndex
      .query(range.minPitch, range.maxPitch, range.startStep, range.endStep)
      .map((note) => ({ note, rectangle: noteRectangle({ ...note, velocity: 1 }, view) })),
    firstPitch: range.maxPitch,
    lastPitch: range.minPitch,
    startStep: range.startStep,
    endStep: range.endStep,
  };
}
