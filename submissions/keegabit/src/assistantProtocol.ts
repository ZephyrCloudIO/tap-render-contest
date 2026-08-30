import { DEFAULT_BUS_COMPRESSOR_PARAMETERS } from "@tap-daw/vst-bus-compressor/parameters";
import { DEFAULT_DELAY_PARAMETERS } from "@tap-daw/vst-delay/parameters";
import { DEFAULT_FRACTURE_PARAMETERS } from "@tap-daw/vst-fracture/parameters";
import { DEFAULT_LP_PARAMETERS } from "@tap-daw/vst-lp/parameters";
import { REVERB_DEFAULTS } from "@tap-daw/vst-reverb/parameters";
import { DEFAULT_TAPE_MACHINE_PARAMETERS } from "@tap-daw/vst-tape-machine/parameters";
import { WEBLER_PRESETS } from "@tap-daw/vst-webler/presets";
import {
  type AudioPluginType,
  type AutomationPoint,
  type Clip,
  type DawProject,
  ensurePatternTrackClips,
  MAX_BARS,
  type MidiNote,
  type MixerChannel,
  type PatternGroup,
  type PlaylistAudioItem,
  type PlaylistAutomationItem,
  type PlaylistItem,
  type PluginInstance,
  type ProjectLibrary,
  STEPS_PER_BAR,
  type SynthInstrumentType,
  type Track,
  type TrackKind,
  type Waveform,
} from "./model";

export const GRIDLINE_STORAGE = Object.freeze({
  namespace: "gridline-projects",
  key: "library",
});

export const GRIDLINE_COMMAND_PROTOCOL = "gridline-command-v1";

const TRACK_COLORS = ["#ef8354", "#5bc0be", "#8d86c9", "#f4d35e", "#4ecdc4", "#ff6b6b"];
const PAD_NAMES = ["Kick", "Snare", "Clap", "Closed hat", "Open hat", "Low tom", "Rim", "Crash"];

export type NoteInput = {
  id?: string;
  step: number;
  pitch: number;
  lengthSteps?: number;
  velocity?: number;
  durationMode?: MidiNote["durationMode"];
  transition?: MidiNote["transition"];
  muted?: boolean;
  pan?: number;
  release?: number;
  finePitch?: number;
  modX?: number;
  modY?: number;
  colorGroup?: number;
  groupId?: string;
  color?: string;
};

