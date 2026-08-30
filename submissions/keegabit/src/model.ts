import { DEFAULT_SAMPLER_SETTINGS, type SamplerSettings } from "@tap-daw/sampler/settings";
import { migrateLegacyBusCompressorParameters } from "@tap-daw/vst-bus-compressor/parameters";
import { DEFAULT_DELAY_PARAMETERS, normalizeDelayParameters } from "@tap-daw/vst-delay/parameters";
import { DEFAULT_FRACTURE_PARAMETERS } from "@tap-daw/vst-fracture/parameters";
import { DEFAULT_LP_PARAMETERS, normalizeLpParameters } from "@tap-daw/vst-lp/parameters";
import { normalizeReverbParameters } from "@tap-daw/vst-reverb/parameters";
import type { SirenInstrumentState } from "@tap-daw/vst-siren/host";
import { SIREN_STATE_SCHEMA_VERSION, SIREN_WAM_PARAMETERS } from "@tap-daw/vst-siren/parameters";
import { normalizeTapeMachineParameters } from "@tap-daw/vst-tape-machine/parameters";
import { defaultWeblerState, normalizeWeblerState } from "@tap-daw/vst-webler/state";
import type { UserPluginPreset } from "./presets";

export const STEPS_PER_BAR = 16;
// A full-length imported MIDI can be up to 256 bars. This also defines the
// arrangement, clip, and loop bounds throughout the editor.
export const MAX_BARS = 256;
export const DRUM_LANES = 8;
export const DAW_PROJECT_SCHEMA_VERSION = 1;

export type TrackKind = "drum" | "synth";
export type Waveform = OscillatorType;
export type SynthInstrumentType =
  | "monolite"
  | "gridline-simple-synth"
  | "webler"
  | "siren"
  | "sampler";

export interface WeblerSettings {
  parameters: Record<string, number>;
  presetId?: string;
}

export interface SynthSettings {
  instrument: SynthInstrumentType;
  waveform: Waveform;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  cutoff: number;
  resonance: number;
  gain: number;
  portamentoTime?: number;
  sampler?: SamplerSettings;
  webler?: WeblerSettings;
  siren?: SirenInstrumentState;
}

export interface DrumPad {
  id: string;
  name: string;
  sampleId?: string;
  sampleName?: string;
  volume: number;
}

export interface MidiNote {
  id: string;
  step: number;
  pitch: number;
  lengthSteps: number;
  velocity: number;
  durationMode?: "finite" | "infinite";
  transition?: "slide" | "portamento";
  muted?: boolean;
  pan?: number;
  release?: number;
  finePitch?: number;
  modX?: number;
  modY?: number;
  colorGroup?: number;
  groupId?: string;
  color?: string;
}

export type AudioPluginType =
  | "tape-machine"
  | "fracture"
  | "filter"
  | "compressor"
  | "delay"
  | "reverb";

export interface PluginInstance {
  id: string;
  pluginType: AudioPluginType;
  name: string;
  enabled: boolean;
  parameters: Record<string, number>;
}

export interface MixerSend {
  destinationId: string;
  /** A zero-level send carries a sidechain signal without adding audible output. */
  level: number;
  sidechain: boolean;
}

export interface MixerChannel {
  id: string;
  name: string;
  color: string;
  volume: number;
  pan: number;
  stereoSeparation: number;
  masterSendEnabled: boolean;
  sends: MixerSend[];
  muted: boolean;
  solo: boolean;
  inserts: PluginInstance[];
}

export interface MidiClipboardNote {
  relativeStep: number;
  pitch: number;
  lengthSteps: number;
  velocity: number;
  durationMode?: "finite" | "infinite";
  transition?: "slide" | "portamento";
  muted?: boolean;
  pan?: number;
  release?: number;
  finePitch?: number;
  modX?: number;
  modY?: number;
  colorGroup?: number;
  groupId?: string;
  color?: string;
}

export interface MidiClipboardPayload {
  format: "gridline-midi-v1";
  notes: MidiClipboardNote[];
}

export interface Clip {
  id: string;
  name: string;
  startBar: number;
  lengthBars: number;
  drumSteps: boolean[][];
  notes: MidiNote[];
}

export interface PatternGroup {
  id: string;
  name: string;
  color: string;
  lengthBars: number;
  clipIds: Record<string, string>;
}

