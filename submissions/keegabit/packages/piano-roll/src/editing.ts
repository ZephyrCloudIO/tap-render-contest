import { clamp, snap } from "./geometry";
import type { PianoRollNote } from "./types";

export type PianoRollNoteDefaults = Omit<PianoRollNote, "id" | "pitch" | "step">;

/** Captures the musical values that should carry forward to the next placed note. */
export function noteDefaults(note: PianoRollNote): PianoRollNoteDefaults {
  const { id: _id, pitch: _pitch, step: _step, ...defaults } = note;
  return defaults;
}

export interface EditBounds {
  minPitch: number;
  maxPitch: number;
  totalSteps: number;
  minimumLength?: number;
}

export function normalizeNote(note: PianoRollNote, bounds: EditBounds): PianoRollNote {
  const minimumLength = bounds.minimumLength ?? 0.01;
  const pitch = Math.round(clamp(note.pitch, bounds.minPitch, bounds.maxPitch));
  const step = clamp(note.step, 0, Math.max(0, bounds.totalSteps - minimumLength));
  return {
    ...note,
    pitch,
    step,
    lengthSteps: clamp(
      note.lengthSteps,
      minimumLength,
      Math.max(minimumLength, bounds.totalSteps - step),
    ),
    velocity: clamp(note.velocity, 0, 1),
  };
}

export function createNoteAt(
  id: string,
  pitch: number,
  rawStep: number,
  lengthSteps: number,
  snapStep: number,
  bounds: EditBounds,
  defaults: Partial<PianoRollNote> = {},
): PianoRollNote {
  return normalizeNote(
    {
      id,
      pitch,
      step: snap(rawStep, snapStep, "floor"),
      lengthSteps,
      velocity: 0.8,
      ...defaults,
    },
    bounds,
  );
}

export function deleteNotes(
  notes: readonly PianoRollNote[],
  noteIds: ReadonlySet<string>,
): PianoRollNote[] {
  return notes.filter((note) => !noteIds.has(note.id));
}

export function duplicateNotes(
  notes: readonly PianoRollNote[],
  noteIds: ReadonlySet<string>,
  idFactory: () => string,
): { notes: PianoRollNote[]; duplicateIds: string[] } {
  const duplicates = notes
    .filter((note) => noteIds.has(note.id))
    .map((note) => ({ ...note, id: idFactory() }));
  return { notes: [...notes, ...duplicates], duplicateIds: duplicates.map((note) => note.id) };
}

export function moveNotes(
  notes: readonly PianoRollNote[],
  noteIds: ReadonlySet<string>,
  rawPitchDelta: number,
  rawStepDelta: number,
  snapStep: number,
  bounds: EditBounds,
): PianoRollNote[] {
  const moving = notes.filter((note) => noteIds.has(note.id));
  if (!moving.length) return [...notes];
  const minPitch = Math.min(...moving.map((note) => note.pitch));
  const maxPitch = Math.max(...moving.map((note) => note.pitch));
  const minStep = Math.min(...moving.map((note) => note.step));
  const maxEnd = Math.max(...moving.map((note) => note.step + note.lengthSteps));
  const pitchDelta = Math.round(
    clamp(rawPitchDelta, bounds.minPitch - minPitch, bounds.maxPitch - maxPitch),
  );
  const stepDelta = clamp(snap(rawStepDelta, snapStep), -minStep, bounds.totalSteps - maxEnd);
  return notes.map((note) =>
    noteIds.has(note.id)
      ? { ...note, pitch: note.pitch + pitchDelta, step: note.step + stepDelta }
      : note,
  );
}

export function resizeNote(
  notes: readonly PianoRollNote[],
  noteId: string,
  rawLength: number,
  snapStep: number,
  bounds: EditBounds,
): PianoRollNote[] {
  const minimumLength = bounds.minimumLength ?? Math.min(0.01, snapStep);
  return notes.map((note) => {
    if (note.id !== noteId) return note;
    const lengthSteps = clamp(
      snap(rawLength, snapStep),
      minimumLength,
      Math.max(minimumLength, bounds.totalSteps - note.step),
    );
    return { ...note, lengthSteps, durationMode: "finite" as const };
  });
}

export function resizeNotesByDelta(
  notes: readonly PianoRollNote[],
  noteIds: ReadonlySet<string>,
  anchorNoteId: string,
  rawDelta: number,
  snapStep: number,
  bounds: EditBounds,
): PianoRollNote[] {
  const selected = notes.filter((note) => noteIds.has(note.id));
  const anchor = selected.find((note) => note.id === anchorNoteId);
  if (!anchor || selected.length === 0) return [...notes];
  const minimumLength = bounds.minimumLength ?? 0.01;
  const targetAnchorLength =
    snapStep > 0 ? snap(anchor.lengthSteps + rawDelta, snapStep) : anchor.lengthSteps + rawDelta;
  const requestedDelta = targetAnchorLength - anchor.lengthSteps;
  const minimumDelta = minimumLength - Math.min(...selected.map((note) => note.lengthSteps));
  const maximumDelta = Math.min(
    ...selected.map((note) => bounds.totalSteps - note.step - note.lengthSteps),
  );
  const lengthDelta = clamp(requestedDelta, minimumDelta, maximumDelta);
  return notes.map((note) => {
    if (!noteIds.has(note.id)) return note;
    const nextLength = note.lengthSteps + lengthDelta;
    return {
      ...note,
      lengthSteps: nextLength <= minimumLength + 1e-9 ? minimumLength : nextLength,
      durationMode: "finite" as const,
    };
  });
}

export function updateNote(
  notes: readonly PianoRollNote[],
  noteId: string,
  patch: Partial<PianoRollNote>,
  bounds: EditBounds,
): PianoRollNote[] {
  return notes.map((note) =>
    note.id === noteId ? normalizeNote({ ...note, ...patch, id: note.id }, bounds) : note,
  );
}

export function updateNotes(
  notes: readonly PianoRollNote[],
  noteIds: ReadonlySet<string>,
  patch: Partial<PianoRollNote>,
  bounds: EditBounds,
): PianoRollNote[] {
  return notes.map((note) =>
    noteIds.has(note.id) ? normalizeNote({ ...note, ...patch, id: note.id }, bounds) : note,
  );
}

export function notesInRange(
  notes: readonly PianoRollNote[],
  minPitch: number,
  maxPitch: number,
  startStep: number,
  endStep: number,
): string[] {
  const lowPitch = Math.min(minPitch, maxPitch);
  const highPitch = Math.max(minPitch, maxPitch);
  const firstStep = Math.min(startStep, endStep);
  const lastStep = Math.max(startStep, endStep);
  return notes
    .filter(
      (note) =>
        note.pitch >= lowPitch &&
        note.pitch <= highPitch &&
        note.step < lastStep &&
        note.step + note.lengthSteps > firstStep,
    )
    .map((note) => note.id);
}
