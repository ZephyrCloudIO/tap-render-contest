import { type Clip, type MidiNote, STEPS_PER_BAR, type Track } from "./model";

export const CHANNEL_TRIGGER_PITCH = 60;
export const CHANNEL_TRIGGER_LENGTH_STEPS = 1;

// General MIDI pitches keep the drum piano roll familiar while the rack remains pad-based.
export const DRUM_LANE_PITCHES = [36, 38, 39, 42, 46, 45, 37, 49] as const;

export function isInfiniteNote(note: MidiNote): boolean {
  return note.durationMode === "infinite";
}

export function isChannelStepNote(note: MidiNote): boolean {
  return (
    Number.isInteger(note.step) &&
    note.step >= 0 &&
    note.step < STEPS_PER_BAR &&
    note.pitch === CHANNEL_TRIGGER_PITCH &&
    isInfiniteNote(note)
  );
}

export function channelRackMode(track: Track, clip: Clip): "steps" | "piano" {
  if (track.kind === "drum") return "steps";
  if (track.synth.instrument !== "sampler") return "piano";
  return clip.notes.every(isChannelStepNote) ? "steps" : "piano";
}

export function drumLaneForPitch(pitch: number): number | null {
  const lane = DRUM_LANE_PITCHES.indexOf(pitch as (typeof DRUM_LANE_PITCHES)[number]);
  return lane >= 0 ? lane : null;
}

export function drumStepNoteId(lane: number, step: number): string {
  return `drum-note:${lane}:${step}`;
}

export function parseDrumStepNoteId(noteId: string): { lane: number; step: number } | null {
  const match = /^drum-note:(\d+):(\d+)$/.exec(noteId);
  if (!match) return null;
  return { lane: Number(match[1]), step: Number(match[2]) };
}

export function drumStepsAsMidiNotes(clip: Clip): MidiNote[] {
  return clip.drumSteps.flatMap((steps, lane) =>
    steps.flatMap((enabled, step) => {
      const pitch = DRUM_LANE_PITCHES[lane];
      if (!enabled || pitch === undefined) return [];
      return [
        {
          id: drumStepNoteId(lane, step),
          step,
          pitch,
          lengthSteps: CHANNEL_TRIGGER_LENGTH_STEPS,
          velocity: 0.82,
          durationMode: "infinite" as const,
        },
      ];
    }),
  );
}