export interface PlaylistItem {
  id: string;
  patternId: string;
  startBar: number;
  lengthBars: number;
  lane: number;
  muted?: boolean;
  offsetBars?: number;
}

export interface PlaylistAudioItem {
  id: string;
  sampleId: string;
  name: string;
  startBar: number;
  lengthBars: number;
  lane: number;
  gain: number;
  muted?: boolean;
  offsetBars?: number;
  sourceLengthBars?: number;
  timeStretch?: number;
  stretch?: boolean;
}

export type AutomationTarget =
  | {
      kind: "transport";
      parameterId: "bpm";
    }
  | {
      kind: "instrument";
      trackId: string;
      pluginId: string;
      parameterId: string;
    }
  | {
      kind: "insert";
      channelId: string;
      instanceId: string;
      pluginId: string;
      parameterId: string;
    };

export interface AutomationPoint {
  /** Position within the clip, measured in bars. */
  offsetBars: number;
  /** Raw (non-normalized) WAM parameter value. */
  value: number;
  /** Curvature of the segment leading to the next point, from -1 to 1. */
  curve?: number;
}

export interface PlaylistAutomationItem {
  id: string;
  name: string;
  startBar: number;
  lengthBars: number;
  lane: number;
  muted?: boolean;
  target: AutomationTarget;
  parameter: {
    label: string;
    minValue: number;
    maxValue: number;
    defaultValue: number;
  };
  points: AutomationPoint[];
}

export interface PlaylistTrackLayout {
  id: string;
  name: string;
  color: string;
  height?: number;
  muted?: boolean;
  solo?: boolean;
  locked?: boolean;
}

export interface AudioAsset {
  id: string;
  name: string;
  type: string;
  folderId?: string;
  size?: number;
  createdAt?: number;
}

export interface SampleFolder {
  id: string;
  name: string;
  parentId?: string;
  createdAt: number;
}

export interface Track {
  id: string;
  mixerChannelId: string;
  name: string;
  kind: TrackKind;
  color: string;
  volume: number;
  pan: number;
  muted: boolean;
  solo: boolean;
  armed?: boolean;
  clips: Clip[];
  pads: DrumPad[];
  synth: SynthSettings;
  sampleId?: string;
  sampleName?: string;
}

