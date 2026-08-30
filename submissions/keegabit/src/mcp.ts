import { defineMcpServer } from "@theaiplatform/miniapp-sdk/mcp";
import { type MiniAppJsonValue, sdk } from "@theaiplatform/miniapp-sdk/sdk";
import { GRIDLINE_ACTION_CATALOG } from "./actionCatalog";
import { verifyActionChain } from "./actionJournal";
import {
  applyGridlineOperations,
  createAssistantClip,
  createAssistantPlugin,
  createAssistantTrack,
  GRIDLINE_COMMAND_PROTOCOL,
  GRIDLINE_STORAGE,
  type GridlineCommand,
  type GridlineEditOperation,
  type NoteInput,
} from "./assistantProtocol";
import { createParameterAutomationItem } from "./automation";
import {
  type AutomationTargetInput,
  insertAutomationParameters,
  instrumentAutomationParameters,
  resolveAutomationTarget,
} from "./automationParameters";
import {
  type ArpeggioInput,
  type ChordProgressionInput,
  type CompleteSongInput,
  createCompleteSongOperations,
  createSongScaffoldOperations,
  EFFECT_CHAIN_RECIPES,
  effectChainRecipe,
  generateArpeggio,
  generateChordProgression,
  generateMelody,
  type MelodyInput,
  MUSICAL_KEYS,
  MUSICAL_MODES,
  type SongScaffoldInput,
} from "./composition";
import { parseStandardMidi, type StandardMidiTrack, writeStandardMidi } from "./midiBinary";
import {
  type AudioPluginType,
  type AutomationPoint,
  type DawProject,
  MAX_BARS,
  type MidiNote,
  type ProjectLibrary,
  STEPS_PER_BAR,
  type SynthInstrumentType,
  type Track,
  type TrackKind,
  type Waveform,
} from "./model";

type JsonObject = Record<string, unknown>;
const TRACK_PATTERN_COLORS = ["#ef8354", "#5bc0be", "#8d86c9", "#f4d35e", "#4ecdc4"];

type PublicEditOperation =
  | { type: "rename_project"; name: string }
  | { type: "add_track"; kind: TrackKind; name?: string; index?: number }
  | { type: "rename_track"; trackId: string; name: string }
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
  | { type: "remove_track"; trackId: string }
  | { type: "duplicate_track"; trackId: string; index?: number }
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
  | { type: "add_mixer_channel"; name?: string; color?: string; index?: number }
  | { type: "remove_mixer_channel"; mixerChannelId: string }
  | { type: "add_plugin"; mixerChannelId: string; pluginType: AudioPluginType; index?: number }
  | {
      type: "update_plugin";
      mixerChannelId: string;
      pluginId: string;
      enabled?: boolean;
      parameters?: Record<string, number>;
    }
  | { type: "remove_plugin"; mixerChannelId: string; pluginId: string }
  | { type: "reorder_plugin"; mixerChannelId: string; pluginId: string; toIndex: number }
  | {
      type: "replace_plugin";
      mixerChannelId: string;
      pluginId: string;
      pluginType: AudioPluginType;
    }
  | { type: "add_pattern"; name?: string; lengthBars?: number; color?: string }
  | {
      type: "update_pattern";
      patternId: string;
      name?: string;
      color?: string;
      lengthBars?: number;
    }
  | { type: "remove_pattern"; patternId: string }
  | { type: "duplicate_pattern"; patternId: string; name?: string }
  | {
      type: "add_playlist_item";
      patternId: string;
      startBar?: number;
      lengthBars?: number;
      lane?: number;
    }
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
  | { type: "duplicate_playlist_item"; itemId: string; startBar?: number; lane?: number }
  | {
      type: "add_playlist_audio_item";
      sampleId: string;
      name?: string;
      startBar?: number;
      lengthBars?: number;
      lane?: number;
      gain?: number;
    }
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
  | {
      type: "add_automation";
      target: AutomationTargetInput;
      name?: string;
      startBar?: number;
      lengthBars?: number;
      lane?: number;
      muted?: boolean;
      points?: AutomationPoint[];
    }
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
  | {
      type: "add_clip";
      trackId: string;
      name?: string;
      startBar?: number;
      lengthBars?: number;
      notes?: NoteInput[];
      drumSteps?: { lane: number; steps: number[] }[];
    }
  | {
      type: "update_clip";
      trackId: string;
      clipId: string;
      name?: string;
      startBar?: number;
      lengthBars?: number;
    }
  | { type: "remove_clip"; trackId: string; clipId: string }
  | { type: "duplicate_clip"; trackId: string; clipId: string; startBar?: number }
  | { type: "add_notes"; trackId: string; clipId?: string; notes: NoteInput[] }
  | {
      type: "update_note";
      trackId: string;
      clipId?: string;
      noteId: string;
      step?: number;
      pitch?: number;
      lengthSteps?: number;
      velocity?: number;
    }
  | { type: "delete_notes"; trackId: string; clipId?: string; noteIds: string[] }
  | {
      type: "add_chord";
      trackId: string;
      clipId?: string;
      step: number;
      pitches: number[];
      lengthSteps?: number;
      velocity?: number;
    }
  | {
      type: "delete_notes_matching";
      trackId: string;
      clipId?: string;
      pitches?: number[];
      startStep?: number;
      endStep?: number;
    }
  | { type: "clear_notes"; trackId: string; clipId?: string }
  | {
      type: "bulk_update_notes";
      trackId: string;
      clipId?: string;
      noteIds: string[];
      stepDelta?: number;
      pitchDelta?: number;
      lengthScale?: number;
      patch?: Partial<Omit<MidiNote, "id" | "step" | "pitch" | "lengthSteps">>;
    }
  | {
      type: "set_drum_steps";
      trackId: string;
      clipId?: string;
      lane: number;
      steps: number[];
      replace?: boolean;
    }
  | {
      type: "update_drum_pad";
      trackId: string;
      lane: number;
      name?: string;
      volume?: number;
      sampleId?: string;
    }
  | { type: "assign_sample"; trackId: string; sampleId: string; lane?: number }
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

interface EditProjectArguments {
  summary?: string;
  operations: PublicEditOperation[];
}

interface ImportMidiArguments {
  midiBase64: string;
  fileName?: string;
  mode?: "new-tracks" | "target-track";
  targetTrackId?: string;
  targetClipId?: string;
  startBar?: number;
}

interface ExportMidiArguments {
  projectId?: string;
}

const EDIT_OPERATION_DESCRIPTION = `Apply one atomic list of edits. Supported operations:
- add_track {kind:'drum'|'synth', name?, index?}
- rename_project; add_track; update_track {trackId,name?,color?,volume?,pan?,muted?,solo?,armed?}; rename_track; remove_track; duplicate_track; reorder_track; route_track
- update_synth {trackId,instrument?:'monolite'|'gridline-simple-synth'|'webler'|'siren'|'sampler',waveform?,attack?,decay?,sustain?,release?,cutoff?,resonance?,gain?:-24..6}
- update_mixer_channel {mixerChannelId,name?,color?,volume?,pan?,muted?,solo?,stereoSeparation?,masterSendEnabled?}; set_mixer_send
- add_mixer_channel {name?,color?,index?}; remove_mixer_channel {mixerChannelId}
- add_plugin {mixerChannelId,pluginType:'tape-machine'|'fracture'|'filter'|'compressor'|'delay'|'reverb',index?}
- update_plugin; remove_plugin; reorder_plugin; replace_plugin
- add_pattern {name?,lengthBars?,color?}; update_pattern; remove_pattern; duplicate_pattern
- add_playlist_item; update_playlist_item {itemId,startBar?,lengthBars?,lane?,muted?,offsetBars?}; remove_playlist_item; duplicate_playlist_item
- add_playlist_audio_item; update_playlist_audio_item; remove_playlist_audio_item; update_playlist_track
- add_automation {target:{kind:'instrument',trackId,parameterId}|{kind:'insert',mixerChannelId,pluginId,parameterId},name?,startBar?,lengthBars?,lane?,muted?,points?}
- update_automation {automationId,name?,startBar?,lengthBars?,lane?,muted?}; set_automation_points {automationId,points:[{offsetBars,value,curve?:-1..1}]}; remove_automation
- add_clip {trackId,name?,startBar?,lengthBars?,notes?,drumSteps?}; update_clip; remove_clip; duplicate_clip
- add_notes {trackId,clipId?,notes:[{step,pitch,lengthSteps?,velocity?,pan?,muted?,release?,finePitch?,modX?,modY?}]}; add_chord
- update_note {trackId,clipId?,noteId,step?,pitch?,lengthSteps?,velocity?}
- delete_notes; delete_notes_matching; clear_notes; bulk_update_notes
- set_drum_steps {trackId,clipId?,lane:0..7,steps:0..15[],replace?}; update_drum_pad; assign_sample
- set_transport; transport_control; transport_seek; transport_set_mode; trigger_notes; navigate_plugin_preset; save_plugin_preset; apply_plugin_preset; delete_plugin_preset; piano_roll_auto_trigger; window_control.
Steps may be fractional sixteenth notes for precise timing; bars contain 16 steps. MIDI pitches are 0..127. Use one call for a complete song edit so it commits atomically. The returned command is recorded in the channel tool result and consumed by the mounted Gridline surface.`;

