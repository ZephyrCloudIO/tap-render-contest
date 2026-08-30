export type PianoRollTool = "draw" | "select" | "erase";
export type PianoRollTransition = "slide" | "portamento";
export type PianoRollDurationMode = "finite" | "infinite";
export type PianoRollVerticalGridMode = "limited" | "all-bars";

/**
 * The editor deliberately uses Gridline's existing step-based names. Existing
 * MidiNote objects can be passed directly without migration. Step values are
 * continuous numbers: the piano roll never rounds fractional MIDI timing.
 */
export interface PianoRollNote {
  id: string;
  step: number;
  pitch: number;
  lengthSteps: number;
  velocity: number;
  durationMode?: PianoRollDurationMode;
  transition?: PianoRollTransition;
  color?: string;
  muted?: boolean;
  pan?: number;
  release?: number;
  finePitch?: number;
  modX?: number;
  modY?: number;
  colorGroup?: number;
  groupId?: string;
}

export interface PianoRollGhostNote
  extends Pick<PianoRollNote, "id" | "step" | "pitch" | "lengthSteps"> {
  color?: string;
  sourceId?: string;
  editable?: boolean;
}

export interface PianoRollLoop {
  enabled: boolean;
  startStep: number;
  endStep: number;
}

export type PianoRollChangeReason =
  | "create"
  | "duplicate"
  | "delete"
  | "move"
  | "resize"
  | "property";

export interface PianoRollChange {
  reason: PianoRollChangeReason;
  affectedNoteIds: readonly string[];
}

export interface PianoRollRenderStats {
  frameMs: number;
  visibleNotes: number;
  totalNotes: number;
  drawCalls: number;
}

export interface PianoRollVisualOptions {
  notePitchLabels: boolean;
  activeRowHighlights: boolean;
  activeKeyHighlights: boolean;
  previewPlayhead: boolean;
  previewNoteGlow: boolean;
}

export const DEFAULT_PIANO_ROLL_VISUAL_OPTIONS: PianoRollVisualOptions = {
  notePitchLabels: true,
  activeRowHighlights: true,
  activeKeyHighlights: true,
  previewPlayhead: true,
  previewNoteGlow: true,
};

export interface PianoRollTheme {
  background: string;
  alternateRow: string;
  blackKeyRow: string;
  gridMinor: string;
  gridBeat: string;
  gridBar: string;
  ruler: string;
  rulerText: string;
  keyboardWhite: string;
  keyboardBlack: string;
  keyboardText: string;
  note: string;
  noteBorder: string;
  selection: string;
  ghost: string;
  playhead: string;
  previewGlow: string;
  activeRow: string;
  noteLabel: string;
  loop: string;
  tail: string;
}

export const DEFAULT_PIANO_ROLL_THEME: PianoRollTheme = {
  background: "#172027",
  alternateRow: "#19242b",
  blackKeyRow: "#111a20",
  gridMinor: "#24333c",
  gridBeat: "#354650",
  gridBar: "#5f717b",
  ruler: "#232e35",
  rulerText: "#aebbc2",
  keyboardWhite: "#dce3e7",
  keyboardBlack: "#202a31",
  keyboardText: "#263139",
  note: "#d67d42",
  noteBorder: "#f0aa72",
  selection: "#f8fafc",
  ghost: "#6c7c85",
  playhead: "#f4d35e",
  previewGlow: "#ffd166",
  activeRow: "rgba(239, 155, 83, 0.09)",
  noteLabel: "rgba(255, 255, 255, 0.62)",
  loop: "#69d2c5",
  tail: "rgba(4, 8, 11, 0.38)",
};
