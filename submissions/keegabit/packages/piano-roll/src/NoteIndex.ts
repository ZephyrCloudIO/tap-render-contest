import type { PianoRollGhostNote, PianoRollNote } from "./types";

type IndexedNote = PianoRollNote | PianoRollGhostNote;

/**
 * Pitch-bucketed interval index. Construction is O(n log n); viewport and hit
 * queries avoid scanning notes on pitches that cannot possibly intersect.
 */
export class NoteIndex<T extends IndexedNote = PianoRollNote> {
  readonly size: number;
  private readonly byPitch = new Map<
    number,
    { notes: readonly T[]; maximumEnds: readonly number[] }
  >();

  constructor(notes: readonly T[]) {
    this.size = notes.length;
    const mutable = new Map<number, T[]>();
    for (const note of notes) {
      const bucket = mutable.get(note.pitch) ?? [];
      bucket.push(note);
      mutable.set(note.pitch, bucket);
    }
    for (const [pitch, bucket] of mutable) {
      bucket.sort((left, right) => left.step - right.step || left.lengthSteps - right.lengthSteps);
      const maximumEnds: number[] = [];
      let maximumEnd = Number.NEGATIVE_INFINITY;
      for (const note of bucket) {
        const infinite = "durationMode" in note && note.durationMode === "infinite";
        maximumEnd = Math.max(
          maximumEnd,
          infinite ? Number.POSITIVE_INFINITY : note.step + note.lengthSteps,
        );
        maximumEnds.push(maximumEnd);
      }
      this.byPitch.set(pitch, { notes: bucket, maximumEnds });
    }
  }

  atPitch(pitch: number): readonly T[] {
    return this.byPitch.get(pitch)?.notes ?? [];
  }

  queryPitch(pitch: number, startStep: number, endStep: number): T[] {
    const bucket = this.byPitch.get(pitch);
    if (!bucket?.notes.length) return [];
    let low = 0;
    let high = bucket.notes.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (bucket.notes[middle].step < endStep) low = middle + 1;
      else high = middle;
    }
    const result: T[] = [];
    for (let index = low - 1; index >= 0; index -= 1) {
      if (bucket.maximumEnds[index] <= startStep) break;
      const note = bucket.notes[index];
      const infinite = "durationMode" in note && note.durationMode === "infinite";
      if (!infinite && note.step + note.lengthSteps <= startStep) continue;
      result.push(note);
    }
    result.reverse();
    return result;
  }

  query(minPitch: number, maxPitch: number, startStep: number, endStep: number): T[] {
    const result: T[] = [];
    for (let pitch = minPitch; pitch <= maxPitch; pitch += 1) {
      result.push(...this.queryPitch(pitch, startStep, endStep));
    }
    return result;
  }

  hit(pitch: number, step: number, toleranceSteps = 0): T | null {
    const matches = this.queryPitch(pitch, step - toleranceSteps, step + toleranceSteps + 1e-9);
    for (let index = matches.length - 1; index >= 0; index -= 1) {
      const note = matches[index];
      const infinite = "durationMode" in note && note.durationMode === "infinite";
      const end = infinite ? note.step + toleranceSteps : note.step + note.lengthSteps;
      if (step >= note.step - toleranceSteps && step <= end + toleranceSteps) return note;
    }
    return null;
  }
}
