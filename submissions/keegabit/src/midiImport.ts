import { Midi } from "@tonejs/midi";
import { MAX_BARS, type MidiNote, STEPS_PER_BAR } from "./model";

export interface ImportedMidiPattern {
  name: string;
  notes: Omit<MidiNote, "id">[];
  lengthBars: number;
  sourceTrackCount: number;
  bpm?: number;
}

function patternName(fileName: string, midiName: string): string {
  const withoutExtension = fileName.replace(/\.(mid|midi)$/iu, "").trim();
  return midiName.trim() || withoutExtension || "Imported MIDI";
}

export function isMidiFile(file: File): boolean {
  return (
    /\.(mid|midi)$/iu.test(file.name) ||
    ["audio/midi", "audio/x-midi", "application/midi", "application/x-midi"].includes(file.type)
  );
}

export function parseMidiPattern(
  data: ArrayBuffer | Uint8Array,
  fileName = "Imported MIDI.mid",
): ImportedMidiPattern {
  const midi = new Midi(data);
  const ticksPerStep = midi.header.ppq / 4;
  if (!Number.isFinite(ticksPerStep) || ticksPerStep <= 0) {
    throw new Error("This MIDI file has invalid timing information.");
  }

  const sourceTracks = midi.tracks.filter((track) => track.notes.length > 0);
  const notes = sourceTracks
    .flatMap((track) =>
      track.notes.map((note) => ({
        step: Math.max(0, note.ticks / ticksPerStep),
        pitch: note.midi,
        lengthSteps: Math.max(0.01, note.durationTicks / ticksPerStep),
        velocity: Math.max(0.01, Math.min(1, note.velocity)),
      })),
    )
    .sort((left, right) => left.step - right.step || left.pitch - right.pitch);

  if (notes.length === 0) {
    throw new Error(
      "No MIDI note events were found. Export the score from FL Studio's Piano roll, or prepare the project for MIDI export first.",
    );
  }

  const durationSteps = Math.max(...notes.map((note) => note.step + note.lengthSteps));
  const lengthBars = Math.max(1, Math.ceil(durationSteps / STEPS_PER_BAR));
  if (lengthBars > MAX_BARS) {
    throw new Error(
      `This MIDI is ${lengthBars} bars long; Gridline currently supports ${MAX_BARS}.`,
    );
  }

  return {
    name: patternName(fileName, midi.name),
    notes,
    lengthBars,
    sourceTrackCount: sourceTracks.length,
    bpm: midi.header.tempos[0]?.bpm,
  };
}