export type GridlineEditOperation =
  | { type: "rename_project"; name: string }
  | { type: "add_track"; track: Track; index?: number }
  | {
      type: "update_track";
      trackId: string;
      name?: string;
      color?: string;
      volume?: number;
      pan?: number;
      muted?: boolean;
      solo?: boolean;
      armed?: boolean;
    }
  | { type: "rename_track"; trackId: string; name: string }
  | { type: "remove_track"; trackId: string }
  | { type: "duplicate_track"; trackId: string; track: Track; index?: number }
  | { type: "reorder_track"; trackId: string; toIndex: number }
  | { type: "route_track"; trackId: string; mixerChannelId: string }
  | {
      type: "update_synth";
      trackId: string;
      instrument?: SynthInstrumentType;
      waveform?: Waveform;
      attack?: number;
      decay?: number;
      sustain?: number;
      release?: number;
      cutoff?: number;
      resonance?: number;
      gain?: number;
    }
  | {
      type: "update_mixer_channel";
      mixerChannelId: string;
      name?: string;
      volume?: number;
      pan?: number;
      muted?: boolean;
      solo?: boolean;
      color?: string;
      stereoSeparation?: number;
      masterSendEnabled?: boolean;
    }
  | {
      type: "set_mixer_send";
      mixerChannelId: string;
      destinationId: string;
      level?: number;
      sidechain?: boolean;
      remove?: boolean;
    }
  | { type: "add_mixer_channel"; channel: MixerChannel; index?: number }
  | { type: "remove_mixer_channel"; mixerChannelId: string }
  | { type: "add_plugin"; mixerChannelId: string; plugin: PluginInstance; index?: number }
  | {
      type: "update_plugin";
      mixerChannelId: string;
      pluginId: string;
      enabled?: boolean;
      parameters?: Record<string, number>;
    }
  | { type: "remove_plugin"; mixerChannelId: string; pluginId: string }
  | { type: "reorder_plugin"; mixerChannelId: string; pluginId: string; toIndex: number }
  | { type: "replace_plugin"; mixerChannelId: string; pluginId: string; plugin: PluginInstance }
  | {
      type: "add_pattern";
      pattern: PatternGroup;
      clips: Array<{ trackId: string; clip: Clip }>;
    }
  | {
      type: "update_pattern";
      patternId: string;
      name?: string;
      color?: string;
      lengthBars?: number;
    }
  | { type: "remove_pattern"; patternId: string }
  | {
      type: "duplicate_pattern";
      sourcePatternId: string;
      pattern: PatternGroup;
      clips: Array<{ trackId: string; clip: Clip }>;
    }
  | { type: "add_playlist_item"; item: PlaylistItem }
  | {
      type: "update_playlist_item";
      itemId: string;
      startBar?: number;
      lengthBars?: number;
      lane?: number;
      muted?: boolean;
      offsetBars?: number;
    }
  | { type: "remove_playlist_item"; itemId: string }
  | { type: "duplicate_playlist_item"; itemId: string; duplicate: PlaylistItem }
  | { type: "add_playlist_audio_item"; item: PlaylistAudioItem }
  | {
      type: "update_playlist_audio_item";
      itemId: string;
      startBar?: number;
      lengthBars?: number;
      lane?: number;
      gain?: number;
      muted?: boolean;
      offsetBars?: number;
      timeStretch?: number;
      stretch?: boolean;
    }
  | { type: "remove_playlist_audio_item"; itemId: string }
  | { type: "add_automation"; item: PlaylistAutomationItem }
  | {
      type: "update_automation";
      automationId: string;
      name?: string;
      startBar?: number;
      lengthBars?: number;
      lane?: number;
      muted?: boolean;
    }
  | { type: "set_automation_points"; automationId: string; points: AutomationPoint[] }
  | { type: "remove_automation"; automationId: string }
  | {
      type: "update_playlist_track";
      playlistTrackId: string;
      name?: string;
      color?: string;
      height?: number;
      muted?: boolean;
      solo?: boolean;
      locked?: boolean;
    }
  | { type: "add_clip"; trackId: string; clip: Clip }
  | {
      type: "update_clip";
      trackId: string;
      clipId: string;
      name?: string;
      startBar?: number;
      lengthBars?: number;
    }
  | { type: "remove_clip"; trackId: string; clipId: string }
  | { type: "duplicate_clip"; trackId: string; clip: Clip }
  | { type: "add_notes"; trackId: string; clipId: string; notes: MidiNote[] }
  | {
      type: "update_note";
      trackId: string;
      clipId: string;
      noteId: string;
      step?: number;
      pitch?: number;
      lengthSteps?: number;
      velocity?: number;
    }
  | { type: "delete_notes"; trackId: string; clipId: string; noteIds: string[] }
  | {
      type: "bulk_update_notes";
      trackId: string;
      clipId: string;
      noteIds: string[];
      stepDelta?: number;
      pitchDelta?: number;
      lengthScale?: number;
      patch?: Partial<Omit<MidiNote, "id" | "step" | "pitch" | "lengthSteps">>;
    }
  | {
      type: "set_drum_steps";
      trackId: string;
      clipId: string;
      lane: number;
      steps: number[];
      replace: boolean;
    }
  | {
      type: "update_drum_pad";
      trackId: string;
      lane: number;
      name?: string;
      volume?: number;
      sampleId?: string;
      sampleName?: string;
    }
  | {
      type: "assign_sample";
      trackId: string;
      sampleId: string;
      sampleName: string;
      lane?: number;
    }
  | {
      type: "set_transport";
      bpm?: number;
      swing?: number;
      loopEnabled?: boolean;
      loopStart?: number;
      loopEnd?: number;
    }
  | { type: "transport_control"; action: "play" | "pause" | "stop" | "toggle-recording" }
  | { type: "transport_seek"; step: number }
  | { type: "transport_set_mode"; mode: "pattern" | "song" }
  | {
      type: "trigger_notes";
      trackId: string;
      pitches: number[];
      velocity?: number;
      durationMs?: number;
    }
  | { type: "navigate_plugin_preset"; trackId: string; direction: "next" | "previous" }
  | { type: "save_plugin_preset"; targetId: string; name: string }
  | { type: "apply_plugin_preset"; targetId: string; presetId: string }
  | { type: "delete_plugin_preset"; presetId: string }
  | { type: "piano_roll_auto_trigger" }
  | {
      type: "window_control";
      windowId: "browser" | "channel-rack" | "piano-roll" | "playlist" | "mixer";
      action: "show" | "hide" | "toggle";
    };

export type GridlineRuntimeOperation = Extract<
  GridlineEditOperation,
  {
    type:
      | "transport_control"
      | "transport_seek"
      | "transport_set_mode"
      | "trigger_notes"
      | "save_plugin_preset"
      | "apply_plugin_preset"
      | "delete_plugin_preset"
      | "piano_roll_auto_trigger"
      | "window_control";
  }
>;

export function isRuntimeGridlineOperation(
  operation: GridlineEditOperation,
): operation is GridlineRuntimeOperation {
  return [
    "transport_control",
    "transport_seek",
    "transport_set_mode",
    "trigger_notes",
    "save_plugin_preset",
    "apply_plugin_preset",
    "delete_plugin_preset",
    "piano_roll_auto_trigger",
    "window_control",
  ].includes(operation.type);
}

export interface GridlineCommand {
  protocol: typeof GRIDLINE_COMMAND_PROTOCOL;
  commandId: string;
  summary: string;
  intent?: string;
  operations: GridlineEditOperation[];
}

