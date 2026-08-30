import type { PianoRollNote } from "./types";

export interface DragAuditionState {
  activePitch: number | null;
}

export interface DragAuditionTransition {
  state: DragAuditionState;
  startPitch?: number;
  stopPitch?: number;
}

/**
 * Audition starts only after pointer movement proves this is a drag. Crossing
 * pitch lanes stops the old voice before starting the new one.
 */
export function transitionDragAudition(
  state: DragAuditionState,
  distancePixels: number,
  pitch: number,
  thresholdPixels = 2,
): DragAuditionTransition {
  if (distancePixels < thresholdPixels || state.activePitch === pitch) return { state };
  return {
    state: { activePitch: pitch },
    ...(state.activePitch === null ? {} : { stopPitch: state.activePitch }),
    startPitch: pitch,
  };
}

export function finishDragAudition(state: DragAuditionState): number | null {
  return state.activePitch;
}

export interface ChordPreviewTransition {
  activePitches: readonly number[];
  startPitches: readonly number[];
  stopPitches: readonly number[];
}

export function previewNotesAtStep(
  notes: readonly PianoRollNote[],
  step: number,
): readonly PianoRollNote[] {
  return notes.filter(
    (note) =>
      !note.muted &&
      step >= note.step &&
      (note.durationMode === "infinite" || step < note.step + Math.max(0, note.lengthSteps)),
  );
}

export function previewPitchesAtStep(
  notes: readonly PianoRollNote[],
  step: number,
): readonly number[] {
  const pitches = new Set<number>();
  for (const note of previewNotesAtStep(notes, step)) pitches.add(note.pitch);
  return [...pitches].sort((left, right) => left - right);
}

export function transitionChordPreview(
  activePitches: readonly number[],
  nextPitches: readonly number[],
): ChordPreviewTransition {
  const active = new Set(activePitches);
  const next = new Set(nextPitches);
  return {
    activePitches: [...next].sort((left, right) => left - right),
    stopPitches: activePitches.filter((pitch) => !next.has(pitch)),
    startPitches: nextPitches.filter((pitch) => !active.has(pitch)),
  };
}