export interface DawProject {
  id: string;
  name: string;
  bpm: number;
  swing: number;
  metronomeEnabled?: boolean;
  loopEnabled: boolean;
  loopStart: number;
  loopEnd: number;
  tracks: Track[];
  patterns: PatternGroup[];
  playlistItems: PlaylistItem[];
  playlistAudioItems: PlaylistAudioItem[];
  playlistAutomationItems: PlaylistAutomationItem[];
  playlistTracks?: PlaylistTrackLayout[];
  mixerChannels: MixerChannel[];
  masterChannel: MixerChannel;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectLibrary {
  schemaVersion?: number;
  activeProjectId: string;
  projects: DawProject[];
  samples: AudioAsset[];
  sampleFolders: SampleFolder[];
  /** User-created plugin presets. Kept in the journaled library so save/delete can be undone. */
  userPresets?: UserPluginPreset[];
  assistantCommandIds?: string[];
  /** Append-only intent journal shared by GUI, keyboard, and assistant actions. */
  actionLog?: GridlineActionEvent[];
  /** Reversible action ids. Undo and redo append new events instead of rewriting history. */
  undoStack?: string[];
  redoStack?: string[];
  /** Ephemeral shared transport observation; excluded from undo and the hash journal. */
  runtime?: GridlineRuntimeState;
}

export interface GridlineRuntimeState {
  projectId: string;
  playing: boolean;
  recording: boolean;
  playbackMode: "pattern" | "song";
  positionStep: number;
  songLengthSteps: number;
  updatedAt: number;
}

export type GridlineActionActor = "human" | "assistant" | "system";

export type GridlinePatchValue =
  | null
  | boolean
  | number
  | string
  | GridlinePatchValue[]
  | { [key: string]: GridlinePatchValue };

export interface GridlinePatchOperation {
  op: "add" | "remove" | "replace";
  path: string;
  value?: GridlinePatchValue;
}

export interface GridlineActionEvent {
  id: string;
  sequence: number;
  timestamp: number;
  actor: GridlineActionActor;
  origin: "gui" | "keyboard" | "ai-platform" | "history" | "system";
  intent: string;
  summary: string;
  projectId: string | null;
  reversible: boolean;
  forward: GridlinePatchOperation[];
  inverse: GridlinePatchOperation[];
  undoOf?: string;
  redoOf?: string;
  previousHash: string | null;
  hash: string;
}

// Increment whenever normalizeLibrary gains a new persisted-data migration.
export const PROJECT_LIBRARY_SCHEMA_VERSION = 3;

const TRACK_COLORS = ["#ef8354", "#5bc0be", "#8d86c9", "#f4d35e", "#4ecdc4", "#ff6b6b"];
const DEFAULT_PLAYLIST_TRACK_COLOR = "#4c565c";
const PAD_NAMES = ["Kick", "Snare", "Clap", "Closed hat", "Open hat", "Low tom", "Rim", "Crash"];
const DEFAULT_SIREN_PARAMETERS = Object.fromEntries(
  SIREN_WAM_PARAMETERS.map((parameter) => [parameter.id, parameter.defaultValue]),
);

export function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

export function createClip(_kind: TrackKind, startBar = 0, name = "Pattern 1"): Clip {
  return {
    id: makeId("clip"),
    name,
    startBar,
    lengthBars: 1,
    drumSteps: Array.from({ length: DRUM_LANES }, () =>
      Array.from({ length: STEPS_PER_BAR }, () => false),
    ),
    notes: [],
  };
}

export function createTrack(kind: TrackKind, index: number, name?: string): Track {
  const isDrum = kind === "drum";
  const trackId = makeId("track");
  const clip = createClip(kind, 0, isDrum ? "Beat 1" : "Phrase 1");
  if (isDrum) {
    [0, 4, 8, 12].forEach((step) => {
      clip.drumSteps[0][step] = true;
    });
    [4, 12].forEach((step) => {
      clip.drumSteps[1][step] = true;
    });
    [2, 6, 10, 14].forEach((step) => {
      clip.drumSteps[3][step] = true;
    });
  }

  const webler = defaultWeblerState();
  return {
    id: trackId,
    mixerChannelId: "master",
    name: name ?? (isDrum ? "Drums" : `Synth ${index}`),
    kind,
    color: TRACK_COLORS[index % TRACK_COLORS.length],
    volume: 0.8,
    pan: 0,
    muted: false,
    solo: false,
    clips: [clip],
    pads: PAD_NAMES.map((padName, padIndex) => ({
      id: `pad-${padIndex}`,
      name: padName,
      volume: 0.85,
    })),
    synth: {
      instrument: "monolite",
      waveform: index % 2 === 0 ? "sawtooth" : "triangle",
      attack: 0.02,
      decay: 0.18,
      sustain: 0.72,
      release: 0.22,
      cutoff: isDrum ? 12000 : 3400,
      resonance: 1.2,
      gain: -3,
      portamentoTime: 0.08,
      sampler: { ...DEFAULT_SAMPLER_SETTINGS },
      webler: { parameters: webler.parameters, presetId: webler.presetId },
    },
  };
}

export function createMixerChannel(
  name: string,
  color: string,
  id = makeId("mixer"),
): MixerChannel {
  return {
    id,
    name,
    color,
    volume: 1,
    pan: 0,
    stereoSeparation: 0,
    masterSendEnabled: true,
    sends: [],
    muted: false,
    solo: false,
    inserts: [],
  };
}

/** Toggles the active signal path from one mixer channel to a destination. */
export function toggleMixerSend(source: MixerChannel, destinationId: string): void {
  if (destinationId === "master") {
    source.masterSendEnabled = !source.masterSendEnabled;
    return;
  }

  const existingSend = source.sends.find((send) => send.destinationId === destinationId);
  if (existingSend && (existingSend.level > 0 || existingSend.sidechain)) {
    source.sends = source.sends.filter((send) => send.destinationId !== destinationId);
    return;
  }

  if (existingSend) {
    existingSend.level = 1;
    existingSend.sidechain = false;
    return;
  }

  source.sends.push({ destinationId, level: 1, sidechain: false });
}

/** Updates an existing non-master send without changing its routing mode. */
export function setMixerSendLevel(
  source: MixerChannel,
  destinationId: string,
  level: number,
): void {
  const send = source.sends.find((candidate) => candidate.destinationId === destinationId);
  if (!send) return;
  send.level = Math.max(0, Math.min(1.25, level));
}

export function createDefaultMixerChannels(count = 8): MixerChannel[] {
  return Array.from({ length: count }, (_, index) =>
    createMixerChannel(`Insert ${index + 1}`, TRACK_COLORS[index % TRACK_COLORS.length]),
  );
}

export function createPatternGroup(
  name: string,
  clipIds: Record<string, string>,
  index = 0,
  lengthBars = 1,
): PatternGroup {
  return {
    id: makeId("pattern"),
    name,
    color: TRACK_COLORS[index % TRACK_COLORS.length],
    lengthBars: Math.max(1, Math.min(16, Math.round(lengthBars))),
    clipIds,
  };
}

export function createPlaylistItem(
  patternId: string,
  startBar = 0,
  lane = 0,
  lengthBars = 1,
): PlaylistItem {
  return {
    id: makeId("playlist-item"),
    patternId,
    startBar: clampBar(startBar),
    lengthBars: Math.max(1, Math.min(MAX_BARS - clampBar(startBar), Math.round(lengthBars))),
    lane: Math.max(0, Math.min(15, Math.round(lane))),
  };
}

export function createPlaylistAudioItem(
  sample: AudioAsset,
  startBar = 0,
  lane = 0,
  lengthBars = 1,
): PlaylistAudioItem {
  return {
    id: makeId("playlist-audio"),
    sampleId: sample.id,
    name: sample.name.replace(/\.[^.]+$/, "") || sample.name,
    startBar: clampBar(startBar),
    lengthBars: Math.max(1, Math.min(MAX_BARS - clampBar(startBar), Math.round(lengthBars))),
    lane: Math.max(0, Math.min(15, Math.round(lane))),
    gain: 0.82,
    sourceLengthBars: Math.max(1, Math.min(MAX_BARS - clampBar(startBar), Math.round(lengthBars))),
  };
}

export function ensurePatternTrackClips(project: DawProject): DawProject {
  const trackIds = new Set(project.tracks.map((track) => track.id));
  for (const pattern of project.patterns) {
    for (const trackId of Object.keys(pattern.clipIds)) {
      if (!trackIds.has(trackId)) delete pattern.clipIds[trackId];
    }
  }

  for (const track of project.tracks) {
    const assignedClipIds = new Set<string>();
    for (const pattern of project.patterns) {
      const clipId = pattern.clipIds[track.id];
      const clip = track.clips.find((candidate) => candidate.id === clipId);
      if (clip && !assignedClipIds.has(clip.id)) {
        assignedClipIds.add(clip.id);
        continue;
      }

      const emptyClip = createClip(track.kind, 0, pattern.name);
      emptyClip.lengthBars = pattern.lengthBars;
      track.clips.push(emptyClip);
      pattern.clipIds[track.id] = emptyClip.id;
      assignedClipIds.add(emptyClip.id);
    }
  }
  return project;
}

/** Keeps every pattern as short as possible while retaining its complete musical content. */
export function syncPatternContentLengths(project: DawProject): DawProject {
  for (const pattern of project.patterns) {
    const clips = Object.entries(pattern.clipIds).flatMap(([trackId, clipId]) => {
      const clip = project.tracks
        .find((track) => track.id === trackId)
        ?.clips.find((candidate) => candidate.id === clipId);
      return clip ? [clip] : [];
    });
    const lengthBars = Math.min(
      MAX_BARS,
      Math.max(1, ...clips.map((clip) => clipPatternLengthSteps(clip) / STEPS_PER_BAR)),
    );
    pattern.lengthBars = lengthBars;
    for (const clip of clips) {
      clip.lengthBars = Math.min(MAX_BARS - clip.startBar, lengthBars);
    }
    for (const item of (project.playlistItems ?? []).filter(
      (item) => item.patternId === pattern.id,
    )) {
      item.lengthBars = Math.min(MAX_BARS - item.startBar, lengthBars);
    }
  }
  return project;
}

export function normalizeProjectMixer(project: DawProject): DawProject {
  const draft = project;
  draft.metronomeEnabled ??= false;
  draft.playlistAudioItems ??= [];
  draft.playlistAutomationItems ??= [];
  draft.playlistTracks ??= Array.from({ length: 16 }, (_, lane) => ({
    id: `playlist-track-${lane + 1}`,
    name: `Track ${lane + 1}`,
    color: DEFAULT_PLAYLIST_TRACK_COLOR,
  }));
  const needsMasterChannel = !draft.masterChannel;
  const existingChannels = Array.isArray(draft.mixerChannels) ? draft.mixerChannels : [];
  const safelyRemovableLegacyChannels = new Set<string>();
  for (const track of draft.tracks) {
    track.synth.instrument ??= "monolite";
    const webler = normalizeWeblerState({
      schemaVersion: 1,
      parameters: track.synth.webler?.parameters ?? {},
      presetId: track.synth.webler?.presetId,
    });
    track.synth.webler = {
      parameters: webler.parameters,
      ...(webler.presetId ? { presetId: webler.presetId } : {}),
    };
    track.synth.decay ??= 0.18;
    track.synth.sustain ??= 0.72;
    track.synth.gain ??= -3;
    track.synth.portamentoTime ??= 0.08;
    track.synth.sampler = { ...DEFAULT_SAMPLER_SETTINGS, ...track.synth.sampler };
    if (track.synth.instrument === "siren") {
      const siren = track.synth.siren;
      track.synth.siren = {
        format: "gridline-plugin-state",
        pluginId: "audio.gridline.siren",
        schemaVersion: SIREN_STATE_SCHEMA_VERSION,
        parameters: { ...DEFAULT_SIREN_PARAMETERS, ...siren?.parameters },
        routes: siren?.routes ?? [],
        lfoShapes: siren?.lfoShapes ?? [],
      };
    }
    if (track.synth.instrument === "sampler") {
      for (const note of track.clips.flatMap((clip) => clip.notes)) {
        if (note.durationMode === undefined && note.pitch === 60 && note.lengthSteps === 1) {
          note.durationMode = "infinite";
        }
      }
    }
    const routedChannel = existingChannels.find((channel) => channel.id === track.mixerChannelId);
    const isLegacyAutomaticChannel =
      routedChannel &&
      routedChannel.name === track.name &&
      routedChannel.inserts?.length === 0 &&
      (routedChannel.volume ?? 1) === 1 &&
      (routedChannel.pan ?? 0) === 0 &&
      !routedChannel.muted &&
      !routedChannel.solo;
    if (isLegacyAutomaticChannel) {
      safelyRemovableLegacyChannels.add(routedChannel.id);
      track.mixerChannelId = "master";
    } else if (!track.mixerChannelId || !routedChannel) {
      track.mixerChannelId = "master";
    }
  }
  const retainedChannels = existingChannels.filter(
    (channel) =>
      !safelyRemovableLegacyChannels.has(channel.id) ||
      draft.tracks.some((track) => track.mixerChannelId === channel.id),
  );
  const normalizeInsert = (plugin: PluginInstance): PluginInstance => {
    if (plugin.pluginType === "tape-machine") {
      return { ...plugin, parameters: normalizeTapeMachineParameters(plugin.parameters) };
    }
    if (plugin.pluginType === "fracture") {
      return {
        ...plugin,
        name: "Gridline Fracture",
        parameters: { ...DEFAULT_FRACTURE_PARAMETERS, ...plugin.parameters },
      };
    }
    if (plugin.pluginType === "filter") {
      return {
        ...plugin,
        name: plugin.name === "Channel Filter" ? "Gridline LP" : plugin.name,
        parameters: normalizeLpParameters({ ...DEFAULT_LP_PARAMETERS, ...plugin.parameters }),
      };
    }
    if (plugin.pluginType === "compressor") {
      return {
        ...plugin,
        name: plugin.name === "Compressor" ? "Bus Compressor" : plugin.name,
        parameters: migrateLegacyBusCompressorParameters(plugin.parameters),
      };
    }
    if (plugin.pluginType === "reverb") {
      return {
        ...plugin,
        parameters: { ...normalizeReverbParameters(plugin.parameters), tempo_bpm: project.bpm },
      };
    }
    if (plugin.pluginType !== "delay") return plugin;
    const legacy =
      "feedback" in plugin.parameters || "tone" in plugin.parameters || "mix" in plugin.parameters;
    if (!legacy) {
      return {
        ...plugin,
        name: plugin.name === "Stereo Delay" ? "Gridline Delay" : plugin.name,
        parameters: normalizeDelayParameters({ ...DEFAULT_DELAY_PARAMETERS, ...plugin.parameters }),
      };
    }
    return {
      ...plugin,
      name: plugin.name === "Stereo Delay" ? "Gridline Delay" : plugin.name,
      parameters: normalizeDelayParameters({
        ...DEFAULT_DELAY_PARAMETERS,
        time: Math.max(1 / 48, Math.min(16, ((plugin.parameters.time ?? 0.24) * project.bpm) / 15)),
        feedback_vol: Math.max(0, Math.min(1, plugin.parameters.feedback ?? 0.28)),
        feedback_cut: Math.max(20, Math.min(20000, plugin.parameters.tone ?? 6500)),
        dry_vol: 1 - Math.max(0, Math.min(1, plugin.parameters.mix ?? 0.2)),
      }),
    };
  };
  const normalizedChannels = retainedChannels.map((channel) => ({
    ...createMixerChannel(channel.name || "Mixer", channel.color || "#5bc0be", channel.id),
    ...channel,
    stereoSeparation: channel.stereoSeparation ?? 0,
    masterSendEnabled: channel.masterSendEnabled ?? true,
    sends: Array.isArray(channel.sends)
      ? channel.sends
          .filter(
            (send): send is MixerSend =>
              typeof send?.destinationId === "string" &&
              typeof send?.level === "number" &&
              typeof send?.sidechain === "boolean",
          )
          .map((send) => ({ ...send, level: Math.max(0, Math.min(1.25, send.level)) }))
      : [],
    inserts: Array.isArray(channel.inserts) ? channel.inserts.map(normalizeInsert) : [],
  }));
  draft.mixerChannels =
    normalizedChannels.length > 0 ? normalizedChannels : createDefaultMixerChannels();
  draft.masterChannel ??= createMixerChannel("Master", "#a9b8c6", "master");
  draft.masterChannel = {
    ...createMixerChannel("Master", "#a9b8c6", "master"),
    ...draft.masterChannel,
    id: "master",
    stereoSeparation: draft.masterChannel.stereoSeparation ?? 0,
    masterSendEnabled: true,
    sends: [],
    volume: needsMasterChannel ? 0.78 : draft.masterChannel.volume,
    inserts: Array.isArray(draft.masterChannel.inserts)
      ? draft.masterChannel.inserts.map(normalizeInsert)
      : [],
  };

  if (!Array.isArray(draft.patterns) || draft.patterns.length === 0) {
    const firstClipIds: Record<string, string> = {};
    let firstLength = 1;
    for (const track of draft.tracks) {
      const firstClip = track.clips[0];
      if (!firstClip) continue;
      firstClipIds[track.id] = firstClip.id;
      firstLength = Math.max(firstLength, firstClip.lengthBars);
    }
    const firstPattern: PatternGroup = {
      id: `pattern-${draft.id}-1`,
      name: "Pattern 1",
      color: TRACK_COLORS[0],
      lengthBars: firstLength,
      clipIds: firstClipIds,
    };
    draft.patterns = [firstPattern];

    for (const [trackIndex, track] of draft.tracks.entries()) {
      for (const [clipIndex, clip] of track.clips.slice(1).entries()) {
        draft.patterns.push({
          id: `pattern-${draft.id}-${trackIndex + 1}-${clipIndex + 2}`,
          name: clip.name || `Pattern ${draft.patterns.length + 1}`,
          color: track.color,
          lengthBars: clip.lengthBars,
          clipIds: { [track.id]: clip.id },
        });
      }
    }
  }

  ensurePatternTrackClips(draft);
  syncPatternContentLengths(draft);

  if (!Array.isArray(draft.playlistItems) || draft.playlistItems.length === 0) {
    draft.playlistItems = draft.patterns.map((pattern, index) => {
      const referencedClips = Object.entries(pattern.clipIds).flatMap(([trackId, clipId]) => {
        const clip = draft.tracks
          .find((track) => track.id === trackId)
          ?.clips.find((candidate) => candidate.id === clipId);
        return clip ? [clip] : [];
      });
      const startBar = Math.min(
        MAX_BARS - 1,
        Math.max(0, ...referencedClips.map((clip) => clip.startBar)),
      );
      return {
        id: `playlist-item-${pattern.id}`,
        patternId: pattern.id,
        startBar,
        lengthBars: Math.min(
          MAX_BARS - startBar,
          Math.max(pattern.lengthBars, ...referencedClips.map((clip) => clip.lengthBars)),
        ),
        lane: Math.min(15, index),
      };
    });
  }
  return draft;
}

export function normalizeLibrary(library: ProjectLibrary): ProjectLibrary {
  for (const project of library.projects) normalizeProjectMixer(project);
  library.samples ??= [];
  library.sampleFolders ??= [];
  library.actionLog ??= [];
  library.undoStack ??= [];
  library.redoStack ??= [];
  const knownSampleIds = new Set(library.samples.map((sample) => sample.id));
  for (const project of library.projects) {
    for (const pad of project.tracks.flatMap((track) => track.pads)) {
      if (!pad.sampleId || !pad.sampleName || knownSampleIds.has(pad.sampleId)) continue;
      library.samples.push({ id: pad.sampleId, name: pad.sampleName, type: "audio/*" });
      knownSampleIds.add(pad.sampleId);
    }
  }
  library.schemaVersion = PROJECT_LIBRARY_SCHEMA_VERSION;
  return library;
}

export function prepareLibrary(library: ProjectLibrary): ProjectLibrary {
  // Loading is a trust boundary. Always apply the idempotent normalizer so a
  // missed schema-version bump cannot make previously saved projects unusable.
  return normalizeLibrary(library);
}

export function createProject(name = "Neon Sketch"): DawProject {
  const now = Date.now();
  const tracks = [
    createTrack("drum", 0, "Drums"),
    createTrack("synth", 1, "Bass"),
    createTrack("synth", 2, "Chords"),
    createTrack("synth", 3, "Lead"),
  ];
  tracks[1].synth.waveform = "square";
  tracks[1].synth.cutoff = 900;
  tracks[1].clips[0].notes = [36, 36, 43, 34].map((pitch, index) => ({
    id: makeId("note"),
    step: index * 4,
    pitch,
    lengthSteps: 3,
    velocity: 0.82,
  }));
  tracks[2].clips[0].notes = [60, 64, 67].map((pitch) => ({
    id: makeId("note"),
    step: 0,
    pitch,
    lengthSteps: 8,
    velocity: 0.62,
  }));
  tracks[3].clips[0].notes = [72, 74, 76, 79].map((pitch, index) => ({
    id: makeId("note"),
    step: index * 4,
    pitch,
    lengthSteps: 2,
    velocity: 0.68,
  }));
  const firstPattern = createPatternGroup(
    "Pattern 1",
    Object.fromEntries(tracks.map((track) => [track.id, track.clips[0].id])),
    0,
    1,
  );

  return {
    id: makeId("project"),
    name,
    bpm: 124,
    swing: 0.08,
    metronomeEnabled: false,
    loopEnabled: true,
    loopStart: 0,
    loopEnd: 4,
    tracks,
    patterns: [firstPattern],
    playlistItems: [createPlaylistItem(firstPattern.id, 0, 0, 4)],
    playlistAutomationItems: [],
    playlistAudioItems: [],
    playlistTracks: Array.from({ length: 16 }, (_, lane) => ({
      id: `playlist-track-${lane + 1}`,
      name: `Track ${lane + 1}`,
      color: DEFAULT_PLAYLIST_TRACK_COLOR,
    })),
    mixerChannels: createDefaultMixerChannels(),
    masterChannel: {
      ...createMixerChannel("Master", "#a9b8c6", "master"),
      volume: 0.78,
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function createLibrary(): ProjectLibrary {
  const project = createProject();
  return {
    schemaVersion: PROJECT_LIBRARY_SCHEMA_VERSION,
    activeProjectId: project.id,
    projects: [project],
    samples: [],
    sampleFolders: [],
    userPresets: [],
    actionLog: [],
    undoStack: [],
    redoStack: [],
  };
}

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function clampBar(value: number): number {
  return Math.max(0, Math.min(MAX_BARS - 1, value));
}

export function midiToFrequency(pitch: number): number {
  return 440 * 2 ** ((pitch - 69) / 12);
}

export function clipPatternLengthSteps(clip: Clip): number {
  const lastNoteEnd = Math.max(0, ...clip.notes.map((note) => note.step + note.lengthSteps));
  const lastDrumStep = Math.max(
    0,
    ...clip.drumSteps.flatMap((lane) => lane.map((active, step) => (active ? step + 1 : 0))),
  );
  return Math.max(
    STEPS_PER_BAR,
    Math.ceil(Math.max(lastNoteEnd, lastDrumStep) / STEPS_PER_BAR) * STEPS_PER_BAR,
  );
}

export function projectEndStep(project: DawProject): number {
  if (
    project.playlistItems?.length ||
    project.playlistAudioItems?.length ||
    project.playlistAutomationItems?.length
  ) {
    return (
      Math.max(
        1,
        ...project.playlistItems.map((item) => item.startBar + item.lengthBars),
        ...(project.playlistAudioItems ?? []).map((item) => item.startBar + item.lengthBars),
        ...(project.playlistAutomationItems ?? []).map((item) => item.startBar + item.lengthBars),
      ) * STEPS_PER_BAR
    );
  }
  const lastClipEndBar = Math.max(
    1,
    ...project.tracks.flatMap((track) =>
      track.clips
        .filter((clip) =>
          track.kind === "drum"
            ? clip.drumSteps.some((lane) => lane.some(Boolean))
            : clip.notes.length > 0,
        )
        .map((clip) => clip.startBar + clip.lengthBars),
    ),
  );
  return lastClipEndBar * STEPS_PER_BAR;
}

export function serializeMidiClipboard(notes: MidiNote[]): string {
  const origin = Math.min(...notes.map((note) => note.step));
  const payload: MidiClipboardPayload = {
    format: "gridline-midi-v1",
    notes: notes.map((note) => ({
      relativeStep: note.step - origin,
      pitch: note.pitch,
      lengthSteps: note.lengthSteps,
      velocity: note.velocity,
      ...(note.durationMode ? { durationMode: note.durationMode } : {}),
      ...(note.transition ? { transition: note.transition } : {}),
      ...(note.muted !== undefined ? { muted: note.muted } : {}),
      ...(note.pan !== undefined ? { pan: note.pan } : {}),
      ...(note.release !== undefined ? { release: note.release } : {}),
      ...(note.finePitch !== undefined ? { finePitch: note.finePitch } : {}),
      ...(note.modX !== undefined ? { modX: note.modX } : {}),
      ...(note.modY !== undefined ? { modY: note.modY } : {}),
      ...(note.colorGroup !== undefined ? { colorGroup: note.colorGroup } : {}),
      ...(note.groupId !== undefined ? { groupId: note.groupId } : {}),
      ...(note.color !== undefined ? { color: note.color } : {}),
    })),
  };
  return JSON.stringify(payload);
}

export function parseMidiClipboard(value: string): MidiClipboardPayload | null {
  try {
    const parsed = JSON.parse(value) as Partial<MidiClipboardPayload>;
    if (parsed.format !== "gridline-midi-v1" || !Array.isArray(parsed.notes)) return null;
    const notes = parsed.notes.filter(
      (note): note is MidiClipboardNote =>
        typeof note?.relativeStep === "number" &&
        Number.isFinite(note.relativeStep) &&
        note.relativeStep >= 0 &&
        typeof note.pitch === "number" &&
        Number.isInteger(note.pitch) &&
        note.pitch >= 0 &&
        note.pitch <= 127 &&
        typeof note.lengthSteps === "number" &&
        Number.isFinite(note.lengthSteps) &&
        note.lengthSteps >= 0.01 &&
        typeof note.velocity === "number" &&
        Number.isFinite(note.velocity) &&
        note.velocity > 0 &&
        note.velocity <= 1 &&
        (note.durationMode === undefined ||
          note.durationMode === "finite" ||
          note.durationMode === "infinite") &&
        (note.transition === undefined ||
          note.transition === "slide" ||
          note.transition === "portamento"),
    );
    if (notes.length === 0 || notes.length !== parsed.notes.length) return null;
    return { format: "gridline-midi-v1", notes };
  } catch {
    return null;
  }
}