function boundedInteger(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, Math.round(value)));
}

function boundedNumber(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function normalizedAutomationPoints(
  item: PlaylistAutomationItem,
  points: readonly AutomationPoint[],
): AutomationPoint[] {
  return points
    .filter((point) => Number.isFinite(point.offsetBars) && Number.isFinite(point.value))
    .map((point) => ({
      offsetBars: boundedNumber(point.offsetBars, 0, item.lengthBars),
      value: boundedNumber(point.value, item.parameter.minValue, item.parameter.maxValue),
      ...(point.curve !== undefined
        ? { curve: boundedNumber(Number.isFinite(point.curve) ? point.curve : 0, -1, 1) }
        : {}),
    }))
    .sort((left, right) => left.offsetBars - right.offsetBars);
}

function findTrack(project: DawProject, trackId: string): Track | undefined {
  return project.tracks.find((track) => track.id === trackId);
}

function findClip(track: Track | undefined, clipId: string): Clip | undefined {
  return track?.clips.find((clip) => clip.id === clipId);
}

function findMixerChannel(project: DawProject, mixerChannelId: string): MixerChannel | undefined {
  return mixerChannelId === "master"
    ? project.masterChannel
    : project.mixerChannels.find((channel) => channel.id === mixerChannelId);
}

const PLUGIN_DEFAULTS: Record<
  AudioPluginType,
  { name: string; parameters: Record<string, number> }
> = {
  "tape-machine": {
    name: "Tape Machine Web",
    parameters: { ...DEFAULT_TAPE_MACHINE_PARAMETERS },
  },
  fracture: {
    name: "Gridline Fracture",
    parameters: { ...DEFAULT_FRACTURE_PARAMETERS },
  },
  filter: { name: "Gridline LP", parameters: { ...DEFAULT_LP_PARAMETERS } },
  compressor: {
    name: "Compressor",
    parameters: { ...DEFAULT_BUS_COMPRESSOR_PARAMETERS },
  },
  delay: {
    name: "Gridline Delay",
    parameters: { ...DEFAULT_DELAY_PARAMETERS },
  },
  reverb: {
    name: "Gridline Reverb",
    parameters: { ...REVERB_DEFAULTS },
  },
};

export function createAssistantPlugin(id: string, pluginType: AudioPluginType): PluginInstance {
  const definition = PLUGIN_DEFAULTS[pluginType];
  return {
    id,
    pluginType,
    name: definition.name,
    enabled: true,
    parameters: { ...definition.parameters },
  };
}

export function createAssistantClip(
  id: string,
  kind: TrackKind,
  startBar = 0,
  name = kind === "drum" ? "Beat" : "Phrase",
  lengthBars = 1,
): Clip {
  return {
    id,
    name,
    startBar: boundedInteger(startBar, 0, MAX_BARS - 1),
    lengthBars: boundedInteger(lengthBars, 1, MAX_BARS),
    drumSteps: Array.from({ length: 8 }, () => Array.from({ length: 16 }, () => false)),
    notes: [],
  };
}

export function createAssistantTrack(
  id: string,
  clipId: string,
  kind: TrackKind,
  index: number,
  name?: string,
): Track {
  return {
    id,
    mixerChannelId: "master",
    name: name?.trim() || (kind === "drum" ? "Drums" : `Synth ${index + 1}`),
    kind,
    color: TRACK_COLORS[index % TRACK_COLORS.length],
    volume: 0.8,
    pan: 0,
    muted: false,
    solo: false,
    clips: [createAssistantClip(clipId, kind)],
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
      cutoff: kind === "drum" ? 12000 : 3400,
      resonance: 1.2,
      gain: -3,
    },
  };
}

