import type { MidiLayoutNote } from "@tap-daw/midi-layout-preview";

export type PlaylistClipKind = "pattern" | "audio" | "automation";
export type PlaylistTool = "draw" | "paint" | "select" | "erase" | "mute" | "slice" | "slip";
export type PlaylistResizeEdge = "left" | "right";

export interface PlaylistAutomationPoint {
  offsetBars: number;
  /** Normalized parameter value from 0 to 1. */
  value: number;
  curve?: number;
}

export interface PlaylistClip {
  id: string;
  kind: PlaylistClipKind;
  sourceId?: string;
  name: string;
  startBar: number;
  lengthBars: number;
  lane: number;
  color?: string;
  muted?: boolean;
  locked?: boolean;
  gain?: number;
  /** Source position removed from the left edge, in source bars. */
  offsetBars?: number;
  sourceLengthBars?: number;
  /** For audio clips, the ratio between arranged length and source length. */
  timeStretch?: number;
  /** Audio-only: resize the instance by stretching the complete source. */
  stretch?: boolean;
  /** Pattern preview density, audio waveform peaks, or automation values. */
  preview?: readonly number[];
  /** Editable automation geometry for automation clips. */
  automationPoints?: readonly PlaylistAutomationPoint[];
  /** Piano-roll notes used to render a compact MIDI layout inside pattern clips. */
  midiNotes?: readonly MidiLayoutNote[];
}

export interface PlaylistTrack {
  id: string;
  name: string;
  color: string;
  height?: number;
  muted?: boolean;
  solo?: boolean;
  locked?: boolean;
}

export interface PlaylistLoop {
  enabled: boolean;
  startBar: number;
  endBar: number;
}

export interface PlaylistMarker {
  id: string;
  bar: number;
  label: string;
  color?: string;
}

export type PlaylistChangeReason =
  | "create"
  | "delete"
  | "move"
  | "resize"
  | "mute"
  | "slice"
  | "slip"
  | "duplicate";

export interface PlaylistChange {
  reason: PlaylistChangeReason;
  affectedClipIds: readonly string[];
}

export interface PlaylistRenderStats {
  frameMs: number;
  visibleClips: number;
  totalClips: number;
  drawCalls: number;
}

export interface PlaylistVisualOptions {
  clipLabels: boolean;
  waveforms: boolean;
  automationCurves: boolean;
  laneLabels: boolean;
  playhead: boolean;
  loopRegion: boolean;
  markers: boolean;
}

export const DEFAULT_PLAYLIST_VISUAL_OPTIONS: PlaylistVisualOptions = {
  clipLabels: true,
  waveforms: true,
  automationCurves: true,
  laneLabels: true,
  playhead: true,
  loopRegion: true,
  markers: true,
};

export interface PlaylistTheme {
  background: string;
  alternateLane: string;
  laneDivider: string;
  gridMinor: string;
  gridBeat: string;
  gridBar: string;
  barGroup: string;
  barGroupAlternate: string;
  ruler: string;
  rulerText: string;
  header: string;
  headerText: string;
  clipBorder: string;
  selection: string;
  playhead: string;
  loop: string;
  marker: string;
  hover: string;
  preview: string;
  slicePreview: string;
  muted: string;
  automation: string;
}

export const DEFAULT_PLAYLIST_THEME: PlaylistTheme = {
  background: "#111a1f",
  alternateLane: "#162229",
  laneDivider: "#2c3b43",
  gridMinor: "#22323a",
  gridBeat: "#354953",
  gridBar: "#3b4b54",
  barGroup: "rgba(255, 255, 255, 0.03)",
  barGroupAlternate: "rgba(0, 0, 0, 0.10)",
  ruler: "#202d34",
  rulerText: "#b1c0c7",
  header: "#1c282e",
  headerText: "#aebdc4",
  clipBorder: "rgba(255,255,255,0.44)",
  selection: "#f7fbff",
  playhead: "#f4d35e",
  loop: "#69d2c5",
  marker: "#d98b52",
  hover: "rgba(255,255,255,0.10)",
  preview: "#78dbca",
  slicePreview: "#f6a85f",
  muted: "rgba(7, 11, 14, 0.48)",
  automation: "#f08bb2",
};

export const DEFAULT_PLAYLIST_TRACKS: readonly PlaylistTrack[] = Array.from(
  { length: 16 },
  (_, lane) => ({
    id: `track-${lane + 1}`,
    name: `Track ${lane + 1}`,
    color: "#4c565c",
  }),
);