function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function runtimeId(prefix: string): string {
  return `${prefix}-assistant-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function requireLibrary(value: unknown): ProjectLibrary {
  if (
    !isRecord(value) ||
    !Array.isArray(value.projects) ||
    typeof value.activeProjectId !== "string"
  ) {
    throw new Error("Open Gridline once so it can initialize the shared project library.");
  }
  const library = value as unknown as ProjectLibrary;
  library.samples ??= [];
  for (const project of library.projects) {
    project.mixerChannels ??= [];
    const legacyChannelIds = new Set<string>();
    for (const track of project.tracks) {
      track.synth.instrument ??= "monolite";
      track.synth.decay ??= 0.18;
      track.synth.sustain ??= 0.72;
      const routedChannel = project.mixerChannels.find(
        (channel) => channel.id === track.mixerChannelId,
      );
      if (
        routedChannel &&
        routedChannel.name === track.name &&
        routedChannel.inserts.length === 0 &&
        routedChannel.volume === 1 &&
        routedChannel.pan === 0 &&
        !routedChannel.muted &&
        !routedChannel.solo
      ) {
        legacyChannelIds.add(routedChannel.id);
        track.mixerChannelId = "master";
      }
      if (
        track.mixerChannelId !== "master" &&
        !project.mixerChannels.some((channel) => channel.id === track.mixerChannelId)
      ) {
        track.mixerChannelId = "master";
      }
    }
    project.mixerChannels = project.mixerChannels.filter(
      (channel) =>
        !legacyChannelIds.has(channel.id) ||
        project.tracks.some((track) => track.mixerChannelId === channel.id),
    );
    for (const channel of project.mixerChannels) {
      channel.stereoSeparation ??= 0;
      channel.masterSendEnabled ??= true;
      channel.sends ??= [];
    }
    if (project.mixerChannels.length === 0) {
      project.mixerChannels = Array.from({ length: 8 }, (_, index) => ({
        id: runtimeId("mixer"),
        name: `Insert ${index + 1}`,
        color: TRACK_PATTERN_COLORS[index % TRACK_PATTERN_COLORS.length],
        volume: 1,
        pan: 0,
        stereoSeparation: 0,
        masterSendEnabled: true,
        sends: [],
        muted: false,
        solo: false,
        inserts: [],
      }));
    }
    project.masterChannel ??= {
      id: "master",
      name: "Master",
      color: "#a9b8c6",
      volume: 0.78,
      pan: 0,
      stereoSeparation: 0,
      masterSendEnabled: true,
      sends: [],
      muted: false,
      solo: false,
      inserts: [],
    };
    project.masterChannel.stereoSeparation ??= 0;
    project.masterChannel.masterSendEnabled = true;
    project.masterChannel.sends = [];
    project.patterns ??= [];
    if (project.patterns.length === 0) {
      project.patterns.push({
        id: runtimeId("pattern"),
        name: "Pattern 1",
        color: "#ef8354",
        lengthBars: 1,
        clipIds: Object.fromEntries(
          project.tracks.flatMap((track) =>
            track.clips[0] ? [[track.id, track.clips[0].id] as const] : [],
          ),
        ),
      });
    }
    project.playlistItems ??= [];
    project.playlistAudioItems ??= [];
    project.playlistAutomationItems ??= [];
    project.playlistTracks ??= [];
    if (project.playlistItems.length === 0 && project.patterns[0]) {
      project.playlistItems.push({
        id: runtimeId("playlist-item"),
        patternId: project.patterns[0].id,
        startBar: 0,
        lengthBars: Math.max(1, project.patterns[0].lengthBars),
        lane: 0,
      });
    }
  }
  return library;
}

function activeProject(library: ProjectLibrary): DawProject {
  const project =
    library.projects.find((candidate) => candidate.id === library.activeProjectId) ??
    library.projects[0];
  if (!project) throw new Error("Gridline has no active project.");
  return project;
}

async function loadCurrentLibrary(): Promise<{ library: ProjectLibrary }> {
  const entry = await sdk.storage.get(GRIDLINE_STORAGE);
  return { library: requireLibrary(entry.value) };
}

function trackById(project: DawProject, trackId: string): Track {
  const track = project.tracks.find((candidate) => candidate.id === trackId);
  if (!track) throw new Error(`Unknown trackId: ${trackId}`);
  return track;
}

function clipIdFor(track: Track, requested?: string): string {
  const clip = requested
    ? track.clips.find((candidate) => candidate.id === requested)
    : track.clips[0];
  if (!clip) throw new Error(`Track ${track.id} has no matching clip.`);
  return clip.id;
}

function requireMixerChannel(project: DawProject, mixerChannelId: string): void {
  if (
    mixerChannelId !== "master" &&
    !project.mixerChannels.some((channel) => channel.id === mixerChannelId)
  ) {
    throw new Error(`Unknown mixerChannelId: ${mixerChannelId}`);
  }
}

function makeNotes(notes: NoteInput[]): MidiNote[] {
  if (!Array.isArray(notes) || notes.length === 0) throw new Error("notes must not be empty.");
  return notes.map((note) => ({
    ...note,
    id: note.id || runtimeId("note"),
    lengthSteps: note.lengthSteps ?? 1,
    velocity: note.velocity ?? 0.8,
  }));
}

function requireAutomationPoints(value: unknown): AutomationPoint[] {
  if (!Array.isArray(value) || value.length < 2) {
    throw new Error("Automation points must contain at least the start and end points.");
  }
  return value.map((candidate, index) => {
    if (
      !isRecord(candidate) ||
      typeof candidate.offsetBars !== "number" ||
      !Number.isFinite(candidate.offsetBars) ||
      typeof candidate.value !== "number" ||
      !Number.isFinite(candidate.value) ||
      (candidate.curve !== undefined &&
        (typeof candidate.curve !== "number" || !Number.isFinite(candidate.curve)))
    ) {
      throw new Error(`Automation point ${index} must use finite offsetBars, value, and curve.`);
    }
    return {
      offsetBars: candidate.offsetBars,
      value: candidate.value,
      ...(candidate.curve !== undefined ? { curve: candidate.curve } : {}),
    };
  });
}

function requireAutomationTarget(value: unknown): AutomationTargetInput {
  if (!isRecord(value) || (value.kind !== "instrument" && value.kind !== "insert")) {
    throw new Error("Automation target kind must be instrument or insert.");
  }
  if (
    value.kind === "instrument" &&
    typeof value.trackId === "string" &&
    typeof value.parameterId === "string"
  ) {
    return { kind: "instrument", trackId: value.trackId, parameterId: value.parameterId };
  }
  if (
    value.kind === "insert" &&
    typeof value.mixerChannelId === "string" &&
    typeof value.pluginId === "string" &&
    typeof value.parameterId === "string"
  ) {
    return {
      kind: "insert",
      mixerChannelId: value.mixerChannelId,
      pluginId: value.pluginId,
      parameterId: value.parameterId,
    };
  }
  throw new Error("Automation target is missing its track, mixer, plugin, or parameter id.");
}

function requirePresetTarget(project: DawProject, targetId: string): void {
  if (targetId.startsWith("instrument:")) {
    const track = trackById(project, targetId.slice("instrument:".length));
    if (track.kind !== "synth" || track.synth.instrument === "sampler") {
      throw new Error("Preset targets must be plugin-backed synth channels.");
    }
    return;
  }
  if (targetId.startsWith("insert:")) {
    const [, mixerChannelId, pluginId] = targetId.split(":");
    requireMixerChannel(project, mixerChannelId);
    const channel =
      mixerChannelId === "master"
        ? project.masterChannel
        : project.mixerChannels.find((candidate) => candidate.id === mixerChannelId);
    if (!channel?.inserts.some((plugin) => plugin.id === pluginId)) {
      throw new Error(`Unknown preset target: ${targetId}`);
    }
    return;
  }
  throw new Error(
    "targetId must identify an instrument or mixer insert returned by list_plugin_presets.",
  );
}

export function normalizeOperations(
  library: ProjectLibrary,
  requested: PublicEditOperation[],
): GridlineEditOperation[] {
  if (!Array.isArray(requested) || requested.length === 0) {
    throw new Error("operations must contain at least one edit.");
  }
  const working = structuredClone(library);
  const normalized: GridlineEditOperation[] = [];

  for (const operation of requested) {
    if (!isRecord(operation) || typeof operation.type !== "string") {
      throw new Error("Every operation must have a valid type.");
    }
    const project = activeProject(working);
    let next: GridlineEditOperation;
    if (operation.type === "rename_project") {
      next = operation;
    } else if (operation.type === "add_track") {
      if (operation.kind !== "drum" && operation.kind !== "synth") {
        throw new Error("add_track.kind must be drum or synth.");
      }
      const index = operation.index ?? project.tracks.length;
      next = {
        type: "add_track",
        index,
        track: createAssistantTrack(
          runtimeId("track"),
          runtimeId("clip"),
          operation.kind,
          index,
          operation.name,
        ),
      };
    } else if (operation.type === "rename_track" || operation.type === "update_track") {
      trackById(project, operation.trackId);
      next = operation;
    } else if (operation.type === "remove_track") {
      trackById(project, operation.trackId);
      next = operation;
    } else if (operation.type === "duplicate_track") {
      const source = trackById(project, operation.trackId);
      const track = structuredClone(source);
      track.id = runtimeId("track");
      track.name = `${source.name} copy`;
      track.pads = track.pads.map((pad) => ({ ...pad, id: runtimeId("pad") }));
      track.clips = track.clips.map((clip) => ({
        ...clip,
        id: runtimeId("clip"),
        notes: clip.notes.map((note) => ({ ...note, id: runtimeId("note") })),
      }));
      next = { type: "duplicate_track", trackId: source.id, track, index: operation.index };
    } else if (operation.type === "reorder_track") {
      trackById(project, operation.trackId);
      next = operation;
    } else if (operation.type === "route_track") {
      trackById(project, operation.trackId);
      requireMixerChannel(project, operation.mixerChannelId);
      next = operation;
    } else if (operation.type === "update_synth") {
      const track = trackById(project, operation.trackId);
      if (track.kind !== "synth") throw new Error("update_synth requires a synth track.");
      next = operation;
    } else if (operation.type === "update_mixer_channel") {
      requireMixerChannel(project, operation.mixerChannelId);
      next = operation;
    } else if (operation.type === "set_mixer_send") {
      requireMixerChannel(project, operation.mixerChannelId);
      requireMixerChannel(project, operation.destinationId);
      next = operation;
    } else if (operation.type === "add_mixer_channel") {
      next = {
        type: "add_mixer_channel",
        index: operation.index,
        channel: {
          id: runtimeId("mixer"),
          name: operation.name?.trim() || `Insert ${project.mixerChannels.length + 1}`,
          color: operation.color?.trim() || "#5bc0be",
          volume: 1,
          pan: 0,
          stereoSeparation: 0,
          masterSendEnabled: true,
          sends: [],
          muted: false,
          solo: false,
          inserts: [],
        },
      };
    } else if (operation.type === "remove_mixer_channel") {
      requireMixerChannel(project, operation.mixerChannelId);
      if (operation.mixerChannelId === "master") throw new Error("The Master cannot be removed.");
      next = operation;
    } else if (operation.type === "add_plugin") {
      requireMixerChannel(project, operation.mixerChannelId);
      if (
        !["tape-machine", "filter", "compressor", "delay", "reverb"].includes(operation.pluginType)
      ) {
        throw new Error("Unsupported pluginType.");
      }
      next = {
        type: "add_plugin",
        mixerChannelId: operation.mixerChannelId,
        plugin: createAssistantPlugin(runtimeId("plugin"), operation.pluginType),
        index: operation.index,
      };
    } else if (
      operation.type === "update_plugin" ||
      operation.type === "remove_plugin" ||
      operation.type === "reorder_plugin"
    ) {
      requireMixerChannel(project, operation.mixerChannelId);
      next = operation;
    } else if (operation.type === "replace_plugin") {
      requireMixerChannel(project, operation.mixerChannelId);
      next = {
        type: "replace_plugin",
        mixerChannelId: operation.mixerChannelId,
        pluginId: operation.pluginId,
        plugin: createAssistantPlugin(runtimeId("plugin"), operation.pluginType),
      };
    } else if (operation.type === "add_pattern") {
      const index = project.patterns.length;
      const name = operation.name?.trim() || `Pattern ${index + 1}`;
      const clips = project.tracks.map((track) => ({
        trackId: track.id,
        clip: createAssistantClip(
          runtimeId("clip"),
          track.kind,
          0,
          name,
          operation.lengthBars ?? 1,
        ),
      }));
      next = {
        type: "add_pattern",
        pattern: {
          id: runtimeId("pattern"),
          name,
          color:
            operation.color?.trim() || TRACK_PATTERN_COLORS[index % TRACK_PATTERN_COLORS.length],
          lengthBars: operation.lengthBars ?? 1,
          clipIds: Object.fromEntries(clips.map((entry) => [entry.trackId, entry.clip.id])),
        },
        clips,
      };
    } else if (operation.type === "duplicate_pattern") {
      const source = project.patterns.find((pattern) => pattern.id === operation.patternId);
      if (!source) throw new Error(`Unknown patternId: ${operation.patternId}`);
      const clips = project.tracks.flatMap((track) => {
        const sourceClip = track.clips.find((clip) => clip.id === source.clipIds[track.id]);
        if (!sourceClip) return [];
        return [
          {
            trackId: track.id,
            clip: {
              ...structuredClone(sourceClip),
              id: runtimeId("clip"),
              notes: sourceClip.notes.map((note) => ({ ...note, id: runtimeId("note") })),
            },
          },
        ];
      });
      next = {
        type: "duplicate_pattern",
        sourcePatternId: source.id,
        pattern: {
          ...structuredClone(source),
          id: runtimeId("pattern"),
          name: operation.name?.trim() || `${source.name} copy`,
          clipIds: Object.fromEntries(clips.map((entry) => [entry.trackId, entry.clip.id])),
        },
        clips,
      };
    } else if (operation.type === "update_pattern" || operation.type === "remove_pattern") {
      if (!project.patterns.some((pattern) => pattern.id === operation.patternId)) {
        throw new Error(`Unknown patternId: ${operation.patternId}`);
      }
      next = operation;
    } else if (operation.type === "add_playlist_item") {
      const pattern = project.patterns.find((candidate) => candidate.id === operation.patternId);
      if (!pattern) throw new Error(`Unknown patternId: ${operation.patternId}`);
      next = {
        type: "add_playlist_item",
        item: {
          id: runtimeId("playlist-item"),
          patternId: pattern.id,
          startBar: operation.startBar ?? 0,
          lengthBars: operation.lengthBars ?? pattern.lengthBars,
          lane: operation.lane ?? 0,
        },
      };
    } else if (operation.type === "duplicate_playlist_item") {
      const source = project.playlistItems.find((item) => item.id === operation.itemId);
      if (!source) throw new Error(`Unknown itemId: ${operation.itemId}`);
      next = {
        type: "duplicate_playlist_item",
        itemId: source.id,
        duplicate: {
          ...structuredClone(source),
          id: runtimeId("playlist-item"),
          startBar: operation.startBar ?? source.startBar + source.lengthBars,
          lane: operation.lane ?? source.lane,
        },
      };
    } else if (
      operation.type === "update_playlist_item" ||
      operation.type === "remove_playlist_item"
    ) {
      if (!project.playlistItems.some((item) => item.id === operation.itemId)) {
        throw new Error(`Unknown itemId: ${operation.itemId}`);
      }
      next = operation;
    } else if (operation.type === "add_playlist_audio_item") {
      const sample = library.samples.find((candidate) => candidate.id === operation.sampleId);
      if (!sample) throw new Error(`Unknown sampleId: ${operation.sampleId}`);
      next = {
        type: "add_playlist_audio_item",
        item: {
          id: runtimeId("playlist-audio"),
          sampleId: sample.id,
          name: operation.name?.trim() || sample.name,
          startBar: operation.startBar ?? 0,
          lengthBars: operation.lengthBars ?? 1,
          lane: operation.lane ?? 0,
          gain: operation.gain ?? 1,
        },
      };
    } else if (
      operation.type === "update_playlist_audio_item" ||
      operation.type === "remove_playlist_audio_item"
    ) {
      if (!project.playlistAudioItems.some((item) => item.id === operation.itemId))
        throw new Error(`Unknown audio itemId: ${operation.itemId}`);
      next = operation;
    } else if (operation.type === "add_automation") {
      const resolved = resolveAutomationTarget(project, requireAutomationTarget(operation.target));
      const item = createParameterAutomationItem(
        project,
        resolved.target,
        { ...resolved.parameter, automatable: true },
        resolved.parameter.currentValue,
      );
      item.name = operation.name?.trim() || item.name;
      item.startBar = operation.startBar ?? item.startBar;
      item.lengthBars = operation.lengthBars ?? item.lengthBars;
      item.lane = operation.lane ?? item.lane;
      if (operation.muted !== undefined) item.muted = operation.muted;
      const middle =
        item.parameter.minValue + (item.parameter.maxValue - item.parameter.minValue) / 2;
      item.points = operation.points
        ? requireAutomationPoints(operation.points)
        : [
            { offsetBars: 0, value: middle },
            { offsetBars: item.lengthBars, value: middle },
          ];
      next = { type: "add_automation", item };
    } else if (operation.type === "update_automation") {
      if (!project.playlistAutomationItems.some((item) => item.id === operation.automationId)) {
        throw new Error(`Unknown automationId: ${operation.automationId}`);
      }
      next = operation;
    } else if (operation.type === "set_automation_points") {
      if (!project.playlistAutomationItems.some((item) => item.id === operation.automationId)) {
        throw new Error(`Unknown automationId: ${operation.automationId}`);
      }
      next = { ...operation, points: requireAutomationPoints(operation.points) };
    } else if (operation.type === "remove_automation") {
      if (!project.playlistAutomationItems.some((item) => item.id === operation.automationId)) {
        throw new Error(`Unknown automationId: ${operation.automationId}`);
      }
      next = operation;
    } else if (operation.type === "update_playlist_track") {
      if (!project.playlistTracks?.some((track) => track.id === operation.playlistTrackId))
        throw new Error(`Unknown playlistTrackId: ${operation.playlistTrackId}`);
      next = operation;
    } else if (operation.type === "add_clip") {
      const track = trackById(project, operation.trackId);
      const clip = createAssistantClip(
        runtimeId("clip"),
        track.kind,
        operation.startBar ?? 0,
        operation.name,
        operation.lengthBars ?? 1,
      );
      if (operation.notes?.length) clip.notes = makeNotes(operation.notes);
      for (const lane of operation.drumSteps ?? []) {
        for (const step of lane.steps) {
          const laneIndex = Math.max(0, Math.min(7, Math.round(lane.lane)));
          const stepIndex = Math.max(0, Math.min(15, Math.round(step)));
          clip.drumSteps[laneIndex][stepIndex] = true;
        }
      }
      next = { type: "add_clip", trackId: track.id, clip };
    } else if (operation.type === "duplicate_clip") {
      const track = trackById(project, operation.trackId);
      const source = track.clips.find((clip) => clip.id === operation.clipId);
      if (!source) throw new Error(`Unknown clipId: ${operation.clipId}`);
      next = {
        type: "duplicate_clip",
        trackId: track.id,
        clip: {
          ...structuredClone(source),
          id: runtimeId("clip"),
          name: `${source.name} copy`,
          startBar: operation.startBar ?? source.startBar + source.lengthBars,
          notes: source.notes.map((note) => ({ ...note, id: runtimeId("note") })),
        },
      };
    } else if (operation.type === "update_clip" || operation.type === "remove_clip") {
      const track = trackById(project, operation.trackId);
      clipIdFor(track, operation.clipId);
      next = operation;
    } else if (operation.type === "add_notes") {
      const track = trackById(project, operation.trackId);
      next = {
        type: "add_notes",
        trackId: track.id,
        clipId: clipIdFor(track, operation.clipId),
        notes: makeNotes(operation.notes),
      };
    } else if (operation.type === "add_chord") {
      const track = trackById(project, operation.trackId);
      if (!operation.pitches.length) throw new Error("add_chord.pitches must not be empty.");
      next = {
        type: "add_notes",
        trackId: track.id,
        clipId: clipIdFor(track, operation.clipId),
        notes: makeNotes(
          operation.pitches.map((pitch) => ({
            step: operation.step,
            pitch,
            lengthSteps: operation.lengthSteps,
            velocity: operation.velocity,
          })),
        ),
      };
    } else if (operation.type === "update_note") {
      const track = trackById(project, operation.trackId);
      next = { ...operation, clipId: clipIdFor(track, operation.clipId) };
    } else if (operation.type === "delete_notes") {
      const track = trackById(project, operation.trackId);
      next = { ...operation, clipId: clipIdFor(track, operation.clipId) };
    } else if (operation.type === "delete_notes_matching") {
      const track = trackById(project, operation.trackId);
      const clipId = clipIdFor(track, operation.clipId);
      const clip = track.clips.find((candidate) => candidate.id === clipId);
      const pitches = operation.pitches ? new Set(operation.pitches) : null;
      next = {
        type: "delete_notes",
        trackId: track.id,
        clipId,
        noteIds: (clip?.notes ?? [])
          .filter(
            (note) =>
              (!pitches || pitches.has(note.pitch)) &&
              (operation.startStep === undefined || note.step >= operation.startStep) &&
              (operation.endStep === undefined || note.step < operation.endStep),
          )
          .map((note) => note.id),
      };
    } else if (operation.type === "clear_notes") {
      const track = trackById(project, operation.trackId);
      const clipId = clipIdFor(track, operation.clipId);
      const clip = track.clips.find((candidate) => candidate.id === clipId);
      next = {
        type: "delete_notes",
        trackId: track.id,
        clipId,
        noteIds: (clip?.notes ?? []).map((note) => note.id),
      };
    } else if (operation.type === "bulk_update_notes") {
      const track = trackById(project, operation.trackId);
      next = { ...operation, clipId: clipIdFor(track, operation.clipId) };
    } else if (operation.type === "update_drum_pad") {
      const track = trackById(project, operation.trackId);
      if (track.kind !== "drum") throw new Error("update_drum_pad requires a drum channel.");
      const sample = operation.sampleId
        ? library.samples.find((candidate) => candidate.id === operation.sampleId)
        : undefined;
      if (operation.sampleId && !sample) throw new Error(`Unknown sampleId: ${operation.sampleId}`);
      next = { ...operation, sampleName: sample?.name };
    } else if (operation.type === "assign_sample") {
      const track = trackById(project, operation.trackId);
      const sample = library.samples.find((candidate) => candidate.id === operation.sampleId);
      if (!sample) throw new Error(`Unknown sampleId: ${operation.sampleId}`);
      next = { ...operation, trackId: track.id, sampleName: sample.name };
    } else if (operation.type === "set_drum_steps") {
      const track = trackById(project, operation.trackId);
      if (track.kind !== "drum") throw new Error("set_drum_steps requires a drum track.");
      next = {
        ...operation,
        clipId: clipIdFor(track, operation.clipId),
        replace: operation.replace ?? true,
      };
    } else if (operation.type === "set_transport") {
      next = operation;
    } else if (operation.type === "trigger_notes") {
      const track = trackById(project, operation.trackId);
      if (track.kind !== "synth") throw new Error("trigger_notes requires a synth channel.");
      next = operation;
    } else if (operation.type === "navigate_plugin_preset") {
      const track = trackById(project, operation.trackId);
      if (track.kind !== "synth") throw new Error("Preset navigation requires a synth channel.");
      next = operation;
    } else if (operation.type === "save_plugin_preset") {
      requirePresetTarget(project, operation.targetId);
      if (!operation.name.trim()) throw new Error("Preset name cannot be empty.");
      next = { ...operation, name: operation.name.trim().slice(0, 80) };
    } else if (operation.type === "apply_plugin_preset") {
      requirePresetTarget(project, operation.targetId);
      if (!(working.userPresets ?? []).some((preset) => preset.id === operation.presetId)) {
        throw new Error(`Unknown presetId: ${operation.presetId}`);
      }
      next = operation;
    } else if (operation.type === "delete_plugin_preset") {
      if (!(working.userPresets ?? []).some((preset) => preset.id === operation.presetId)) {
        throw new Error(`Unknown presetId: ${operation.presetId}`);
      }
      next = operation;
    } else if (
      operation.type === "transport_control" ||
      operation.type === "transport_seek" ||
      operation.type === "transport_set_mode" ||
      operation.type === "piano_roll_auto_trigger" ||
      operation.type === "window_control"
    ) {
      next = operation;
    } else {
      throw new Error("Unsupported edit operation.");
    }
    normalized.push(next);
    const advanced = applyGridlineOperations(working, [next]);
    working.activeProjectId = advanced.activeProjectId;
    working.projects = advanced.projects;
  }
  return normalized;
}

function createCommand(
  summary: string,
  operations: GridlineEditOperation[],
  intent?: string,
): GridlineCommand {
  return {
    protocol: GRIDLINE_COMMAND_PROTOCOL,
    commandId: runtimeId("command"),
    summary: summary.slice(0, 180),
    ...(intent ? { intent } : {}),
    operations,
  };
}

async function queuePublicOperations(
  summary: string,
  requested: PublicEditOperation[],
  intent?: string,
): Promise<MiniAppJsonValue> {
  requireChannelExecution();
  const { library } = await loadCurrentLibrary();
  const operations = normalizeOperations(library, requested);
  const command = createCommand(summary, operations, intent);
  return {
    queued: true,
    commandId: command.commandId,
    summary,
    command,
  } as unknown as MiniAppJsonValue;
}

async function queueGridlineOperations(
  summary: string,
  operations: GridlineEditOperation[],
  intent: string,
  details?: JsonObject,
): Promise<MiniAppJsonValue> {
  requireChannelExecution();
  const { library } = await loadCurrentLibrary();
  const command = createCommand(summary, operations, intent);
  const updated = applyGridlineOperations(library, operations);
  return {
    queued: true,
    commandId: command.commandId,
    summary,
    command,
    ...(details ? { details } : {}),
    project: summarizeProject(activeProject(updated)),
  } as unknown as MiniAppJsonValue;
}

function requireChannelExecution(): void {
  if (!sdk.mcp?.getExecutionContext().channelId) {
    throw new Error("Open Gridline in a channel before asking the assistant to edit it.");
  }
}

function summarizeProject(project: DawProject): JsonObject {
  return {
    id: project.id,
    name: project.name,
    bpm: project.bpm,
    swing: project.swing,
    loop: {
      enabled: project.loopEnabled,
      startBar: project.loopStart,
      endBar: project.loopEnd,
    },
    tracks: project.tracks.map((track, index) => ({
      index,
      id: track.id,
      name: track.name,
      kind: track.kind,
      muted: track.muted,
      solo: track.solo,
      armed: track.armed ?? false,
      color: track.color,
      volume: track.volume,
      pan: track.pan,
      mixerChannelId: track.mixerChannelId,
      instrument: track.kind === "synth" ? track.synth : null,
      clips: track.clips.map((clip) => ({
        id: clip.id,
        name: clip.name,
        startBar: clip.startBar,
        lengthBars: clip.lengthBars,
        notes: clip.notes,
        drumSteps: track.kind === "drum" ? clip.drumSteps : null,
      })),
    })),
    patterns: project.patterns,
    playlistItems: project.playlistItems,
    playlistAudioItems: project.playlistAudioItems,
    playlistAutomationItems: project.playlistAutomationItems ?? [],
    playlistTracks: project.playlistTracks ?? [],
    mixerChannels: [...project.mixerChannels, project.masterChannel].map((channel) => ({
      id: channel.id,
      name: channel.name,
      volume: channel.volume,
      pan: channel.pan,
      muted: channel.muted,
      solo: channel.solo,
      color: channel.color,
      stereoSeparation: channel.stereoSeparation,
      masterSendEnabled: channel.masterSendEnabled,
      sends: channel.sends,
      inserts: channel.inserts,
    })),
  };
}

function summarizePresetTargets(project: DawProject): JsonObject[] {
  const effects = [project.masterChannel, ...project.mixerChannels].flatMap((channel) =>
    channel.inserts.map((plugin) => ({
      id: `insert:${channel.id}:${plugin.id}`,
      kind: "effect",
      label: `${channel.name} / ${plugin.name}`,
      mixerChannelId: channel.id,
      pluginId: plugin.id,
      pluginType: plugin.pluginType,
    })),
  );
  const instruments = project.tracks
    .filter((track) => track.kind === "synth" && track.synth.instrument !== "sampler")
    .map((track) => ({
      id: `instrument:${track.id}`,
      kind: "instrument",
      label: `${track.name} / ${track.synth.instrument}`,
      trackId: track.id,
      instrument: track.synth.instrument,
    }));
  return [...effects, ...instruments];
}

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function decodeBase64(value: string): Uint8Array {
  const input = value.replace(/^data:[^,]+,/u, "").replace(/\s/gu, "");
  const output: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const character of input) {
    if (character === "=") break;
    const index = BASE64_ALPHABET.indexOf(character);
    if (index < 0) throw new Error("midiBase64 is not valid base64.");
    buffer = buffer * 64 + index;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output.push((buffer >> bits) & 255);
      buffer &= (1 << bits) - 1;
    }
  }
  return Uint8Array.from(output);
}

function encodeBase64(bytes: Uint8Array): string {
  let output = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const second = bytes[index + 1];
    const third = bytes[index + 2];
    const packed = (first << 16) | ((second ?? 0) << 8) | (third ?? 0);
    output += BASE64_ALPHABET[(packed >> 18) & 63];
    output += BASE64_ALPHABET[(packed >> 12) & 63];
    output += second === undefined ? "=" : BASE64_ALPHABET[(packed >> 6) & 63];
    output += third === undefined ? "=" : BASE64_ALPHABET[packed & 63];
  }
  return output;
}

function midiNote(pitch: number, step: number, lengthSteps: number, velocity: number): NoteInput {
  return { pitch, step, lengthSteps, velocity };
}

function importMidiOperations(
  library: ProjectLibrary,
  arguments_: ImportMidiArguments,
): GridlineEditOperation[] {
  const midi = parseStandardMidi(decodeBase64(arguments_.midiBase64));
  const ticksPerStep = midi.ppq / 4;
  if (!Number.isFinite(ticksPerStep) || ticksPerStep <= 0) throw new Error("Invalid MIDI timing.");
  const sourceTracks = midi.tracks.filter((track) => track.notes.length > 0);
  if (sourceTracks.length === 0) throw new Error("The MIDI file contains no note events.");
  const project = activeProject(library);
  const startBar = Math.max(0, Math.min(MAX_BARS - 1, Math.round(arguments_.startBar ?? 0)));
  const operations: GridlineEditOperation[] = [];

  for (const [sourceIndex, source] of sourceTracks.entries()) {
    const notes = makeNotes(
      source.notes.map((note) =>
        midiNote(
          note.pitch,
          Math.max(0, note.ticks / ticksPerStep),
          Math.max(0.01, note.durationTicks / ticksPerStep),
          Math.max(0.01, Math.min(1, note.velocity)),
        ),
      ),
    );
    const lastStep = Math.max(...notes.map((note) => note.step + note.lengthSteps));
    const lengthBars = Math.max(
      1,
      Math.min(MAX_BARS - startBar, Math.ceil(lastStep / STEPS_PER_BAR)),
    );
    if (arguments_.mode === "target-track" && sourceIndex === 0) {
      if (!arguments_.targetTrackId)
        throw new Error("targetTrackId is required for target-track mode.");
      const track = trackById(project, arguments_.targetTrackId);
      if (arguments_.targetClipId) {
        const clipId = clipIdFor(track, arguments_.targetClipId);
        const clip = track.clips.find((candidate) => candidate.id === clipId);
        if (!clip) throw new Error(`Unknown targetClipId: ${arguments_.targetClipId}`);
        const offset = (startBar - clip.startBar) * STEPS_PER_BAR;
        const shifted = notes.map((note) => ({ ...note, step: Math.max(0, note.step + offset) }));
        operations.push({ type: "add_notes", trackId: track.id, clipId, notes: shifted });
        operations.push({
          type: "update_clip",
          trackId: track.id,
          clipId,
          lengthBars: Math.max(
            clip.lengthBars,
            Math.ceil(
              Math.max(...shifted.map((note) => note.step + note.lengthSteps)) / STEPS_PER_BAR,
            ),
          ),
        });
        break;
      }
      const clip = createAssistantClip(
        runtimeId("clip"),
        track.kind,
        startBar,
        source.name || arguments_.fileName || "Imported MIDI",
        lengthBars,
      );
      clip.notes = notes;
      operations.push({ type: "add_clip", trackId: track.id, clip });
      break;
    }
    const track = createAssistantTrack(
      runtimeId("track"),
      runtimeId("clip"),
      "synth",
      project.tracks.length + sourceIndex,
      source.name || `${arguments_.fileName || "MIDI"} ${sourceIndex + 1}`,
    );
    track.clips[0].name = source.name || "Imported MIDI";
    track.clips[0].startBar = startBar;
    track.clips[0].lengthBars = lengthBars;
    track.clips[0].notes = notes;
    operations.push({ type: "add_track", track });
  }
  if (midi.bpm) operations.push({ type: "set_transport", bpm: midi.bpm });
  return operations;
}

function exportProjectMidi(project: DawProject): Uint8Array {
  const ppq = 480;
  const ticksPerStep = ppq / 4;
  const drumPitches = [36, 38, 39, 42, 46, 45, 37, 49];
  const tracks: StandardMidiTrack[] = [];
  for (const source of project.tracks) {
    const target: StandardMidiTrack = { name: source.name, notes: [] };
    for (const clip of source.clips) {
      if (source.kind === "synth") {
        for (const note of clip.notes) {
          target.notes.push({
            pitch: note.pitch,
            ticks: (clip.startBar * 16 + note.step) * ticksPerStep,
            durationTicks: note.lengthSteps * ticksPerStep,
            velocity: note.velocity,
          });
        }
      } else {
        for (let bar = 0; bar < clip.lengthBars; bar += 1) {
          for (const [lane, steps] of clip.drumSteps.entries()) {
            for (const [step, enabled] of steps.entries()) {
              if (!enabled) continue;
              target.notes.push({
                pitch: drumPitches[lane],
                ticks: (clip.startBar * 16 + bar * 16 + step) * ticksPerStep,
                durationTicks: ticksPerStep,
                velocity: source.pads[lane]?.volume ?? 0.85,
              });
            }
          }
        }
      }
    }
    tracks.push(target);
  }
  return writeStandardMidi({ ppq, bpm: project.bpm, tracks });
}

export const mcpServer = defineMcpServer({
  tools: {
    get_composition_guide: {
      description:
        "Read Gridline's high-level songwriting vocabulary, musical modes, effect-chain recipes, and recommended composition workflow.",
      inputSchema: { type: "object", additionalProperties: false },
      execute() {
        return {
          timing: {
            stepsPerBar: STEPS_PER_BAR,
            guidance:
              "One step is a sixteenth note. Inspect get_project first, use exact track/clip/channel ids, and commit one complete musical idea per tool call.",
          },
          keys: MUSICAL_KEYS,
          modes: MUSICAL_MODES,
          effectChainRecipes: EFFECT_CHAIN_RECIPES,
          workflow: [
            "Use create_song for project structure and arrangement sections.",
            "Use compose_chord_progression before melody so harmony is explicit.",
            "Use compose_arpeggio for motion derived from the same progression.",
            "Use compose_melody with a short motif and deterministic seed for repeatable variation.",
            "Use build_effect_chain only after checking routing and leaving master headroom.",
            "Read the resulting project and audition it with control_transport or auto_trigger_piano_roll.",
          ],
        } as unknown as MiniAppJsonValue;
      },
    },
    create_song: {
      description:
        "Create an undoable song scaffold with named sections, playlist placement, tracks, tempo, and loop bounds. Set replaceExisting only when the user asked for a fresh song.",
      inputSchema: {
        type: "object",
        properties: {
          title: { type: "string", minLength: 1, maxLength: 80 },
          bpm: { type: "integer", minimum: 40, maximum: 240 },
          replaceExisting: { type: "boolean" },
          sections: {
            type: "array",
            minItems: 1,
            maxItems: 16,
            items: {
              type: "object",
              properties: {
                name: { type: "string", minLength: 1, maxLength: 80 },
                bars: { type: "integer", minimum: 1, maximum: MAX_BARS },
              },
              required: ["name", "bars"],
              additionalProperties: false,
            },
          },
          tracks: {
            type: "array",
            minItems: 1,
            maxItems: 16,
            items: {
              type: "object",
              properties: {
                name: { type: "string", minLength: 1, maxLength: 80 },
                kind: { enum: ["drum", "synth"] },
                instrument: {
                  enum: ["monolite", "gridline-simple-synth", "webler", "siren", "sampler"],
                },
              },
              required: ["name", "kind"],
              additionalProperties: false,
            },
          },
        },
        required: ["title", "bpm", "sections", "tracks"],
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const args = rawArguments as unknown as SongScaffoldInput;
        const { library } = await loadCurrentLibrary();
        const project = activeProject(library);
        const operations = createSongScaffoldOperations(project, args, runtimeId);
        return queueGridlineOperations(
          `Created song scaffold: ${args.title}`,
          operations,
          "composition.song.create",
          {
            sections: args.sections.length,
            tracks: args.tracks.length,
            replaceExisting: args.replaceExisting ?? false,
          },
        );
      },
    },
    generate_song: {
      description:
        "Generate one complete, undoable song command: arrangement sections, drums, bass, chords, lead melody, and arpeggio. Use replaceExisting only for an explicitly requested fresh project.",
      inputSchema: {
        type: "object",
        properties: {
          title: { type: "string", minLength: 1, maxLength: 80 },
          bpm: { type: "integer", minimum: 40, maximum: 240 },
          key: { enum: MUSICAL_KEYS },
          mode: { enum: ["major", "minor", "dorian", "mixolydian"] },
          degrees: {
            type: "array",
            minItems: 1,
            maxItems: 16,
            items: { type: "integer", minimum: 1, maximum: 7 },
          },
          style: { enum: ["pop", "house", "hip-hop", "techno", "ambient"] },
          replaceExisting: { type: "boolean" },
          sections: {
            type: "array",
            minItems: 1,
            maxItems: 16,
            items: {
              type: "object",
              properties: {
                name: { type: "string", minLength: 1, maxLength: 80 },
                bars: { type: "integer", minimum: 1, maximum: 64 },
              },
              required: ["name", "bars"],
              additionalProperties: false,
            },
          },
        },
        required: ["title", "bpm", "key", "mode", "degrees", "sections"],
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const args = rawArguments as unknown as CompleteSongInput;
        const { library } = await loadCurrentLibrary();
        const project = activeProject(library);
        const operations = createCompleteSongOperations(project, args, runtimeId);
        return queueGridlineOperations(
          `Generated complete song: ${args.title}`,
          operations,
          "composition.song.generate",
          {
            key: args.key,
            mode: args.mode,
            progression: args.degrees,
            style: args.style ?? "pop",
            sections: args.sections.map((section) => section.name),
          },
        );
      },
    },
    compose_chord_progression: {
      description:
        "Generate diatonic triads, sevenths, or power chords with inversions and close/open voicing, then add them to one piano-roll clip atomically.",
      inputSchema: {
        type: "object",
        properties: {
          trackId: { type: "string" },
          clipId: { type: "string" },
          key: { enum: MUSICAL_KEYS },
          mode: { enum: ["major", "minor", "dorian", "mixolydian"] },
          degrees: {
            type: "array",
            minItems: 1,
            maxItems: 16,
            items: { type: "integer", minimum: 1, maximum: 7 },
          },
          octave: { type: "integer", minimum: 0, maximum: 7 },
          barsPerChord: { type: "number", minimum: 0.25, maximum: 8 },
          repeats: { type: "integer", minimum: 1, maximum: 32 },
          chordType: { enum: ["triad", "seventh", "power"] },
          inversion: { type: "integer", minimum: 0, maximum: 3 },
          voicing: { enum: ["close", "open"] },
          velocity: { type: "number", minimum: 0.01, maximum: 1 },
          replace: { type: "boolean" },
        },
        required: ["trackId", "key", "mode", "degrees"],
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const args = rawArguments as unknown as ChordProgressionInput & {
          trackId: string;
          clipId?: string;
          replace?: boolean;
        };
        const notes = generateChordProgression(args);
        const operations: PublicEditOperation[] = [
          ...(args.replace
            ? [{ type: "clear_notes" as const, trackId: args.trackId, clipId: args.clipId }]
            : []),
          { type: "add_notes", trackId: args.trackId, clipId: args.clipId, notes },
        ];
        return queuePublicOperations(
          `Generated ${args.key} ${args.mode} chord progression`,
          operations,
          "composition.chords.generate",
        );
      },
    },
    compose_melody: {
      description:
        "Generate a deterministic, scale-aware melody with selectable rhythm, contour, density, and an optional degree motif. Adds all notes atomically.",
      inputSchema: {
        type: "object",
        properties: {
          trackId: { type: "string" },
          clipId: { type: "string" },
          key: { enum: MUSICAL_KEYS },
          mode: { enum: MUSICAL_MODES },
          bars: { type: "integer", minimum: 1, maximum: 32 },
          octave: { type: "integer", minimum: 0, maximum: 7 },
          density: { type: "number", minimum: 0.05, maximum: 1 },
          rhythm: { enum: ["eighths", "sixteenths", "syncopated", "sparse"] },
          contour: { enum: ["rising", "falling", "arch", "wave", "random"] },
          motifDegrees: {
            type: "array",
            minItems: 1,
            maxItems: 32,
            description: "Scale degrees; use 0 for a rest.",
            items: { type: "integer", minimum: -7, maximum: 14 },
          },
          velocity: { type: "number", minimum: 0.01, maximum: 1 },
          seed: { type: "string", maxLength: 100 },
          replace: { type: "boolean" },
        },
        required: ["trackId", "key", "mode"],
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const args = rawArguments as unknown as MelodyInput & {
          trackId: string;
          clipId?: string;
          replace?: boolean;
        };
        const notes = generateMelody(args);
        const operations: PublicEditOperation[] = [
          ...(args.replace
            ? [{ type: "clear_notes" as const, trackId: args.trackId, clipId: args.clipId }]
            : []),
          { type: "add_notes", trackId: args.trackId, clipId: args.clipId, notes },
        ];
        return queuePublicOperations(
          `Generated ${args.key} ${args.mode} melody`,
          operations,
          "composition.melody.generate",
        );
      },
    },
    compose_arpeggio: {
      description:
        "Generate an arpeggio from a diatonic progression with rate, gate, octave span, pattern, inversion, and deterministic randomization controls.",
      inputSchema: {
        type: "object",
        properties: {
          trackId: { type: "string" },
          clipId: { type: "string" },
          key: { enum: MUSICAL_KEYS },
          mode: { enum: ["major", "minor", "dorian", "mixolydian"] },
          degrees: {
            type: "array",
            minItems: 1,
            maxItems: 16,
            items: { type: "integer", minimum: 1, maximum: 7 },
          },
          octave: { type: "integer", minimum: 0, maximum: 7 },
          barsPerChord: { type: "number", minimum: 0.25, maximum: 8 },
          repeats: { type: "integer", minimum: 1, maximum: 32 },
          chordType: { enum: ["triad", "seventh", "power"] },
          inversion: { type: "integer", minimum: 0, maximum: 3 },
          rateSteps: { type: "number", minimum: 0.25, maximum: 8 },
          gate: { type: "number", minimum: 0.05, maximum: 1 },
          octaves: { type: "integer", minimum: 1, maximum: 4 },
          pattern: { enum: ["up", "down", "up-down", "outside-in", "random"] },
          velocity: { type: "number", minimum: 0.01, maximum: 1 },
          seed: { type: "string", maxLength: 100 },
          replace: { type: "boolean" },
        },
        required: ["trackId", "key", "mode", "degrees"],
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const args = rawArguments as unknown as ArpeggioInput & {
          trackId: string;
          clipId?: string;
          replace?: boolean;
        };
        const notes = generateArpeggio(args);
        const operations: PublicEditOperation[] = [
          ...(args.replace
            ? [{ type: "clear_notes" as const, trackId: args.trackId, clipId: args.clipId }]
            : []),
          { type: "add_notes", trackId: args.trackId, clipId: args.clipId, notes },
        ];
        return queuePublicOperations(
          `Generated ${args.key} ${args.mode} arpeggio`,
          operations,
          "composition.arp.generate",
        );
      },
    },
    build_effect_chain: {
      description:
        "Build one curated, gain-conscious effect chain on a mixer channel. Returns the stage order and rationale; optionally replaces existing inserts.",
      inputSchema: {
        type: "object",
        properties: {
          mixerChannelId: { type: "string" },
          recipeId: { enum: EFFECT_CHAIN_RECIPES.map((recipe) => recipe.id) },
          replaceExisting: { type: "boolean" },
        },
        required: ["mixerChannelId", "recipeId"],
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const args = rawArguments as unknown as {
          mixerChannelId: string;
          recipeId: string;
          replaceExisting?: boolean;
        };
        const { library } = await loadCurrentLibrary();
        const project = activeProject(library);
        requireMixerChannel(project, args.mixerChannelId);
        const channel =
          args.mixerChannelId === "master"
            ? project.masterChannel
            : project.mixerChannels.find((candidate) => candidate.id === args.mixerChannelId);
        if (!channel) throw new Error(`Unknown mixerChannelId: ${args.mixerChannelId}`);
        const recipe = effectChainRecipe(args.recipeId);
        const operations: GridlineEditOperation[] = [
          ...(args.replaceExisting
            ? channel.inserts.map((plugin) => ({
                type: "remove_plugin" as const,
                mixerChannelId: channel.id,
                pluginId: plugin.id,
              }))
            : []),
          ...recipe.stages.map((stage, index) => {
            const plugin = createAssistantPlugin(runtimeId("plugin"), stage.pluginType);
            for (const [id, value] of Object.entries(stage.parameters)) {
              if (!(id in plugin.parameters)) {
                throw new Error(
                  `${recipe.id} references unknown ${stage.pluginType} parameter ${id}.`,
                );
              }
              plugin.parameters[id] = value;
            }
            return {
              type: "add_plugin" as const,
              mixerChannelId: channel.id,
              plugin,
              index: args.replaceExisting ? index : channel.inserts.length + index,
            };
          }),
        ];
        return queueGridlineOperations(
          `Built ${recipe.name} on ${channel.name}`,
          operations,
          "mixer.effect_chain.create",
          {
            recipeId: recipe.id,
            description: recipe.description,
            stages: recipe.stages.map((stage) => ({
              pluginType: stage.pluginType,
              purpose: stage.purpose,
            })),
          },
        );
      },
    },
    list_actions: {
      description:
        "List Gridline's canonical event vocabulary and whether each action is implemented or reserved for future GUI/functionality work.",
      inputSchema: { type: "object", additionalProperties: false },
      execute() {
        return {
          count: GRIDLINE_ACTION_CATALOG.length,
          implemented: GRIDLINE_ACTION_CATALOG.filter((entry) => entry.status === "implemented"),
          planned: GRIDLINE_ACTION_CATALOG.filter((entry) => entry.status === "planned"),
        } as unknown as MiniAppJsonValue;
      },
    },
    get_project: {
      description:
        "Read Gridline's current project, tracks, clips, automation targets and points, complete piano-roll notes, drum grid, tempo, and loop range.",
      inputSchema: { type: "object", additionalProperties: false },
      async execute(_arguments_) {
        const { library } = await loadCurrentLibrary();
        return {
          ...summarizeProject(activeProject(library)),
          samples: library.samples,
          sampleFolders: library.sampleFolders,
          userPresets: library.userPresets ?? [],
          runtime: library.runtime ?? null,
        } as unknown as MiniAppJsonValue;
      },
    },
    get_transport: {
      description:
        "Read current play/pause/record state, pattern/song mode, position, song length, tempo, swing, and loop settings.",
      inputSchema: { type: "object", additionalProperties: false },
      async execute() {
        const { library } = await loadCurrentLibrary();
        const project = activeProject(library);
        const fallbackLength = Math.max(
          STEPS_PER_BAR,
          ...project.playlistItems.map((item) => (item.startBar + item.lengthBars) * STEPS_PER_BAR),
          ...project.playlistAudioItems.map(
            (item) => (item.startBar + item.lengthBars) * STEPS_PER_BAR,
          ),
          ...(project.playlistAutomationItems ?? []).map(
            (item) => (item.startBar + item.lengthBars) * STEPS_PER_BAR,
          ),
        );
        return {
          playing: library.runtime?.playing ?? false,
          recording: library.runtime?.recording ?? false,
          mode: library.runtime?.playbackMode ?? "song",
          positionStep: library.runtime?.positionStep ?? 0,
          songLengthSteps: library.runtime?.songLengthSteps ?? fallbackLength,
          bpm: project.bpm,
          swing: project.swing,
          loopEnabled: project.loopEnabled,
          loopStartStep: project.loopStart * STEPS_PER_BAR,
          loopEndStep: project.loopEnd * STEPS_PER_BAR,
          updatedAt: library.runtime?.updatedAt ?? null,
        } as MiniAppJsonValue;
      },
    },
    control_transport: {
      description:
        "Control playback/recording, seek in sixteenth-note steps, select pattern/song mode, and set tempo, swing, or loop settings in one atomic command.",
      inputSchema: {
        type: "object",
        properties: {
          action: { enum: ["play", "pause", "stop", "toggle-recording"] },
          positionStep: { type: "number", minimum: 0 },
          mode: { enum: ["pattern", "song"] },
          bpm: { type: "number", minimum: 40, maximum: 240 },
          swing: { type: "number", minimum: 0, maximum: 0.6 },
          loopEnabled: { type: "boolean" },
          loopStart: { type: "number", minimum: 0 },
          loopEnd: { type: "number", minimum: 0 },
        },
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const args = rawArguments as unknown as {
          action?: "play" | "pause" | "stop" | "toggle-recording";
          positionStep?: number;
          mode?: "pattern" | "song";
          bpm?: number;
          swing?: number;
          loopEnabled?: boolean;
          loopStart?: number;
          loopEnd?: number;
        };
        const operations: PublicEditOperation[] = [];
        if (args.action) operations.push({ type: "transport_control", action: args.action });
        if (args.positionStep !== undefined)
          operations.push({ type: "transport_seek", step: args.positionStep });
        if (args.mode) operations.push({ type: "transport_set_mode", mode: args.mode });
        if (
          args.bpm !== undefined ||
          args.swing !== undefined ||
          args.loopEnabled !== undefined ||
          args.loopStart !== undefined ||
          args.loopEnd !== undefined
        ) {
          operations.push({
            type: "set_transport",
            bpm: args.bpm,
            swing: args.swing,
            loopEnabled: args.loopEnabled,
            loopStart: args.loopStart,
            loopEnd: args.loopEnd,
          });
        }
        if (!operations.length) throw new Error("Specify at least one transport change.");
        return queuePublicOperations("Controlled transport", operations);
      },
    },
    list_channels: {
      description:
        "List Channel Rack channels and their routing, properties, arm state, pads, synth, and clips.",
      inputSchema: { type: "object", additionalProperties: false },
      async execute() {
        const { library } = await loadCurrentLibrary();
        return summarizeProject(activeProject(library)).tracks as MiniAppJsonValue;
      },
    },
    get_step_grid: {
      description: "Read one Channel Rack clip's complete step-sequencer grid.",
      inputSchema: {
        type: "object",
        properties: { trackId: { type: "string" }, clipId: { type: "string" } },
        required: ["trackId"],
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const args = rawArguments as unknown as { trackId: string; clipId?: string };
        const { library } = await loadCurrentLibrary();
        const track = trackById(activeProject(library), args.trackId);
        const clipId = clipIdFor(track, args.clipId);
        const clip = track.clips.find((candidate) => candidate.id === clipId);
        return { trackId: track.id, clipId, lanes: clip?.drumSteps ?? [] } as MiniAppJsonValue;
      },
    },
    get_piano_roll: {
      description: "Read all precise-timing MIDI notes and properties in a piano-roll clip.",
      inputSchema: {
        type: "object",
        properties: { trackId: { type: "string" }, clipId: { type: "string" } },
        required: ["trackId"],
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const args = rawArguments as unknown as { trackId: string; clipId?: string };
        const { library } = await loadCurrentLibrary();
        const track = trackById(activeProject(library), args.trackId);
        const clipId = clipIdFor(track, args.clipId);
        const clip = track.clips.find((candidate) => candidate.id === clipId);
        return {
          trackId: track.id,
          clipId,
          notes: clip?.notes ?? [],
        } as unknown as MiniAppJsonValue;
      },
    },
    trigger_midi_notes: {
      description: "Trigger one or more MIDI pitches on a synth channel in real time.",
      inputSchema: {
        type: "object",
        properties: {
          trackId: { type: "string" },
          pitches: {
            type: "array",
            minItems: 1,
            items: { type: "integer", minimum: 0, maximum: 127 },
          },
          velocity: { type: "number", minimum: 0.01, maximum: 1 },
          durationMs: { type: "integer", minimum: 20, maximum: 30000 },
        },
        required: ["trackId", "pitches"],
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const args = rawArguments as unknown as {
          trackId: string;
          pitches: number[];
          velocity?: number;
          durationMs?: number;
        };
        return queuePublicOperations("Triggered MIDI notes", [{ type: "trigger_notes", ...args }]);
      },
    },
    get_plugin_info: {
      description:
        "Query a mixer effect or instrument, including current values and the complete parameter id list.",
      inputSchema: {
        type: "object",
        properties: {
          mixerChannelId: { type: "string" },
          pluginId: { type: "string" },
          trackId: { type: "string" },
        },
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const args = rawArguments as unknown as {
          mixerChannelId?: string;
          pluginId?: string;
          trackId?: string;
        };
        const { library } = await loadCurrentLibrary();
        const project = activeProject(library);
        if (args.trackId) {
          const track = trackById(project, args.trackId);
          const parameterDefinitions = instrumentAutomationParameters(track);
          return {
            kind: "instrument",
            trackId: track.id,
            instrument: track.synth.instrument,
            values: track.synth,
            parameterIds: parameterDefinitions.map((parameter) => parameter.id),
            parameterDefinitions,
          } as unknown as MiniAppJsonValue;
        }
        if (!args.mixerChannelId || !args.pluginId)
          throw new Error("Provide trackId or mixerChannelId plus pluginId.");
        requireMixerChannel(project, args.mixerChannelId);
        const channel =
          args.mixerChannelId === "master"
            ? project.masterChannel
            : project.mixerChannels.find((entry) => entry.id === args.mixerChannelId);
        const plugin = channel?.inserts.find((entry) => entry.id === args.pluginId);
        if (!plugin) throw new Error(`Unknown pluginId: ${args.pluginId}`);
        const parameterDefinitions = insertAutomationParameters(plugin);
        return {
          kind: "effect",
          ...plugin,
          parameterIds: parameterDefinitions.map((parameter) => parameter.id),
          parameterDefinitions,
        } as unknown as MiniAppJsonValue;
      },
    },
    list_plugin_presets: {
      description:
        "List preset-capable plugin targets and saved user presets. Use the returned target and preset ids with the preset tools.",
      inputSchema: { type: "object", additionalProperties: false },
      async execute() {
        const { library } = await loadCurrentLibrary();
        return {
          targets: summarizePresetTargets(activeProject(library)),
          presets: library.userPresets ?? [],
        } as unknown as MiniAppJsonValue;
      },
    },
    save_plugin_preset: {
      description: "Save a target's current parameters as one undoable user-preset action.",
      inputSchema: {
        type: "object",
        properties: { targetId: { type: "string" }, name: { type: "string" } },
        required: ["targetId", "name"],
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const args = rawArguments as unknown as { targetId: string; name: string };
        return queuePublicOperations("Saved a plugin preset", [
          { type: "save_plugin_preset", ...args },
        ]);
      },
    },
    apply_plugin_preset: {
      description: "Apply a saved user preset to a compatible target as one atomic action.",
      inputSchema: {
        type: "object",
        properties: { targetId: { type: "string" }, presetId: { type: "string" } },
        required: ["targetId", "presetId"],
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const args = rawArguments as unknown as { targetId: string; presetId: string };
        return queuePublicOperations("Applied a plugin preset", [
          { type: "apply_plugin_preset", ...args },
        ]);
      },
    },
    delete_plugin_preset: {
      description: "Delete a saved user preset as one undoable action.",
      inputSchema: {
        type: "object",
        properties: { presetId: { type: "string" } },
        required: ["presetId"],
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const args = rawArguments as unknown as { presetId: string };
        return queuePublicOperations("Deleted a plugin preset", [
          { type: "delete_plugin_preset", ...args },
        ]);
      },
    },
    navigate_plugin_preset: {
      description: "Select the next or previous available preset for a synth instrument channel.",
      inputSchema: {
        type: "object",
        properties: { trackId: { type: "string" }, direction: { enum: ["next", "previous"] } },
        required: ["trackId", "direction"],
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const args = rawArguments as unknown as { trackId: string; direction: "next" | "previous" };
        return queuePublicOperations("Navigated instrument preset", [
          { type: "navigate_plugin_preset", ...args },
        ]);
      },
    },
    auto_trigger_piano_roll: {
      description:
        "Start the active piano-roll pattern from step zero (the same action as Cmd+Opt+Y on macOS or Ctrl+Alt+Y on Windows).",
      inputSchema: { type: "object", additionalProperties: false },
      execute() {
        return queuePublicOperations("Auto-triggered the active piano roll", [
          { type: "piano_roll_auto_trigger" },
        ]);
      },
    },
    edit_project: {
      description: EDIT_OPERATION_DESCRIPTION,
      inputSchema: {
        type: "object",
        properties: {
          summary: { type: "string", description: "Short user-visible audit summary." },
          operations: { type: "array", minItems: 1, items: { type: "object" } },
        },
        required: ["operations"],
        additionalProperties: false,
      },
      async execute(rawArguments) {
        requireChannelExecution();
        const arguments_ = rawArguments as unknown as EditProjectArguments;
        const { library } = await loadCurrentLibrary();
        const operations = normalizeOperations(library, arguments_.operations);
        const summary = arguments_.summary?.trim() || `Applied ${operations.length} song edit(s)`;
        const command = createCommand(summary, operations);
        const updated = applyGridlineOperations(library, operations);
        return {
          queued: true,
          commandId: command.commandId,
          summary,
          command,
          project: summarizeProject(activeProject(updated)),
        } as unknown as MiniAppJsonValue;
      },
    },
    import_midi: {
      description:
        "Import a standard .mid/.midi file supplied as base64. Creates synth tracks for MIDI tracks, or adds the first MIDI track as a clip on targetTrackId.",
      inputSchema: {
        type: "object",
        properties: {
          midiBase64: { type: "string" },
          fileName: { type: "string" },
          mode: { enum: ["new-tracks", "target-track"] },
          targetTrackId: { type: "string" },
          targetClipId: { type: "string" },
          startBar: { type: "integer", minimum: 0, maximum: MAX_BARS - 1 },
        },
        required: ["midiBase64"],
        additionalProperties: false,
      },
      async execute(rawArguments) {
        requireChannelExecution();
        const arguments_ = rawArguments as unknown as ImportMidiArguments;
        const { library } = await loadCurrentLibrary();
        const operations = importMidiOperations(library, arguments_);
        const summary = `Imported ${arguments_.fileName || "MIDI"} into ${operations.filter((operation) => operation.type === "add_track" || operation.type === "add_clip").length} track(s)`;
        const command = createCommand(summary, operations);
        return {
          queued: true,
          commandId: command.commandId,
          summary,
          command,
        } as unknown as MiniAppJsonValue;
      },
    },
    export_midi: {
      description:
        "Export the current Gridline project as a standard MIDI file. Returns filename, MIME type, and base64 bytes.",
      inputSchema: {
        type: "object",
        properties: { projectId: { type: "string" } },
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const arguments_ = rawArguments as unknown as ExportMidiArguments;
        const { library } = await loadCurrentLibrary();
        const project = arguments_.projectId
          ? library.projects.find((candidate) => candidate.id === arguments_.projectId)
          : activeProject(library);
        if (!project) throw new Error(`Unknown projectId: ${arguments_.projectId}`);
        const bytes = exportProjectMidi(project);
        const safeName = project.name.replace(/[^a-z0-9_-]+/giu, "-").replace(/^-|-$/gu, "");
        return {
          fileName: `${safeName || "gridline-song"}.mid`,
          mimeType: "audio/midi",
          byteLength: bytes.length,
          base64: encodeBase64(bytes),
        };
      },
    },
    get_action_log: {
      description:
        "Read Gridline's append-only action journal, including human and assistant intent, undo/redo events, reversible patches, sequence numbers, and hash-chain links.",
      inputSchema: {
        type: "object",
        properties: { limit: { type: "integer", minimum: 1, maximum: 200 } },
        additionalProperties: false,
      },
      async execute(rawArguments) {
        const arguments_ = rawArguments as unknown as { limit?: number };
        const { library } = await loadCurrentLibrary();
        const limit = Math.max(1, Math.min(200, Math.round(arguments_.limit ?? 50)));
        const events = (library.actionLog ?? []).slice(-limit);
        return {
          count: library.actionLog?.length ?? 0,
          returned: events.length,
          events,
          chainHead: events.at(-1)?.hash ?? null,
          chainValid: verifyActionChain(library.actionLog ?? []),
        } as unknown as MiniAppJsonValue;
      },
    },
  },
});