export function applyGridlineOperations(
  library: ProjectLibrary,
  operations: GridlineEditOperation[],
): ProjectLibrary {
  const next = structuredClone(library);
  const project =
    next.projects.find((candidate) => candidate.id === next.activeProjectId) ?? next.projects[0];
  if (!project) throw new Error("Gridline has no active project.");

  for (const operation of operations) {
    if (isRuntimeGridlineOperation(operation)) continue;
    if (operation.type === "rename_project") {
      if (operation.name.trim()) project.name = operation.name.trim().slice(0, 80);
      continue;
    }
    if (operation.type === "add_track") {
      if (project.tracks.some((track) => track.id === operation.track.id)) continue;
      const index = boundedInteger(
        operation.index ?? project.tracks.length,
        0,
        project.tracks.length,
      );
      project.tracks.splice(index, 0, structuredClone(operation.track));
      for (const pattern of project.patterns) {
        pattern.clipIds[operation.track.id] ??= operation.track.clips[0]?.id;
      }
      continue;
    }
    if (operation.type === "update_track") {
      const track = findTrack(project, operation.trackId);
      if (!track) continue;
      if (operation.name?.trim()) track.name = operation.name.trim().slice(0, 80);
      if (operation.color?.trim()) track.color = operation.color.trim().slice(0, 32);
      if (operation.volume !== undefined) track.volume = boundedNumber(operation.volume, 0, 1.5);
      if (operation.pan !== undefined) track.pan = boundedNumber(operation.pan, -1, 1);
      if (operation.muted !== undefined) track.muted = operation.muted;
      if (operation.solo !== undefined) track.solo = operation.solo;
      if (operation.armed !== undefined) track.armed = operation.armed;
      continue;
    }
    if (operation.type === "rename_track") {
      const track = findTrack(project, operation.trackId);
      if (track && operation.name.trim()) {
        const oldName = track.name;
        track.name = operation.name.trim().slice(0, 80);
        const channel = findMixerChannel(project, track.mixerChannelId);
        if (channel?.name === oldName) channel.name = track.name;
      }
      continue;
    }
    if (operation.type === "remove_track") {
      if (project.tracks.length > 1) {
        project.tracks = project.tracks.filter((track) => track.id !== operation.trackId);
        for (const pattern of project.patterns) delete pattern.clipIds[operation.trackId];
      }
      continue;
    }
    if (operation.type === "reorder_track") {
      const from = project.tracks.findIndex((track) => track.id === operation.trackId);
      if (from < 0) continue;
      const [track] = project.tracks.splice(from, 1);
      project.tracks.splice(boundedInteger(operation.toIndex, 0, project.tracks.length), 0, track);
      continue;
    }
    if (operation.type === "route_track") {
      const track = findTrack(project, operation.trackId);
      const destination = findMixerChannel(project, operation.mixerChannelId);
      if (track && destination) track.mixerChannelId = destination.id;
      continue;
    }
    if (operation.type === "set_transport") continue;
    if (operation.type === "update_synth") {
      const track = findTrack(project, operation.trackId);
      if (track?.kind !== "synth") continue;
      if (operation.instrument !== undefined) track.synth.instrument = operation.instrument;
      if (operation.waveform !== undefined) track.synth.waveform = operation.waveform;
      if (operation.attack !== undefined)
        track.synth.attack = boundedNumber(operation.attack, 0.002, 2);
      if (operation.decay !== undefined)
        track.synth.decay = boundedNumber(operation.decay, 0.01, 2);
      if (operation.sustain !== undefined)
        track.synth.sustain = boundedNumber(operation.sustain, 0, 1);
      if (operation.release !== undefined)
        track.synth.release = boundedNumber(operation.release, 0.01, 5);
      if (operation.cutoff !== undefined)
        track.synth.cutoff = boundedNumber(operation.cutoff, 80, 20000);
      if (operation.resonance !== undefined)
        track.synth.resonance = boundedNumber(operation.resonance, 0.1, 14);
      if (operation.gain !== undefined) track.synth.gain = boundedNumber(operation.gain, -24, 6);
      continue;
    }
    if (operation.type === "update_mixer_channel") {
      const channel = findMixerChannel(project, operation.mixerChannelId);
      if (!channel) continue;
      if (operation.name?.trim()) channel.name = operation.name.trim().slice(0, 80);
      if (operation.volume !== undefined) channel.volume = boundedNumber(operation.volume, 0, 1.5);
      if (operation.pan !== undefined) channel.pan = boundedNumber(operation.pan, -1, 1);
      if (operation.muted !== undefined) channel.muted = operation.muted;
      if (operation.solo !== undefined && channel.id !== "master") channel.solo = operation.solo;
      if (operation.color?.trim()) channel.color = operation.color.trim().slice(0, 32);
      if (operation.stereoSeparation !== undefined)
        channel.stereoSeparation = boundedNumber(operation.stereoSeparation, -1, 1);
      if (operation.masterSendEnabled !== undefined && channel.id !== "master")
        channel.masterSendEnabled = operation.masterSendEnabled;
      continue;
    }
    if (operation.type === "duplicate_track") {
      if (!project.tracks.some((track) => track.id === operation.track.id)) {
        const source = findTrack(project, operation.trackId);
        project.tracks.splice(
          boundedInteger(operation.index ?? project.tracks.length, 0, project.tracks.length),
          0,
          structuredClone(operation.track),
        );
        if (source) {
          for (const pattern of project.patterns) {
            const sourceClipId = pattern.clipIds[source.id];
            const sourceIndex = source.clips.findIndex((clip) => clip.id === sourceClipId);
            const duplicateClip = operation.track.clips[sourceIndex];
            if (duplicateClip) pattern.clipIds[operation.track.id] = duplicateClip.id;
          }
        }
      }
      continue;
    }
    if (operation.type === "navigate_plugin_preset") {
      const track = findTrack(project, operation.trackId);
      if (track?.kind !== "synth" || track.synth.instrument !== "webler") continue;
      track.synth.webler ??= { parameters: {}, presetId: "init" };
      const currentIndex = WEBLER_PRESETS.findIndex(
        (preset) => preset.id === track.synth.webler?.presetId,
      );
      const delta = operation.direction === "next" ? 1 : -1;
      const index =
        (Math.max(0, currentIndex) + delta + WEBLER_PRESETS.length) % WEBLER_PRESETS.length;
      const preset = WEBLER_PRESETS[index];
      track.synth.webler = {
        presetId: preset.id,
        parameters: { ...preset.parameters },
      };
      continue;
    }
    if (operation.type === "set_mixer_send") {
      const source = findMixerChannel(project, operation.mixerChannelId);
      const destination = findMixerChannel(project, operation.destinationId);
      if (!source || !destination || source.id === "master" || source.id === destination.id)
        continue;
      if (destination.id === "master") {
        source.masterSendEnabled = !operation.remove && (operation.level ?? 1) > 0;
        continue;
      }
      const existing = source.sends.find((send) => send.destinationId === destination.id);
      if (operation.remove) {
        source.sends = source.sends.filter((send) => send.destinationId !== destination.id);
      } else if (existing) {
        if (operation.level !== undefined) existing.level = boundedNumber(operation.level, 0, 1);
        if (operation.sidechain !== undefined) existing.sidechain = operation.sidechain;
      } else {
        source.sends.push({
          destinationId: destination.id,
          level: boundedNumber(operation.level ?? 1, 0, 1),
          sidechain: operation.sidechain ?? false,
        });
      }
      continue;
    }
    if (operation.type === "add_mixer_channel") {
      if (
        operation.channel.id === "master" ||
        project.mixerChannels.some((channel) => channel.id === operation.channel.id)
      ) {
        continue;
      }
      project.mixerChannels.splice(
        boundedInteger(
          operation.index ?? project.mixerChannels.length,
          0,
          project.mixerChannels.length,
        ),
        0,
        structuredClone(operation.channel),
      );
      continue;
    }
    if (operation.type === "remove_mixer_channel") {
      project.mixerChannels = project.mixerChannels.filter(
        (channel) => channel.id !== operation.mixerChannelId,
      );
      for (const track of project.tracks) {
        if (track.mixerChannelId === operation.mixerChannelId) track.mixerChannelId = "master";
      }
      continue;
    }
    if (operation.type === "add_plugin") {
      const channel = findMixerChannel(project, operation.mixerChannelId);
      if (!channel || channel.inserts.some((plugin) => plugin.id === operation.plugin.id)) continue;
      channel.inserts.splice(
        boundedInteger(operation.index ?? channel.inserts.length, 0, channel.inserts.length),
        0,
        structuredClone(operation.plugin),
      );
      continue;
    }
    if (operation.type === "update_plugin") {
      const plugin = findMixerChannel(project, operation.mixerChannelId)?.inserts.find(
        (candidate) => candidate.id === operation.pluginId,
      );
      if (!plugin) continue;
      if (operation.enabled !== undefined) plugin.enabled = operation.enabled;
      if (operation.parameters) {
        for (const [id, value] of Object.entries(operation.parameters)) {
          if (Number.isFinite(value)) plugin.parameters[id] = value;
        }
      }
      continue;
    }
    if (operation.type === "remove_plugin") {
      const channel = findMixerChannel(project, operation.mixerChannelId);
      if (channel) {
        channel.inserts = channel.inserts.filter((plugin) => plugin.id !== operation.pluginId);
      }
      continue;
    }
    if (operation.type === "reorder_plugin") {
      const channel = findMixerChannel(project, operation.mixerChannelId);
      const from = channel?.inserts.findIndex((plugin) => plugin.id === operation.pluginId) ?? -1;
      if (!channel || from < 0) continue;
      const [plugin] = channel.inserts.splice(from, 1);
      channel.inserts.splice(
        boundedInteger(operation.toIndex, 0, channel.inserts.length),
        0,
        plugin,
      );
      continue;
    }
    if (operation.type === "replace_plugin") {
      const channel = findMixerChannel(project, operation.mixerChannelId);
      const index = channel?.inserts.findIndex((plugin) => plugin.id === operation.pluginId) ?? -1;
      if (channel && index >= 0) channel.inserts[index] = structuredClone(operation.plugin);
      continue;
    }
    if (operation.type === "add_pattern") {
      if (project.patterns.some((pattern) => pattern.id === operation.pattern.id)) continue;
      for (const entry of operation.clips) {
        const track = findTrack(project, entry.trackId);
        if (track && !track.clips.some((clip) => clip.id === entry.clip.id)) {
          track.clips.push(structuredClone(entry.clip));
        }
      }
      project.patterns.push(structuredClone(operation.pattern));
      continue;
    }
    if (operation.type === "update_pattern") {
      const pattern = project.patterns.find((candidate) => candidate.id === operation.patternId);
      if (!pattern) continue;
      if (operation.name?.trim()) pattern.name = operation.name.trim().slice(0, 80);
      if (operation.color?.trim()) pattern.color = operation.color.trim().slice(0, 32);
      if (operation.lengthBars !== undefined) {
        pattern.lengthBars = boundedInteger(operation.lengthBars, 1, MAX_BARS);
      }
      continue;
    }
    if (operation.type === "remove_pattern") {
      if (project.patterns.length <= 1) continue;
      project.patterns = project.patterns.filter((pattern) => pattern.id !== operation.patternId);
      project.playlistItems = project.playlistItems.filter(
        (item) => item.patternId !== operation.patternId,
      );
      continue;
    }
    if (operation.type === "duplicate_pattern") {
      if (project.patterns.some((pattern) => pattern.id === operation.pattern.id)) continue;
      for (const entry of operation.clips) {
        const track = findTrack(project, entry.trackId);
        if (track) track.clips.push(structuredClone(entry.clip));
      }
      project.patterns.push(structuredClone(operation.pattern));
      continue;
    }
    if (operation.type === "add_playlist_item") {
      if (
        project.playlistItems.some((item) => item.id === operation.item.id) ||
        !project.patterns.some((pattern) => pattern.id === operation.item.patternId)
      ) {
        continue;
      }
      const item = structuredClone(operation.item);
      item.startBar = boundedInteger(item.startBar, 0, MAX_BARS - 1);
      item.lengthBars = boundedInteger(item.lengthBars, 1, MAX_BARS - item.startBar);
      item.lane = boundedInteger(item.lane, 0, 15);
      project.playlistItems.push(item);
      continue;
    }
    if (operation.type === "update_playlist_item") {
      const item = project.playlistItems.find((candidate) => candidate.id === operation.itemId);
      if (!item) continue;
      if (operation.startBar !== undefined)
        item.startBar = boundedInteger(operation.startBar, 0, MAX_BARS - 1);
      if (operation.lengthBars !== undefined) {
        item.lengthBars = boundedInteger(operation.lengthBars, 1, MAX_BARS - item.startBar);
      }
      if (operation.lane !== undefined) item.lane = boundedInteger(operation.lane, 0, 15);
      if (operation.muted !== undefined) item.muted = operation.muted;
      if (operation.offsetBars !== undefined) item.offsetBars = Math.max(0, operation.offsetBars);
      continue;
    }
    if (operation.type === "remove_playlist_item") {
      project.playlistItems = project.playlistItems.filter((item) => item.id !== operation.itemId);
      continue;
    }
    if (operation.type === "duplicate_playlist_item") {
      if (!project.playlistItems.some((item) => item.id === operation.duplicate.id))
        project.playlistItems.push(structuredClone(operation.duplicate));
      continue;
    }
    if (operation.type === "add_playlist_audio_item") {
      if (!project.playlistAudioItems.some((item) => item.id === operation.item.id))
        project.playlistAudioItems.push(structuredClone(operation.item));
      continue;
    }
    if (operation.type === "update_playlist_audio_item") {
      const item = project.playlistAudioItems.find(
        (candidate) => candidate.id === operation.itemId,
      );
      if (!item) continue;
      if (operation.startBar !== undefined)
        item.startBar = boundedNumber(operation.startBar, 0, MAX_BARS);
      if (operation.lengthBars !== undefined)
        item.lengthBars = boundedNumber(operation.lengthBars, 0.01, MAX_BARS - item.startBar);
      if (operation.lane !== undefined) item.lane = boundedInteger(operation.lane, 0, 15);
      if (operation.gain !== undefined) item.gain = boundedNumber(operation.gain, 0, 2);
      if (operation.muted !== undefined) item.muted = operation.muted;
      if (operation.offsetBars !== undefined) item.offsetBars = Math.max(0, operation.offsetBars);
      if (operation.timeStretch !== undefined)
        item.timeStretch = boundedNumber(operation.timeStretch, 0.05, 20);
      if (operation.stretch !== undefined) item.stretch = operation.stretch;
      continue;
    }
    if (operation.type === "remove_playlist_audio_item") {
      project.playlistAudioItems = project.playlistAudioItems.filter(
        (item) => item.id !== operation.itemId,
      );
      continue;
    }
    if (operation.type === "add_automation") {
      project.playlistAutomationItems ??= [];
      if (project.playlistAutomationItems.some((item) => item.id === operation.item.id)) continue;
      const item = structuredClone(operation.item);
      item.startBar = boundedNumber(item.startBar, 0, MAX_BARS - 0.01);
      item.lengthBars = boundedNumber(item.lengthBars, 0.01, MAX_BARS - item.startBar);
      item.lane = boundedInteger(item.lane, 0, 15);
      item.points = normalizedAutomationPoints(item, item.points);
      project.playlistAutomationItems.push(item);
      continue;
    }
    if (operation.type === "update_automation") {
      const item = project.playlistAutomationItems?.find(
        (candidate) => candidate.id === operation.automationId,
      );
      if (!item) continue;
      if (operation.name?.trim()) item.name = operation.name.trim().slice(0, 80);
      if (operation.startBar !== undefined)
        item.startBar = boundedNumber(operation.startBar, 0, MAX_BARS - 0.01);
      if (operation.lengthBars !== undefined)
        item.lengthBars = boundedNumber(operation.lengthBars, 0.01, MAX_BARS - item.startBar);
      if (operation.lane !== undefined) item.lane = boundedInteger(operation.lane, 0, 15);
      if (operation.muted !== undefined) item.muted = operation.muted;
      item.points = normalizedAutomationPoints(item, item.points);
      continue;
    }
    if (operation.type === "set_automation_points") {
      const item = project.playlistAutomationItems?.find(
        (candidate) => candidate.id === operation.automationId,
      );
      if (item) item.points = normalizedAutomationPoints(item, operation.points);
      continue;
    }
    if (operation.type === "remove_automation") {
      project.playlistAutomationItems = (project.playlistAutomationItems ?? []).filter(
        (item) => item.id !== operation.automationId,
      );
      continue;
    }
    if (operation.type === "update_playlist_track") {
      const lane = project.playlistTracks?.find(
        (candidate) => candidate.id === operation.playlistTrackId,
      );
      if (!lane) continue;
      if (operation.name?.trim()) lane.name = operation.name.trim().slice(0, 80);
      if (operation.color?.trim()) lane.color = operation.color.trim().slice(0, 32);
      if (operation.height !== undefined) lane.height = boundedNumber(operation.height, 24, 200);
      if (operation.muted !== undefined) lane.muted = operation.muted;
      if (operation.solo !== undefined) lane.solo = operation.solo;
      if (operation.locked !== undefined) lane.locked = operation.locked;
      continue;
    }

    const track = findTrack(project, operation.trackId);
    if (!track) continue;
    if (operation.type === "update_drum_pad") {
      const pad = track.pads[boundedInteger(operation.lane, 0, track.pads.length - 1)];
      if (!pad) continue;
      if (operation.name?.trim()) pad.name = operation.name.trim().slice(0, 80);
      if (operation.volume !== undefined) pad.volume = boundedNumber(operation.volume, 0, 1);
      if (operation.sampleId !== undefined) pad.sampleId = operation.sampleId;
      if (operation.sampleName !== undefined) pad.sampleName = operation.sampleName;
      continue;
    }
    if (operation.type === "assign_sample") {
      if (operation.lane !== undefined) {
        const pad = track.pads[boundedInteger(operation.lane, 0, track.pads.length - 1)];
        if (pad) {
          pad.sampleId = operation.sampleId;
          pad.sampleName = operation.sampleName;
        }
      } else {
        track.sampleId = operation.sampleId;
        track.sampleName = operation.sampleName;
      }
      continue;
    }
    if (operation.type === "add_clip") {
      if (!track.clips.some((clip) => clip.id === operation.clip.id)) {
        track.clips.push(structuredClone(operation.clip));
        track.clips.sort((left, right) => left.startBar - right.startBar);
      }
      continue;
    }
    if (operation.type === "remove_clip") {
      if (track.clips.length > 1) {
        track.clips = track.clips.filter((clip) => clip.id !== operation.clipId);
        for (const pattern of project.patterns) {
          if (pattern.clipIds[track.id] === operation.clipId) delete pattern.clipIds[track.id];
        }
      }
      continue;
    }
    if (operation.type === "duplicate_clip") {
      if (!track.clips.some((clip) => clip.id === operation.clip.id))
        track.clips.push(structuredClone(operation.clip));
      continue;
    }
    const clip = findClip(track, operation.clipId);
    if (!clip) continue;
    if (operation.type === "update_clip") {
      if (operation.name?.trim()) clip.name = operation.name.trim().slice(0, 80);
      if (operation.startBar !== undefined)
        clip.startBar = boundedInteger(operation.startBar, 0, MAX_BARS - 1);
      if (operation.lengthBars !== undefined)
        clip.lengthBars = boundedInteger(operation.lengthBars, 1, MAX_BARS - clip.startBar);
      continue;
    }
    if (operation.type === "add_notes") {
      const existing = new Set(clip.notes.map((note) => note.id));
      for (const note of operation.notes) {
        if (existing.has(note.id)) continue;
        clip.notes.push({
          ...note,
          step: boundedNumber(note.step, 0, MAX_BARS * STEPS_PER_BAR - 0.01),
          pitch: boundedInteger(note.pitch, 0, 127),
          lengthSteps: boundedNumber(note.lengthSteps, 0.01, MAX_BARS * STEPS_PER_BAR),
          velocity: boundedNumber(note.velocity, 0.01, 1),
        });
      }
      clip.notes.sort((left, right) => left.step - right.step || left.pitch - right.pitch);
      continue;
    }
    if (operation.type === "update_note") {
      const note = clip.notes.find((candidate) => candidate.id === operation.noteId);
      if (!note) continue;
      if (operation.step !== undefined)
        note.step = boundedNumber(operation.step, 0, MAX_BARS * STEPS_PER_BAR - 0.01);
      if (operation.pitch !== undefined) note.pitch = boundedInteger(operation.pitch, 0, 127);
      if (operation.lengthSteps !== undefined)
        note.lengthSteps = boundedNumber(operation.lengthSteps, 0.01, MAX_BARS * STEPS_PER_BAR);
      if (operation.velocity !== undefined)
        note.velocity = boundedNumber(operation.velocity, 0.01, 1);
      continue;
    }
    if (operation.type === "delete_notes") {
      const ids = new Set(operation.noteIds);
      clip.notes = clip.notes.filter((note) => !ids.has(note.id));
      continue;
    }
    if (operation.type === "bulk_update_notes") {
      const ids = new Set(operation.noteIds);
      for (const note of clip.notes) {
        if (!ids.has(note.id)) continue;
        if (operation.stepDelta !== undefined)
          note.step = boundedNumber(
            note.step + operation.stepDelta,
            0,
            MAX_BARS * STEPS_PER_BAR - 0.01,
          );
        if (operation.pitchDelta !== undefined)
          note.pitch = boundedInteger(note.pitch + operation.pitchDelta, 0, 127);
        if (operation.lengthScale !== undefined)
          note.lengthSteps = boundedNumber(
            note.lengthSteps * operation.lengthScale,
            0.01,
            MAX_BARS * STEPS_PER_BAR,
          );
        if (operation.patch) Object.assign(note, structuredClone(operation.patch));
        note.velocity = boundedNumber(note.velocity, 0.01, 1);
        if (note.pan !== undefined) note.pan = boundedNumber(note.pan, -1, 1);
      }
      clip.notes.sort((left, right) => left.step - right.step || left.pitch - right.pitch);
      continue;
    }
    if (operation.type === "set_drum_steps") {
      const lane = boundedInteger(operation.lane, 0, 7);
      if (operation.replace) clip.drumSteps[lane] = Array.from({ length: 16 }, () => false);
      for (const step of operation.steps) {
        clip.drumSteps[lane][boundedInteger(step, 0, 15)] = true;
      }
    }
  }

  const transport = [...operations]
    .reverse()
    .find((operation) => operation.type === "set_transport");
  if (transport?.type === "set_transport") {
    if (transport.bpm !== undefined) project.bpm = boundedInteger(transport.bpm, 40, 240);
    if (transport.swing !== undefined) project.swing = boundedNumber(transport.swing, 0, 0.6);
    if (transport.loopEnabled !== undefined) project.loopEnabled = transport.loopEnabled;
    if (transport.loopStart !== undefined)
      project.loopStart = boundedInteger(transport.loopStart, 0, MAX_BARS - 1);
    if (transport.loopEnd !== undefined)
      project.loopEnd = boundedInteger(transport.loopEnd, project.loopStart + 1, MAX_BARS);
  }
  ensurePatternTrackClips(project);
  project.updatedAt = Date.now();
  return next;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseGridlineCommand(value: unknown): GridlineCommand | null {
  if (typeof value === "string") {
    if (!value.includes(GRIDLINE_COMMAND_PROTOCOL)) return null;
    try {
      return parseGridlineCommand(JSON.parse(value));
    } catch {
      return null;
    }
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const command = parseGridlineCommand(item);
      if (command) return command;
    }
    return null;
  }
  if (!isRecord(value)) return null;
  if (
    value.protocol === GRIDLINE_COMMAND_PROTOCOL &&
    typeof value.commandId === "string" &&
    typeof value.summary === "string" &&
    (value.intent === undefined || typeof value.intent === "string") &&
    Array.isArray(value.operations)
  ) {
    return value as unknown as GridlineCommand;
  }
  for (const nested of Object.values(value)) {
    const command = parseGridlineCommand(nested);
    if (command) return command;
  }
  return null;
}

export function applyCommandsFromTimeline(
  library: ProjectLibrary,
  messages: unknown[],
): ProjectLibrary {
  let next = library;
  const seen = new Set(library.assistantCommandIds ?? []);
  for (const message of messages) {
    const command = parseGridlineCommand(message);
    if (!command || seen.has(command.commandId)) continue;
    seen.add(command.commandId);
    next = applyGridlineOperations(next, command.operations);
  }
  return { ...next, assistantCommandIds: [...seen].slice(-256) };
}

/** Returns every unseen command in timeline order without collapsing command boundaries. */
export function unseenGridlineCommands(
  library: ProjectLibrary,
  messages: unknown[],
): GridlineCommand[] {
  const seen = new Set(library.assistantCommandIds ?? []);
  const commands: GridlineCommand[] = [];
  for (const message of messages) {
    const command = parseGridlineCommand(message);
    if (!command || seen.has(command.commandId)) continue;
    seen.add(command.commandId);
    commands.push(command);
  }
  return commands;
}
