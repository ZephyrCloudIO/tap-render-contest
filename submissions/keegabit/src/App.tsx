import { Button, HTMLSelect, InputGroup, Menu, MenuItem, Slider, Switch } from "@blueprintjs/core";
import type { AudioGraphProject } from "@tap-daw/audio-graph";
import {
  type CommandIntent,
  FL_STUDIO_DEFAULT_KEYBINDINGS,
  type Keybinding,
  KeybindingManager,
} from "@tap-daw/keybindings";
import type { PlaylistChange, PlaylistClip, PlaylistTrack } from "@tap-daw/playlist";
import { DELAY_TIME_PRESETS, formatDelayTime } from "@tap-daw/vst-delay/parameters";
import { MONOLITE_PARAMETERS } from "@tap-daw/vst-monolite/parameters";
import { SIMPLE_SYNTH_PARAMETERS } from "@tap-daw/vst-simple-synth/parameters";
import type { SirenInstrumentState } from "@tap-daw/vst-siren/host";
import { SIREN_STATE_SCHEMA_VERSION, SIREN_WAM_PARAMETERS } from "@tap-daw/vst-siren/parameters";
import {
  createParameterActionRegistry,
  PARAMETER_CONTEXT_REQUEST_EVENT,
  type ParameterActionContext,
  type ParameterContextAction,
  type ParameterContextTarget,
  PLUGIN_PRESET_APPLY_END_EVENT,
  PLUGIN_PRESET_APPLY_START_EVENT,
  type WamParameterActionDefinition,
} from "@tap-daw/vst-ui-kit";
import { WEBLER_PARAMETERS } from "@tap-daw/vst-webler";
import { sdk } from "@theaiplatform/miniapp-sdk/sdk";
import {
  type ChangeEvent,
  lazy,
  type DragEvent as ReactDragEvent,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type ActionIntent,
  canRedoLibrary,
  canUndoLibrary,
  commitLibraryAction,
  recordLibraryIntent,
  redoLibraryAction,
  undoLibraryAction,
} from "./actionJournal";
import {
  applyGridlineOperations,
  type GridlineEditOperation,
  isRuntimeGridlineOperation,
  unseenGridlineCommands,
} from "./assistantProtocol";
import { AudioEngine } from "./audioEngine";
import {
  analyzeCapturedAudio,
  audioExportFilename,
  type CapturedAudio,
  createAudioWaveformPreview,
  createForwardRenderPlan,
  encodeMp3,
  encodeWav,
  type ForwardRenderOptions,
  renderProjectOffline,
} from "./audioExport";
import { createParameterAutomationItem } from "./automation";
import { automationTargetLabel } from "./automationEditorModel";
import {
  DRUM_LANE_PITCHES,
  drumLaneForPitch,
  drumStepsAsMidiNotes,
  parseDrumStepNoteId,
} from "./channelRackNotes";
import {
  AudioGraphWindow,
  AutomationEditorWindow,
  ChannelRackWindow,
  MixerWindow,
  PianoRollWindow,
  PlaylistWindow,
  PluginBrowserWindow,
} from "./components/DawWindows";
import { FeedbackPanel } from "./components/FeedbackPanel";
import {
  FloatingWindow,
  fitWindowGeometryToEditor,
  pluginEditorWindowSize,
  type WindowGeometry,
  windowHasFocus,
} from "./components/FloatingWindow";
import { MixerInsertStrip, type MixerRouteAction } from "./components/MixerInsertStrip";
import { ConnectedMasterMeter, MixerMeterProvider } from "./components/MixerMeters";
import {
  PlayheadChannelRack,
  PlayheadPatternPlaylist,
  PlayheadTransportHeader,
} from "./components/PlayheadConnectedViews";
import { type BrowserImportFile, PluginBrowser } from "./components/PluginBrowser";
import { RenderDialog, type RenderDialogResult } from "./components/RenderDialog";
import type { DawWindowId } from "./components/TransportHeader";
import { useLibraryPersistence } from "./hooks/useLibraryPersistence";
import { useMidiController } from "./hooks/useMidiController";
import {
  useMixerChannelOptions,
  useStableMixerRoutingSource,
} from "./hooks/useMixerChannelOptions";
import { useStableEventHandlers } from "./hooks/useStableEventHandlers";
import { useKeybindingCommands, useStudioGlobalInputs } from "./hooks/useStudioGlobalInputs";
import { instrumentDefinition } from "./instruments";
import { isMidiFile, parseMidiPattern } from "./midiImport";
import { samplePreviewItems } from "./midiPreview";
import {
  type AudioAsset,
  type AudioPluginType,
  type Clip,
  createClip,
  createMixerChannel,
  createPatternGroup,
  createPlaylistAudioItem,
  createPlaylistItem,
  createTrack,
  type DawProject,
  type DrumPad,
  ensurePatternTrackClips,
  MAX_BARS,
  type MidiClipboardPayload,
  type MidiNote,
  type MixerChannel,
  type MixerSend,
  makeId,
  type PatternGroup,
  type PlaylistAudioItem,
  type PlaylistAutomationItem,
  type PlaylistItem,
  type PluginInstance,
  type ProjectLibrary,
  type SampleFolder,
  STEPS_PER_BAR,
  syncPatternContentLengths,
  type Track,
  type TrackKind,
  toggleMixerSend,
} from "./model";
import { recordComponentRender } from "./performanceInstrumentation";
import { PlayheadProvider, PlayheadStore, usePlayheadStep } from "./playheadStore";
import { createPluginInstance, PLUGIN_CATALOG, pluginDefinition } from "./plugins";
import { posthog } from "./posthog";
import {
  createUserPreset,
  loadUserPresets,
  type PluginPresetTarget,
  presetCanLoadInto,
  saveUserPresets,
  type UserPluginPreset,
} from "./presets";
import {
  addActiveTrack,
  insertActivePattern,
  insertActiveTrackDuplicate,
  removeActivePattern,
  removeActiveTrack,
  reorderActiveTrack,
  updateActiveClip,
  updateActiveMixerChannel,
  updateActiveMixerRouting,
  updateActiveMixerSendLevel,
  updateActivePattern,
  updateActivePlaylistClips,
  updateActiveProjectMetadata,
  updateActiveTrackSettings,
} from "./projectCommands";
import { importGridlineProject, remapProjectSampleIds } from "./projectFiles";
import { RELEASE_NOTES, type ReleaseNote, recordReleaseVisit } from "./releaseNotes";
import {
  getSample,
  isStorageQuotaError,
  loadHostLibrary,
  loadLibrary,
  putSample,
  putSamples,
  saveHostLibrary,
  saveLibrary,
} from "./storage";
import { showErrorToast } from "./toasts";
import { APP_VERSION } from "./version";

const instrumentEditors = () => import("./components/InstrumentEditors");
const AudioGraph = lazy(() =>
  import("@tap-daw/audio-graph").then((module) => ({ default: module.AudioGraph })),
);
const AutomationEditor = lazy(() =>
  import("./components/AutomationEditor").then((module) => ({
    default: module.AutomationEditor,
  })),
);
const SamplerTrackControls = lazy(() =>
  instrumentEditors().then((module) => ({ default: module.SamplerTrackControls })),
);
const BasicSynthTrackControls = lazy(() =>
  instrumentEditors().then((module) => ({ default: module.BasicSynthTrackControls })),
);
const EMPTY_TRACK_SOURCES: readonly Track[] = [];
const SirenTrackControls = lazy(() =>
  instrumentEditors().then((module) => ({ default: module.SirenTrackControls })),
);
const WeblerTrackControls = lazy(() =>
  instrumentEditors().then((module) => ({ default: module.WeblerTrackControls })),
);
const PlayheadPianoRoll = lazy(() => import("./components/PlayheadPianoRoll"));

type SelectionScope = "track" | "clip" | "note" | "playlist-item";
type DeviceWindowKind = "sample" | "insert" | "plugin-gui";

interface PluginGuiLayout {
  width: number;
  height: number;
}

type SampleImportTarget =
  | { kind: "pad"; trackId: string; lane: number }
  | { kind: "sampler"; trackId: string };

function assistantIntentForOperations(operations: GridlineEditOperation[]): string {
  if (operations.length !== 1) return "assistant.batch";
  const type = operations[0].type;
  if (type === "add_notes") return "note.bulk.add";
  if (type === "delete_notes") return "note.bulk.delete";
  if (type === "bulk_update_notes") return "note.bulk.edit";
  if (type === "set_drum_steps") return "drum.steps.set";
  if (type === "add_automation") return "automation.lane.create";
  if (type === "set_automation_points") return "automation.point.edit";
  if (type === "update_automation") return "playlist.item.edit";
  if (type === "remove_automation") return "playlist.item.delete";
  if (type === "set_transport") return "transport.settings.edit";
  if (type === "transport_control") {
    const action = operations[0];
    if (action.type === "transport_control") {
      if (action.action === "toggle-recording") return "transport.record.toggle";
      return `transport.${action.action}`;
    }
  }
  if (type === "transport_seek") return "transport.seek";
  if (type === "transport_set_mode") return "transport.mode.select";
  if (type === "trigger_notes") return "channel.note.trigger";
  if (type === "save_plugin_preset") return "plugin.preset.save";
  if (type === "apply_plugin_preset") return "plugin.preset.apply";
  if (type === "delete_plugin_preset") return "plugin.preset.delete";
  if (type === "piano_roll_auto_trigger") return "piano_roll.auto_trigger";
  if (type === "window_control") return "window.toggle";
  if (type.includes("plugin")) return "plugin.edit";
  if (type.includes("mixer")) return "mixer.edit";
  if (type.includes("playlist")) return "playlist.edit";
  if (type.includes("pattern")) return "pattern.edit";
  if (type.includes("clip")) return "clip.create";
  if (type.includes("track") || type === "assign_sample" || type === "update_drum_pad")
    return "track.edit";
  return "project.edit";
}

const STUDIO_KEYBINDING_COMMANDS = new Set([
  "transport.toggle-playback",
  "transport.stop",
  "transport.toggle-playback-mode",
  "file.save",
  "file.save-as",
  "file.open",
  "window.toggle-playlist",
  "window.toggle-channel-rack",
  "window.toggle-piano-roll",
  "window.open-plugin-picker",
  "window.toggle-mixer",
  "window.toggle-audio-graph",
  "window.toggle-browser",
  "window.close-active",
  "transport.toggle-metronome",
  "edit.undo",
  "edit.redo",
  "edit.select-all",
  "edit.delete-selection",
  "edit.duplicate-selection",
  "note.transpose-semitone-up",
  "note.transpose-semitone-down",
  "note.transpose-octave-up",
  "note.transpose-octave-down",
  "track.move-up",
  "track.move-down",
  "track.toggle-mute",
  "track.toggle-solo",
  "piano-roll.auto-trigger",
]);

export const STUDIO_KEYBINDINGS: readonly Keybinding[] = [
  ...FL_STUDIO_DEFAULT_KEYBINDINGS.filter(
    ({ command }) => STUDIO_KEYBINDING_COMMANDS.has(command) && command !== "edit.delete-selection",
  ),
  { command: "edit.delete-selection", key: "Delete", context: "piano-roll", label: "Delete" },
  { command: "edit.delete-selection", key: "Backspace", context: "piano-roll", label: "Backspace" },
  { command: "edit.delete-selection", key: "Delete", context: "playlist", label: "Delete" },
  { command: "edit.delete-selection", key: "Backspace", context: "playlist", label: "Backspace" },
  // Retain the existing duplicate shortcut while using FL Studio's Ctrl/Cmd+B as the default.
  { command: "edit.duplicate-selection", key: "Mod+D", context: "piano-roll", label: "Mod+D" },
  { command: "edit.redo", key: "Mod+Shift+Z", context: "global", label: "Mod+Shift+Z" },
  {
    command: "piano-roll.auto-trigger",
    key: "Mod+Alt+Y",
    context: "global",
    label: "Mod+Alt+Y",
  },
];

const DEFAULT_WINDOWS: Record<DawWindowId, WindowGeometry> = {
  browser: {
    x: 8,
    y: 8,
    width: 330,
    height: 650,
    visible: true,
    collapsed: false,
    zIndex: 6,
  },
  playlist: { x: 12, y: 12, width: 980, height: 520, visible: true, collapsed: false, zIndex: 1 },
  "channel-rack": {
    x: 52,
    y: 74,
    width: 760,
    height: 360,
    visible: true,
    collapsed: false,
    zIndex: 3,
  },
  "piano-roll": {
    x: 210,
    y: 122,
    width: 900,
    height: 510,
    visible: false,
    collapsed: false,
    zIndex: 4,
  },
  mixer: {
    x: 24,
    y: 62,
    width: 980,
    height: 640,
    visible: false,
    collapsed: false,
    zIndex: 5,
  },
  "audio-graph": {
    x: 146,
    y: 86,
    width: 940,
    height: 610,
    visible: false,
    collapsed: false,
    zIndex: 6,
  },
};

const DEFAULT_AUTOMATION_EDITOR_WINDOW: WindowGeometry = {
  x: 116,
  y: 42,
  width: 850,
  height: 600,
  visible: false,
  collapsed: false,
  zIndex: 7,
};

const PIANO_ROLL_GHOST_NOTE_BUDGET = 32_768;

const instrumentWindowId = (trackId: string): string => `instrument:${trackId}`;
const sampleWindowId = (trackId: string, padId: string): string => `sample:${trackId}:${padId}`;
const insertWindowId = (channelId: string, pluginId: string): string =>
  `insert:${channelId}:${pluginId}`;

function channelRackRowCount(tracks: Track[]): number {
  return tracks.reduce(
    (count, track) => count + (track.kind === "drum" ? track.pads.length : 1),
    0,
  );
}

function channelRackHeight(rowCount: number): number {
  const windowBorderHeight = 2;
  const titlebarHeight = 34;
  const toolbarHeight = 33;
  const rowHeight = 30;
  const scrollPadding = 4;
  const addControlHeight = 34;
  const contentHeight =
    windowBorderHeight +
    titlebarHeight +
    toolbarHeight +
    rowCount * rowHeight +
    scrollPadding +
    addControlHeight;
  return Math.max(230, Math.min(window.innerHeight - 72, contentHeight));
}

interface ContextAction {
  label: string;
  disabled?: boolean;
  danger?: boolean;
  action?: () => void;
  labelElement?: ReactNode;
  children?: ContextAction[];
}

interface AppContextMenu {
  x: number;
  y: number;
  actions: ContextAction[];
}

const PARAMETER_ACTIONS = createParameterActionRegistry([
  (context) =>
    context.pluginId === "audio.gridline.delay" && context.parameter.id === "time"
      ? {
          id: "delay.set-time",
          label: "Set",
          children: DELAY_TIME_PRESETS.map((preset) => ({
            id: `delay.set-time.${preset.label}`,
            label: `${preset.label} = ${formatDelayTime(preset.value)}`,
            action: () => context.setValue(preset.value),
          })),
        }
      : undefined,
]);

const BPM_PARAMETER = {
  id: "bpm",
  label: "BPM",
  minValue: 60,
  maxValue: 200,
  defaultValue: 124,
  automatable: true,
} satisfies WamParameterActionDefinition;

function appContextActions(actions: readonly ParameterContextAction[]): ContextAction[] {
  return actions.map((item) => ({
    label: item.label,
    disabled: item.disabled,
    danger: item.danger,
    action: item.action,
    children: item.children ? appContextActions(item.children) : undefined,
  }));
}

function noteName(pitch: number): string {
  const names = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
  return `${names[pitch % 12]}${Math.floor(pitch / 12) - 1}`;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return `data:${blob.type || "application/octet-stream"};base64,${btoa(binary)}`;
}

export interface AppProps {
  hosted?: boolean;
  getChannelId?: () => string | null;
  authControls?: ReactNode;
}

function AutomationDisplaySynchronizer({
  audioEngine,
  project,
  playing,
}: {
  audioEngine: AudioEngine;
  project: DawProject;
  playing: boolean;
}): null {
  const playheadStep = usePlayheadStep();
  useEffect(() => {
    if (playing) audioEngine.syncAutomationDisplays(project, playheadStep);
    else audioEngine.restoreAutomationDisplays(project);
  }, [audioEngine, playing, playheadStep, project]);
  return null;
}

function toAudioGraphProject(project: DawProject): AudioGraphProject {
  return {
    tracks: project.tracks.map((track) => ({
      id: track.id,
      mixerChannelId: track.mixerChannelId,
      name: track.name,
      muted: track.muted,
      sourceLabel: track.kind === "drum" ? "Drum machine" : track.synth.instrument,
    })),
    mixerChannels: project.mixerChannels,
    masterChannel: project.masterChannel,
  };
}

export function App({
  hosted = false,
  getChannelId,
  authControls,
}: AppProps = {}): React.JSX.Element {
  const [library, setLibraryState] = useState<ProjectLibrary>(() => {
    const loaded = loadLibrary();
    return loaded.userPresets === undefined
      ? { ...loaded, userPresets: loadUserPresets() }
      : loaded;
  });
  recordComponentRender("App");
  const userPresets = library.userPresets ?? [];
  const [hostReady, setHostReady] = useState(!hosted);
  const libraryRef = useRef(library);
  libraryRef.current = library;
  const engine = useRef(new AudioEngine());
  const getAudioGraphActivityLevels = useCallback(() => engine.current.getMixerLevels(), []);
  const [selectedTrackId, setSelectedTrackId] = useState("");
  const [selectedClipId, setSelectedClipId] = useState("");
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  const [selectedPatternId, setSelectedPatternId] = useState("");
  const [selectedPlaylistItemId, setSelectedPlaylistItemId] = useState<string | null>(null);
  const [selectedPlaylistItemIds, setSelectedPlaylistItemIds] = useState<string[]>([]);
  const [selectionScope, setSelectionScope] = useState<SelectionScope>("track");
  const [contextMenu, setContextMenu] = useState<AppContextMenu | null>(null);
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const playbackIntent = useRef(false);
  const playbackStartStep = useRef(0);
  const playbackRequest = useRef(0);
  const seekRestartTimer = useRef<number | null>(null);
  const pendingSeekStep = useRef<number | null>(null);
  const [playbackMode, setPlaybackMode] = useState<"pattern" | "song">("song");
  const patternPlaybackProject = useRef<{
    loopEnd: number;
    loopStart: number;
    pattern: DawProject["patterns"][number];
    project: DawProject;
    source: DawProject;
  } | null>(null);
  const playhead = useRef(new PlayheadStore());
  const [importLane, setImportLane] = useState<number | null>(null);
  const [midiImportMessage, setMidiImportMessage] = useState("");
  const [midiImportError, setMidiImportError] = useState(false);
  const [persistenceStatus, setPersistenceStatus] = useState("Saved");
  const [persistenceWarning, setPersistenceWarning] = useState<{
    detail: string;
    reason: string;
  } | null>(null);
  const [pressedPerformancePitches, setPressedPerformancePitches] = useState<number[]>([]);
  const [pressedMidiPitches, setPressedMidiPitches] = useState<number[]>([]);
  const [selectedMixerChannelId, setSelectedMixerChannelId] = useState("");
  const [selectedPluginId, setSelectedPluginId] = useState<string | null>(null);
  const [windows, setWindows] = useState<Record<DawWindowId, WindowGeometry>>(DEFAULT_WINDOWS);
  const [automationEditorItemId, setAutomationEditorItemId] = useState<string | null>(null);
  const [automationEditorWindow, setAutomationEditorWindow] = useState<WindowGeometry>(
    DEFAULT_AUTOMATION_EDITOR_WINDOW,
  );
  const [deviceWindows, setDeviceWindows] = useState<Record<string, WindowGeometry>>({});
  const playlistWindowFocused = windowHasFocus(windows.playlist, [
    ...Object.values(windows),
    ...Object.values(deviceWindows),
  ]);
  const [newReleaseNotes, setNewReleaseNotes] = useState<ReleaseNote[]>([]);
  const [releaseFeedOpen, setReleaseFeedOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [renderDialogOpen, setRenderDialogOpen] = useState(false);
  const windowZIndex = useRef(7);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const sampleImportFolderId = useRef<string | undefined>(undefined);
  const sampleImportTarget = useRef<SampleImportTarget | null>(null);
  const midiFileInput = useRef<HTMLInputElement>(null);
  const projectFileInput = useRef<HTMLInputElement>(null);
  const midiClipboard = useRef<string | null>(null);
  const keybindings = useRef(new KeybindingManager(STUDIO_KEYBINDINGS));
  const pressedPerformanceKeys = useRef(new Set<string>());
  const libraryTransaction = useRef<{
    before: ProjectLibrary;
    intent: ActionIntent;
  } | null>(null);

  const beginLibraryTransaction = useCallback((intent: ActionIntent = {}): void => {
    if (libraryTransaction.current) return;
    libraryTransaction.current = { before: libraryRef.current, intent };
  }, []);

  const commitLibraryTransaction = useCallback((): void => {
    const transaction = libraryTransaction.current;
    if (!transaction) return;
    libraryTransaction.current = null;
    setLibraryState((current) => {
      const committed = commitLibraryAction(transaction.before, current, transaction.intent);
      libraryRef.current = committed;
      return committed;
    });
  }, []);

  const setLibrary = useCallback(
    (
      update: ProjectLibrary | ((current: ProjectLibrary) => ProjectLibrary),
      intent: ActionIntent = {},
    ): void => {
      setLibraryState((current) => {
        const next = libraryTransaction.current
          ? typeof update === "function"
            ? update(current)
            : update
          : commitLibraryAction(current, update, intent);
        libraryRef.current = next;
        return next;
      });
    },
    [],
  );

  useEffect(() => {
    const finishGesture = () => commitLibraryTransaction();
    window.addEventListener("pointerup", finishGesture);
    window.addEventListener("pointercancel", finishGesture);
    return () => {
      window.removeEventListener("pointerup", finishGesture);
      window.removeEventListener("pointercancel", finishGesture);
    };
  }, [commitLibraryTransaction]);

  useEffect(() => {
    const beginPresetApply = () =>
      beginLibraryTransaction({
        intent: "plugin.preset.apply",
        summary: "Applied a plugin preset",
      });
    const finishPresetApply = () => commitLibraryTransaction();
    window.addEventListener(PLUGIN_PRESET_APPLY_START_EVENT, beginPresetApply);
    window.addEventListener(PLUGIN_PRESET_APPLY_END_EVENT, finishPresetApply);
    return () => {
      window.removeEventListener(PLUGIN_PRESET_APPLY_START_EVENT, beginPresetApply);
      window.removeEventListener(PLUGIN_PRESET_APPLY_END_EVENT, finishPresetApply);
    };
  }, [beginLibraryTransaction, commitLibraryTransaction]);

  const recordIntent = useCallback(
    (
      intent: string,
      summary: string,
      options: Pick<ActionIntent, "actor" | "origin"> = {},
    ): void => {
      setLibraryState((current) => recordLibraryIntent(current, intent, summary, options));
    },
    [],
  );

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const updateVisualPlayhead = () => {
      if (!playbackIntent.current) return;
      playhead.current.set(engine.current.getPlaybackPosition(playhead.current.getSnapshot()));
      frame = window.requestAnimationFrame(updateVisualPlayhead);
    };
    frame = window.requestAnimationFrame(updateVisualPlayhead);
    return () => window.cancelAnimationFrame(frame);
  }, [playing]);

  const project = useMemo(
    () =>
      library.projects.find((candidate) => candidate.id === library.activeProjectId) ??
      library.projects[0],
    [library],
  );
  const readMasterWaveform = useCallback(
    (target: Float32Array<ArrayBuffer>) =>
      engine.current.readMixerWaveform(project.masterChannel.id, target),
    [project.masterChannel.id],
  );
  const activeAutomationItem = project.playlistAutomationItems.find(
    (item) => item.id === automationEditorItemId,
  );
  const automationSoloActive = (project.playlistTracks ?? []).some((track) => track.solo);
  const activeAutomationLane = activeAutomationItem
    ? project.playlistTracks?.[activeAutomationItem.lane]
    : undefined;
  const activeAutomationTarget = activeAutomationItem?.target;
  const activeAutomationTargetTrack =
    activeAutomationTarget?.kind === "instrument"
      ? project.tracks.find((track) => track.id === activeAutomationTarget.trackId)
      : undefined;
  const activeAutomationIsAudible = Boolean(
    activeAutomationItem &&
      !activeAutomationItem.muted &&
      !activeAutomationLane?.muted &&
      (!automationSoloActive || activeAutomationLane?.solo) &&
      !activeAutomationTargetTrack?.muted,
  );
  const audioGraphProject = useMemo(() => toAudioGraphProject(project), [project]);
  const activeTrack =
    project.tracks.find((track) => track.id === selectedTrackId) ?? project.tracks[0];
  const activePattern =
    project.patterns.find((pattern) => pattern.id === selectedPatternId) ?? project.patterns[0];
  const patternClipId = activeTrack ? activePattern?.clipIds[activeTrack.id] : undefined;
  const activeClip =
    activeTrack?.clips.find((clip) => clip.id === patternClipId) ??
    activeTrack?.clips.find((clip) => clip.id === selectedClipId) ??
    activeTrack?.clips[0] ??
    null;
  const pianoRollVisible = windows["piano-roll"].visible;
  const pianoRollClip = useMemo(() => {
    if (!pianoRollVisible || !activeClip || activeTrack?.kind !== "drum") {
      return pianoRollVisible ? activeClip : null;
    }
    return { ...activeClip, lengthBars: 1, notes: drumStepsAsMidiNotes(activeClip) };
  }, [activeClip, activeTrack?.kind, pianoRollVisible]);
  const pianoRollGhostNotes = useMemo(() => {
    if (!pianoRollVisible) return [];
    const sources = project.tracks
      .filter((track) => track.id !== activeTrack?.id && track.kind === "synth")
      .flatMap((track) => {
        const clip = track.clips.find(
          (candidate) => candidate.id === activePattern?.clipIds[track.id],
        );
        return clip ? [{ color: track.color, notes: clip.notes }] : [];
      });
    const totalNotes = sources.reduce((total, source) => total + source.notes.length, 0);
    const ghostNotes: Array<MidiNote & { color: string }> = [];
    let remaining = PIANO_ROLL_GHOST_NOTE_BUDGET;
    for (const [index, source] of sources.entries()) {
      if (remaining === 0) break;
      const proportionalBudget = Math.max(
        1,
        Math.round((source.notes.length / Math.max(1, totalNotes)) * PIANO_ROLL_GHOST_NOTE_BUDGET),
      );
      const sourceBudget =
        index === sources.length - 1 ? remaining : Math.min(remaining, proportionalBudget);
      for (const note of samplePreviewItems(source.notes, sourceBudget)) {
        ghostNotes.push({ ...note, color: source.color });
      }
      remaining -= Math.min(source.notes.length, sourceBudget);
    }
    return ghostNotes;
  }, [activePattern, activeTrack?.id, pianoRollVisible, project.tracks]);
  const mixerChannelOptions = useMixerChannelOptions(project.mixerChannels);
  const channelRackProject = useMemo(
    () => ({ mixerChannels: mixerChannelOptions, tracks: project.tracks }),
    [mixerChannelOptions, project.tracks],
  );
  const pluginBrowserProject = useMemo(
    () => ({ mixerChannels: mixerChannelOptions }),
    [mixerChannelOptions],
  );
  const selectedNote = activeClip?.notes.find((note) => note.id === selectedNoteId) ?? null;
  const selectedNotes = useMemo(() => {
    const selected = new Set([...selectedNoteIds, selectedNoteId].filter(Boolean));
    return activeClip?.notes.filter((note) => selected.has(note.id)) ?? [];
  }, [activeClip, selectedNoteId, selectedNoteIds]);
  const songLengthSteps = useMemo(() => {
    const patternEnds = project.playlistItems.map(
      (item) => (item.startBar + item.lengthBars) * STEPS_PER_BAR,
    );
    const audioEnds = project.playlistAudioItems.map(
      (item) => (item.startBar + item.lengthBars) * STEPS_PER_BAR,
    );
    return Math.max(STEPS_PER_BAR, ...patternEnds, ...audioEnds);
  }, [project.playlistAudioItems, project.playlistItems]);

  const handleProjectSaveError = useCallback((error: unknown) => {
    const storageFull = isStorageQuotaError(error);
    const message = error instanceof Error ? error.message : "Unknown error";
    const warning = {
      detail: storageFull
        ? "Browser storage is full. Autosaving is disabled until storage is freed and the page is refreshed."
        : `Saving failed: ${message}. Autosaving is disabled until the issue is fixed and the page is refreshed.`,
      reason: storageFull ? "storage full" : "save error",
    };
    setPersistenceWarning(warning);
    setPersistenceStatus("Autosave disabled");
    showErrorToast(`Project save failed: ${warning.detail}`, "project-save-error");
  }, []);

  useEffect(() => {
    const syncRuntime = () =>
      setLibraryState((current) => {
        const runtime = {
          projectId: project.id,
          playing,
          recording,
          playbackMode,
          positionStep: playhead.current.getSnapshot(),
          songLengthSteps,
          updatedAt: Date.now(),
        } as const;
        const next = { ...current, runtime };
        libraryRef.current = next;
        return next;
      });
    syncRuntime();
    if (!playing) return;
    const timer = window.setInterval(syncRuntime, 250);
    return () => window.clearInterval(timer);
  }, [playbackMode, playing, project.id, recording, songLengthSteps]);
  useLibraryPersistence({
    disabled: persistenceWarning !== null,
    hostReady,
    hosted,
    library,
    onStatusChange: setPersistenceStatus,
    onError: handleProjectSaveError,
  });
  useEffect(() => engine.current.syncProject(project), [project]);
  const presetTargets = useMemo<PluginPresetTarget[]>(() => {
    const targets: PluginPresetTarget[] = [];
    const channels = [project.masterChannel, ...project.mixerChannels];
    for (const channel of channels) {
      for (const insert of channel.inserts) {
        const definition = pluginDefinition(insert.pluginType);
        targets.push({
          id: `insert:${channel.id}:${insert.id}`,
          label: `${channel.name} / ${insert.name}`,
          pluginId: definition.pluginId,
          pluginName: definition.name,
          pluginKind: "effect",
          schemaVersion: definition.stateSchemaVersion,
          parameters: Object.fromEntries(
            definition.parameters.map((parameter) => [
              parameter.id,
              insert.parameters[parameter.id] ?? parameter.defaultValue,
            ]),
          ),
        });
      }
    }
    for (const track of project.tracks) {
      if (track.kind !== "synth" || track.synth.instrument === "sampler") continue;
      const definition = instrumentDefinition(track.synth.instrument);
      let parameters: Record<string, number>;
      let extension: Record<string, unknown> | undefined;
      if (track.synth.instrument === "webler") {
        parameters = Object.fromEntries(
          WEBLER_PARAMETERS.filter((parameter) => parameter.persisted).map((parameter) => [
            parameter.id,
            track.synth.webler?.parameters[parameter.id] ?? parameter.default,
          ]),
        );
      } else if (track.synth.instrument === "siren") {
        parameters = Object.fromEntries(
          SIREN_WAM_PARAMETERS.map((parameter) => [
            parameter.id,
            track.synth.siren?.parameters[parameter.id] ?? parameter.defaultValue,
          ]),
        );
        extension = {
          routes: structuredClone(track.synth.siren?.routes ?? []),
          lfoShapes: structuredClone(track.synth.siren?.lfoShapes ?? []),
        };
      } else {
        parameters = basicSynthPresetParameters(track);
      }
      targets.push({
        id: `instrument:${track.id}`,
        label: `${track.name} / ${definition.name}`,
        pluginId: definition.pluginId,
        pluginName: definition.name,
        pluginKind: "instrument",
        schemaVersion: definition.stateSchemaVersion,
        parameters,
        ...(extension ? { extension } : {}),
      });
    }
    return targets;
  }, [project]);
  const presetTargetsRef = useRef(presetTargets);
  presetTargetsRef.current = presetTargets;
  const preferredPresetTargetId = selectedPluginId
    ? presetTargets.find((target) => target.id.endsWith(`:${selectedPluginId}`))?.id
    : activeTrack?.kind === "synth" && activeTrack.synth.instrument !== "sampler"
      ? `instrument:${activeTrack.id}`
      : undefined;

  useEffect(() => {
    try {
      saveUserPresets(userPresets);
    } catch {
      // Preset editing remains available for the session if local storage is unavailable.
    }
  }, [userPresets]);

  useEffect(() => {
    if (!hosted) return;
    let active = true;
    void loadHostLibrary()
      .then((loaded) => {
        if (!active) return;
        const migrated =
          loaded.userPresets === undefined ? { ...loaded, userPresets: loadUserPresets() } : loaded;
        libraryRef.current = migrated;
        setLibraryState(migrated);
        setHostReady(true);
      })
      .catch(() => {
        if (active) setHostReady(true);
      });
    return () => {
      active = false;
    };
  }, [hosted]);

  useEffect(() => {
    try {
      setNewReleaseNotes(recordReleaseVisit(APP_VERSION, localStorage));
    } catch {
      // The DAW remains usable in environments where browser storage is unavailable.
    }
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the polling loop reads mutable project/runtime refs so transport ticks do not recreate it.
  useEffect(() => {
    if (!hosted || !hostReady || !getChannelId) return;
    let active = true;
    let polling = false;
    const poll = async () => {
      const channelId = getChannelId();
      if (!channelId || polling) return;
      polling = true;
      try {
        const { timeline } = await sdk.channels.getTimeline({ channelId });
        let next = libraryRef.current;
        const commands = unseenGridlineCommands(next, timeline.messages);
        const runtimeCommands: Array<{
          operations: GridlineEditOperation[];
          summary: string;
        }> = [];
        for (const command of commands) {
          const persistent = command.operations.filter(
            (operation) => !isRuntimeGridlineOperation(operation),
          );
          const advanced = applyGridlineOperations(next, persistent);
          const assistantCommandIds = [
            ...(next.assistantCommandIds ?? []),
            command.commandId,
          ].slice(-256);
          const withCommandId = { ...advanced, assistantCommandIds };
          const committed = commitLibraryAction(next, withCommandId, {
            actor: "assistant",
            origin: "ai-platform",
            intent: command.intent ?? assistantIntentForOperations(persistent),
            summary: command.summary,
          });
          next = committed === next ? withCommandId : { ...committed, assistantCommandIds };
          const runtime = command.operations.filter(isRuntimeGridlineOperation);
          if (runtime.length)
            runtimeCommands.push({ operations: runtime, summary: command.summary });
        }
        if (active && commands.length) {
          libraryRef.current = next;
          setLibraryState(next);
        }
        for (const runtimeCommand of runtimeCommands) {
          for (const operation of runtimeCommand.operations) {
            await executeAssistantRuntimeOperation(operation);
          }
          const nonPresetOperations = runtimeCommand.operations.filter(
            (operation) =>
              operation.type !== "save_plugin_preset" &&
              operation.type !== "apply_plugin_preset" &&
              operation.type !== "delete_plugin_preset",
          );
          if (nonPresetOperations.length) {
            recordIntent(
              assistantIntentForOperations(nonPresetOperations),
              runtimeCommand.summary,
              { actor: "assistant", origin: "ai-platform" },
            );
          }
        }
      } catch {
        // The DAW remains fully usable if channel history is unavailable.
      } finally {
        polling = false;
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 1200);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [getChannelId, hostReady, hosted, setLibrary]);

  useEffect(() => {
    if (!activeTrack) return;
    if (selectedTrackId !== activeTrack.id) setSelectedTrackId(activeTrack.id);
    if (activePattern && selectedPatternId !== activePattern.id)
      setSelectedPatternId(activePattern.id);
    if (activeClip && selectedClipId !== activeClip.id) setSelectedClipId(activeClip.id);
  }, [activeClip, activePattern, activeTrack, selectedClipId, selectedPatternId, selectedTrackId]);

  function executeCommand(intent: CommandIntent): void {
    switch (intent.command) {
      case "transport.toggle-playback":
        void togglePlayback();
        return;
      case "transport.stop":
        stopPlayback();
        return;
      case "transport.toggle-playback-mode":
        setPlaybackMode(playbackMode === "song" ? "pattern" : "song");
        recordIntent(
          "transport.mode.select",
          `Selected ${playbackMode === "song" ? "pattern" : "song"} playback mode`,
          {
            origin: "keyboard",
          },
        );
        return;
      case "piano-roll.auto-trigger":
        void autoTriggerPianoRoll("keyboard");
        return;
      case "edit.undo":
        setLibraryState(undoLibraryAction);
        return;
      case "edit.redo":
        setLibraryState(redoLibraryAction);
        return;
      case "transport.toggle-metronome":
        updateProject(
          (draft) => {
            draft.metronomeEnabled = !draft.metronomeEnabled;
          },
          { intent: "transport.metronome.toggle", summary: "Toggled the metronome" },
        );
        return;
      case "file.save":
        void saveProjectNow();
        return;
      case "file.save-as":
        setRenderDialogOpen(true);
        return;
      case "file.open":
        projectFileInput.current?.click();
        return;
      case "window.toggle-playlist":
        toggleWindow("playlist");
        return;
      case "window.toggle-channel-rack":
        toggleWindow("channel-rack");
        return;
      case "window.toggle-piano-roll":
        toggleWindow("piano-roll");
        return;
      case "window.open-plugin-picker":
      case "window.toggle-browser":
        toggleWindow("browser");
        return;
      case "window.toggle-mixer":
        toggleWindow("mixer");
        return;
      case "window.toggle-audio-graph":
        toggleWindow("audio-graph");
        return;
      case "window.close-active":
        setContextMenu(null);
        if (selectionScope === "note") {
          setSelectedNoteId(null);
          setSelectionScope("clip");
        }
        return;
      case "edit.delete-selection":
        if (selectionScope === "note" && selectedNote) deleteSelectedNotes();
        else if (selectionScope === "playlist-item" && selectedPlaylistItemId)
          removePlaylistItem(selectedPlaylistItemId);
        else if (selectionScope === "clip" && activeTrack && activeClip)
          removeClipById(activeTrack.id, activeClip.id);
        else if (selectionScope === "track" && activeTrack) removeTrack(activeTrack.id);
        return;
      case "edit.select-all":
        if (activeTrack?.kind === "synth" && activeClip)
          selectPianoNotes(activeClip.notes.map((note) => note.id));
        return;
      case "edit.duplicate-selection":
        if (selectionScope === "note") duplicateSelectedNotes();
        else if (selectionScope === "track" && activeTrack) duplicateTrack(activeTrack.id);
        else if (selectionScope === "clip" && activeTrack && activeClip)
          duplicateClipById(activeTrack.id, activeClip.id);
        return;
      case "note.transpose-semitone-up":
      case "note.transpose-semitone-down":
      case "note.transpose-octave-up":
      case "note.transpose-octave-down": {
        if (selectionScope !== "note") return;
        const noteIds = [
          ...new Set(
            [...selectedNoteIds, selectedNoteId].filter(
              (noteId): noteId is string => noteId !== null,
            ),
          ),
        ];
        const delta = intent.command.endsWith("up")
          ? intent.command.includes("octave")
            ? 12
            : 1
          : intent.command.includes("octave")
            ? -12
            : -1;
        if (noteIds.length) moveNotes(noteIds, delta, 0);
        return;
      }
      case "track.move-up":
      case "track.move-down": {
        if (selectionScope !== "track" || !activeTrack) return;
        const trackIndex = project.tracks.findIndex((track) => track.id === activeTrack.id);
        const nextIndex = intent.command.endsWith("up") ? trackIndex - 1 : trackIndex + 1;
        if (nextIndex >= 0 && nextIndex < project.tracks.length)
          reorderTrack(trackIndex, nextIndex);
        return;
      }
      case "track.toggle-mute":
        if (selectionScope === "track" && activeTrack)
          updateTrack(activeTrack.id, (track) => (track.muted = !track.muted));
        return;
      case "track.toggle-solo":
        if (selectionScope === "track" && activeTrack)
          updateTrack(activeTrack.id, (track) => (track.solo = !track.solo));
        return;
      default:
        return;
    }
  }

  useKeybindingCommands(keybindings, executeCommand);
  useStudioGlobalInputs({
    activeTrack,
    audioEngine: engine,
    importMidiFile,
    keybindings,
    midiClipboard,
    pasteMidiPayload,
    pressedPerformanceKeys,
    project,
    selectedNotes,
    selectionScope,
    clearPianoSelection: () => selectPianoNotes([]),
    clearPlaylistSelection: () => {
      setSelectedPlaylistItemId(null);
      setSelectedPlaylistItemIds([]);
      if (selectionScope === "playlist-item") setSelectionScope("track");
    },
    setMidiImportError,
    setMidiImportMessage,
    setPressedPerformancePitches,
    togglePlayback,
  });
  const midiController = useMidiController({
    activeTrack,
    audioEngine: engine,
    project,
    setActivePitches: setPressedMidiPitches,
  });
  const activePerformancePitches = useMemo(
    () => [...new Set([...pressedPerformancePitches, ...pressedMidiPitches])],
    [pressedMidiPitches, pressedPerformancePitches],
  );

  useEffect(() => {
    if (!contextMenu) return;
    const closeMenu = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest(".app-context-menu")) setContextMenu(null);
    };
    const closeOnScroll = () => setContextMenu(null);
    window.addEventListener("pointerdown", closeMenu, true);
    window.addEventListener("scroll", closeOnScroll, true);
    return () => {
      window.removeEventListener("pointerdown", closeMenu, true);
      window.removeEventListener("scroll", closeOnScroll, true);
    };
  }, [contextMenu]);

  useEffect(
    () => () => {
      if (seekRestartTimer.current !== null) window.clearTimeout(seekRestartTimer.current);
      playbackRequest.current += 1;
      playbackIntent.current = false;
      pendingSeekStep.current = null;
      engine.current.destroy();
    },
    [],
  );

  function updateProject(recipe: (draft: DawProject) => void, intent: ActionIntent = {}): void {
    const applyUpdate = (current: ProjectLibrary): ProjectLibrary => ({
      ...current,
      projects: current.projects.map((candidate) => {
        if (candidate.id !== current.activeProjectId) return candidate;
        const draft = structuredClone(candidate);
        recipe(draft);
        ensurePatternTrackClips(draft);
        syncPatternContentLengths(draft);
        draft.updatedAt = Date.now();
        return draft;
      }),
    });
    const current = libraryRef.current;
    const next = libraryTransaction.current
      ? applyUpdate(current)
      : commitLibraryAction(current, applyUpdate, intent);
    libraryRef.current = next;
    setLibraryState(next);
  }

  function createAutomationClip(
    target: Parameters<typeof createParameterAutomationItem>[1],
    parameter: WamParameterActionDefinition,
    currentValue: number,
  ): void {
    const item = createParameterAutomationItem(project, target, parameter, currentValue);
    updateProject((draft) => {
      draft.playlistAutomationItems.push(item);
    });
    setSelectedPlaylistItemId(item.id);
    setSelectedPlaylistItemIds([item.id]);
    setSelectionScope("playlist-item");
    updateWindow("playlist", { visible: true, collapsed: false });
  }

  function openParameterMenu(
    target: ParameterContextTarget,
    context: ParameterActionContext,
  ): void {
    setContextMenu({
      x: Math.min(target.clientX, window.innerWidth - 210),
      y: Math.min(target.clientY, window.innerHeight - 96),
      actions: appContextActions([
        ...PARAMETER_ACTIONS.actionsFor(context),
        ...(target.pluginActions ?? []),
      ]),
    });
  }

  function openInstrumentParameterMenu(
    track: Track,
    target: ParameterContextTarget,
    parameter: WamParameterActionDefinition,
    currentValue: number,
    setValue: (value: number) => void,
  ): void {
    const pluginId =
      target.pluginId ??
      (track.synth.instrument === "siren"
        ? "audio.gridline.siren"
        : track.synth.instrument === "webler"
          ? "audio.gridline.webler"
          : track.synth.instrument === "gridline-simple-synth"
            ? "audio.gridline.simple-synth"
            : "audio.gridline.monolite");
    openParameterMenu(target, {
      pluginId,
      instanceId: track.id,
      parameter,
      getValue: () => currentValue,
      setValue,
      createAutomationClip: () =>
        createAutomationClip(
          {
            kind: "instrument",
            trackId: track.id,
            pluginId,
            parameterId: parameter.id,
          },
          parameter,
          currentValue,
        ),
    });
  }

  function updateWindow(id: string, patch: Partial<WindowGeometry>): void {
    const windowId = id as DawWindowId;
    setWindows((current) => ({
      ...current,
      [windowId]: { ...current[windowId], ...patch },
    }));
  }

  function focusWindow(id: string): void {
    const windowId = id as DawWindowId;
    windowZIndex.current += 1;
    updateWindow(windowId, { zIndex: windowZIndex.current });
  }

  function updateAutomationEditorWindow(_id: string, patch: Partial<WindowGeometry>): void {
    setAutomationEditorWindow((current) => ({ ...current, ...patch }));
  }

  function focusAutomationEditorWindow(): void {
    windowZIndex.current += 1;
    setAutomationEditorWindow((current) => ({
      ...current,
      zIndex: windowZIndex.current,
    }));
  }

  function openAutomationEditor(itemId: string): void {
    windowZIndex.current += 1;
    setAutomationEditorItemId(itemId);
    setAutomationEditorWindow((current) => ({
      ...current,
      visible: true,
      collapsed: false,
      zIndex: windowZIndex.current,
    }));
  }

  function toggleWindow(id: DawWindowId): void {
    windowZIndex.current += 1;
    setWindows((current) => ({
      ...current,
      [id]: {
        ...current[id],
        visible: !current[id].visible,
        collapsed: current[id].visible ? current[id].collapsed : false,
        zIndex: windowZIndex.current,
        ...(id === "channel-rack" && !current[id].visible
          ? { height: channelRackHeight(channelRackRowCount(project.tracks)) }
          : {}),
      },
    }));
    recordIntent("window.toggle", `Toggled the ${id} window`);
  }

  function showWindow(id: DawWindowId, channelRackRows?: number): void {
    windowZIndex.current += 1;
    setWindows((current) => ({
      ...current,
      [id]: {
        ...current[id],
        visible: true,
        collapsed: false,
        zIndex: windowZIndex.current,
        ...(id === "channel-rack" && !current[id].visible
          ? {
              height: channelRackHeight(channelRackRows ?? channelRackRowCount(project.tracks)),
            }
          : {}),
      },
    }));
  }

  function updateDeviceWindow(id: string, patch: Partial<WindowGeometry>): void {
    setDeviceWindows((current) => {
      const geometry = current[id];
      return geometry ? { ...current, [id]: { ...geometry, ...patch } } : current;
    });
  }

  function focusDeviceWindow(id: string): void {
    windowZIndex.current += 1;
    updateDeviceWindow(id, { zIndex: windowZIndex.current });
  }

  function toggleDeviceWindow(id: string, kind: DeviceWindowKind, gui?: PluginGuiLayout): void {
    windowZIndex.current += 1;
    const zIndex = windowZIndex.current;
    setDeviceWindows((current) => {
      const existing = current[id];
      if (existing) {
        return {
          ...current,
          [id]: {
            ...existing,
            visible: !existing.visible,
            collapsed: existing.visible ? existing.collapsed : false,
            zIndex,
          },
        };
      }
      const offset = Object.values(current).filter((geometry) => geometry.visible).length % 8;
      const y = 56 + offset * 28;
      const size =
        kind === "sample"
          ? { width: 430, height: 340 }
          : kind === "plugin-gui" && gui
            ? pluginEditorWindowSize(gui, window.innerWidth - 48, window.innerHeight - 88 - y)
            : { width: 410, height: 500 };
      return {
        ...current,
        [id]: {
          x: Math.max(270, window.innerWidth - size.width - 24 - offset * 28),
          y,
          ...size,
          visible: true,
          collapsed: false,
          zIndex,
        },
      };
    });
  }

  function forgetDeviceWindows(matches: (id: string) => boolean): void {
    setDeviceWindows((current) =>
      Object.fromEntries(Object.entries(current).filter(([id]) => !matches(id))),
    );
  }

  function selectPattern(patternId: string): void {
    const pattern = project.patterns.find((candidate) => candidate.id === patternId);
    if (!pattern) return;
    setSelectedPatternId(pattern.id);
    const clipId = activeTrack ? pattern.clipIds[activeTrack.id] : undefined;
    setSelectedClipId(clipId ?? "");
    setSelectedNoteId(null);
    setSelectionScope("clip");
  }

  function createNewPattern(): void {
    const index = project.patterns.length;
    const name = `Pattern ${index + 1}`;
    const clipIds: Record<string, string> = {};
    const clips = project.tracks.map((track) => {
      const clip = createClip(track.kind, 0, name);
      clipIds[track.id] = clip.id;
      return { trackId: track.id, clip };
    });
    const pattern = createPatternGroup(name, clipIds, index, 1);
    setLibrary((current) => insertActivePattern(current, pattern, clips));
    setSelectedPatternId(pattern.id);
    setSelectedClipId(activeTrack ? (clipIds[activeTrack.id] ?? "") : "");
    showWindow("channel-rack");
    posthog?.capture("pattern_created", {
      track_count: project.tracks.length,
    });
  }

  function addPlaylistItem(patternId: string, bar: number, lane: number): void {
    const pattern = project.patterns.find((candidate) => candidate.id === patternId);
    if (!pattern) return;
    const item = createPlaylistItem(pattern.id, bar, lane, pattern.lengthBars);
    updateProject((draft) => draft.playlistItems.push(item));
    setSelectedPlaylistItemId(item.id);
    setSelectedPlaylistItemIds([item.id]);
    selectPattern(pattern.id);
  }

  function addPlaylistAudioItem(sampleId: string, bar: number, lane: number): void {
    const sample = (library.samples ?? []).find((candidate) => candidate.id === sampleId);
    if (!sample) return;
    const item = createPlaylistAudioItem(sample, bar, lane);
    updateProject((draft) => draft.playlistAudioItems.push(item));
    setSelectedPlaylistItemId(item.id);
    setSelectedPlaylistItemIds([item.id]);
    setSelectionScope("playlist-item");
  }

  function movePlaylistItem(itemId: string, bar: number, lane: number): void {
    updateProject((draft) => {
      const item = draft.playlistItems.find((candidate) => candidate.id === itemId);
      const audioItem = draft.playlistAudioItems.find((candidate) => candidate.id === itemId);
      const automationItem = draft.playlistAutomationItems.find(
        (candidate) => candidate.id === itemId,
      );
      if (!item && !audioItem && !automationItem) return;
      const target = item ?? audioItem ?? automationItem;
      if (!target) return;
      target.startBar = Math.max(0, Math.min(MAX_BARS - target.lengthBars, bar));
      target.lane = Math.max(0, Math.min(15, lane));
    });
  }

  function duplicatePlaylistItem(itemId: string, startBar?: number, lane?: number): void {
    const source = project.playlistItems.find((item) => item.id === itemId);
    const audioSource = project.playlistAudioItems.find((item) => item.id === itemId);
    const automationSource = project.playlistAutomationItems.find((item) => item.id === itemId);
    const sourceItem = source ?? audioSource ?? automationSource;
    if (!sourceItem) return;
    const duplicate: PlaylistItem | PlaylistAudioItem | PlaylistAutomationItem = {
      ...sourceItem,
      id: makeId(source ? "playlist-item" : audioSource ? "playlist-audio" : "playlist-automation"),
      startBar:
        startBar ??
        Math.min(MAX_BARS - sourceItem.lengthBars, sourceItem.startBar + sourceItem.lengthBars),
      lane: lane ?? sourceItem.lane,
    };
    updateProject((draft) => {
      if (source) draft.playlistItems.push(duplicate as PlaylistItem);
      else if (audioSource) draft.playlistAudioItems.push(duplicate as PlaylistAudioItem);
      else draft.playlistAutomationItems.push(duplicate as PlaylistAutomationItem);
    });
    setSelectedPlaylistItemId(duplicate.id);
    setSelectedPlaylistItemIds([duplicate.id]);
  }

  function removePlaylistItem(itemId: string): void {
    updateProject((draft) => {
      draft.playlistItems = draft.playlistItems.filter((item) => item.id !== itemId);
      draft.playlistAudioItems = draft.playlistAudioItems.filter((item) => item.id !== itemId);
      draft.playlistAutomationItems = draft.playlistAutomationItems.filter(
        (item) => item.id !== itemId,
      );
    });
    setSelectedPlaylistItemId((current) => (current === itemId ? null : current));
    setSelectedPlaylistItemIds((current) => current.filter((id) => id !== itemId));
  }

  function applyPlaylistClips(nextClips: readonly PlaylistClip[], change: PlaylistChange): void {
    setLibrary((current) => updateActivePlaylistClips(current, nextClips, change));
  }

  function applyPlaylistTracks(nextTracks: readonly PlaylistTrack[]): void {
    updateProject((draft) => {
      draft.playlistTracks = nextTracks.map((track) => ({
        id: track.id,
        name: track.name,
        color: track.color,
        height: track.height,
        muted: track.muted,
        solo: track.solo,
        locked: track.locked,
      }));
    });
  }

  function clonePatternSource(
    source: PatternGroup,
    index: number,
    name = `${source.name} copy`,
  ): { pattern: PatternGroup; copies: Array<{ trackId: string; clip: Clip }> } {
    const clipIds: Record<string, string> = {};
    const copies: Array<{ trackId: string; clip: Clip }> = [];
    for (const track of project.tracks) {
      const sourceClip = track.clips.find((clip) => clip.id === source.clipIds[track.id]);
      if (!sourceClip) continue;
      const clip = structuredClone(sourceClip);
      clip.id = makeId("clip");
      clip.name = name;
      clip.notes = clip.notes.map((note) => ({ ...note, id: makeId("note") }));
      clipIds[track.id] = clip.id;
      copies.push({ trackId: track.id, clip });
    }
    return { pattern: createPatternGroup(name, clipIds, index, source.lengthBars), copies };
  }

  function duplicatePattern(patternId: string): void {
    const source = project.patterns.find((pattern) => pattern.id === patternId);
    if (!source) return;
    const { pattern, copies } = clonePatternSource(source, project.patterns.length);
    setLibrary((current) => insertActivePattern(current, pattern, copies));
    setSelectedPatternId(pattern.id);
  }

  function makeUniquePlaylistPattern(itemId: string, patternId: string): void {
    const source = project.patterns.find((pattern) => pattern.id === patternId);
    if (!source) return;
    const { pattern, copies } = clonePatternSource(
      source,
      project.patterns.length,
      `${source.name} unique`,
    );
    setLibrary((current) => insertActivePattern(current, pattern, copies, itemId));
    setSelectedPatternId(pattern.id);
  }

  async function makeUniquePlaylistAudio(itemId: string, sampleId: string): Promise<void> {
    const source = (library.samples ?? []).find((sample) => sample.id === sampleId);
    let blob: Blob | null;
    try {
      blob = await getSample(sampleId);
    } catch {
      return;
    }
    if (!source || !blob) return;
    const uniqueId = makeId("sample");
    const uniqueName = `${source.name} unique`;
    try {
      await putSample(uniqueId, new File([blob], uniqueName, { type: blob.type || source.type }));
    } catch {
      return;
    }
    setLibrary((current) => ({
      ...current,
      samples: [...current.samples, { ...source, id: uniqueId, name: uniqueName }],
      projects: current.projects.map((candidate) => {
        if (candidate.id !== current.activeProjectId) return candidate;
        const draft = structuredClone(candidate);
        const item = draft.playlistAudioItems.find((candidateItem) => candidateItem.id === itemId);
        if (item) {
          item.sampleId = uniqueId;
          item.name = uniqueName;
        }
        draft.updatedAt = Date.now();
        return draft;
      }),
    }));
  }

  function removePattern(patternId: string): void {
    if (project.patterns.length <= 1) return;
    const remaining = project.patterns.filter((pattern) => pattern.id !== patternId);
    setLibrary((current) => removeActivePattern(current, patternId));
    setSelectedPatternId(remaining[0]?.id ?? "");
    setSelectedPlaylistItemId(null);
  }

  function togglePatternDrumStep(
    trackId: string,
    clipId: string,
    lane: number,
    step: number,
    enabled?: boolean,
  ): void {
    const track = project.tracks.find((candidate) => candidate.id === trackId);
    const clip = track?.clips.find((candidate) => candidate.id === clipId);
    if (!track || !clip) return;
    const enabling = enabled ?? !clip.drumSteps[lane][step];
    updateClip(trackId, clipId, (draft) => {
      draft.drumSteps[lane][step] = enabling;
    });
    if (enabling) void engine.current.previewPad(project, track, lane);
  }

  function updateTrack(
    trackId: string,
    recipe: (draft: Track) => void,
    intent: ActionIntent = {},
  ): void {
    setLibrary((current) => updateActiveTrackSettings(current, trackId, recipe), intent);
  }

  function updateTrackTopology(
    trackId: string,
    recipe: (draft: Track) => void,
    intent: ActionIntent = {},
  ): void {
    updateProject((draft) => {
      const track = draft.tracks.find((candidate) => candidate.id === trackId);
      if (track) recipe(track);
    }, intent);
  }

  function updateMixerChannel(
    channelId: string,
    recipe: (draft: MixerChannel) => void,
    intent: ActionIntent = {},
  ): void {
    setLibrary((current) => updateActiveMixerChannel(current, channelId, recipe), intent);
  }

  function updateTrackSettings(
    trackId: string,
    recipe: (draft: Track) => void,
    intent: ActionIntent = {},
  ): void {
    updateTrack(trackId, recipe, intent);
  }

  function routeTrack(trackId: string, mixerChannelId: string): void {
    if (
      mixerChannelId !== "master" &&
      !project.mixerChannels.some((channel) => channel.id === mixerChannelId)
    ) {
      return;
    }
    updateTrack(trackId, (track) => {
      track.mixerChannelId = mixerChannelId;
    });
  }

  function addMixerChannel(): void {
    const index = project.mixerChannels.length;
    const channel = createMixerChannel(`Insert ${index + 1}`, "#5bc0be");
    updateProject((draft) => draft.mixerChannels.push(channel));
    setSelectedMixerChannelId(channel.id);
    posthog?.capture("mixer_channel_added", {
      mixer_channel_count: project.mixerChannels.length + 1,
    });
  }

  function removeMixerChannel(channelId: string): void {
    updateProject((draft) => {
      draft.mixerChannels = draft.mixerChannels.filter((channel) => channel.id !== channelId);
      for (const channel of draft.mixerChannels) {
        channel.sends = channel.sends.filter((send) => send.destinationId !== channelId);
      }
      for (const track of draft.tracks) {
        if (track.mixerChannelId === channelId) track.mixerChannelId = "master";
      }
    });
    setSelectedMixerChannelId("master");
    setSelectedPluginId(null);
    forgetDeviceWindows((id) => id.startsWith(`insert:${channelId}:`));
  }

  function routeMixerChannel(
    sourceId: string,
    destinationId: string,
    action: MixerRouteAction,
  ): void {
    if (sourceId === "master" || sourceId === destinationId) return;
    setLibrary((current) =>
      updateActiveMixerRouting(current, sourceId, (source, mixerChannels) => {
        const destinationExists =
          destinationId === "master" ||
          mixerChannels.some((channel) => channel.id === destinationId);
        if (!destinationExists) return;

        const existingSend = source.sends.find((send) => send.destinationId === destinationId);
        const routeIsActive =
          destinationId === "master"
            ? source.masterSendEnabled
            : Boolean(existingSend && (existingSend.level > 0 || existingSend.sidechain));
        const isTogglingOff = action === "toggle-route" && routeIsActive;

        const hasAudibleRoutePath = (fromId: string, targetId: string): boolean => {
          const pending = [fromId];
          const visited = new Set<string>();
          while (pending.length > 0) {
            const currentId = pending.pop();
            if (!currentId || visited.has(currentId)) continue;
            if (currentId === targetId) return true;
            visited.add(currentId);
            const currentChannel = mixerChannels.find((channel) => channel.id === currentId);
            for (const send of currentChannel?.sends ?? []) {
              if (send.level > 0 && send.destinationId !== "master")
                pending.push(send.destinationId);
            }
          }
          return false;
        };

        if (
          destinationId !== "master" &&
          !isTogglingOff &&
          (action === "toggle-route" || action.startsWith("route")) &&
          hasAudibleRoutePath(destinationId, sourceId)
        ) {
          return;
        }

        if (action === "toggle-route") {
          toggleMixerSend(source, destinationId);
          return;
        }

        if (destinationId === "master") {
          source.masterSendEnabled = true;
        } else {
          let send = source.sends.find((candidate) => candidate.destinationId === destinationId);
          if (!send) {
            send = { destinationId, level: 0, sidechain: false } satisfies MixerSend;
            source.sends.push(send);
          }
          if (action === "route" || action === "route-only") send.level = 1;
          if (action === "sidechain" || action === "sidechain-only") send.sidechain = true;
        }
        if (action === "route-only" || action === "sidechain-only")
          source.masterSendEnabled = false;
      }),
    );
  }

  function updateMixerSendLevel(sourceId: string, destinationId: string, level: number): void {
    if (sourceId === "master" || destinationId === "master") return;
    setLibrary((current) => updateActiveMixerSendLevel(current, sourceId, destinationId, level));
  }

  function addPlugin(channelId: string, pluginType: AudioPluginType, index?: number): void {
    const plugin = createPluginInstance(pluginType);
    updateMixerChannel(channelId, (channel) => {
      const targetIndex = Math.max(
        0,
        Math.min(index ?? channel.inserts.length, channel.inserts.length),
      );
      channel.inserts.splice(targetIndex, 0, plugin);
    });
    setSelectedMixerChannelId(channelId);
    setSelectedPluginId(plugin.id);
    const gui = pluginDefinition(pluginType).gui;
    toggleDeviceWindow(insertWindowId(channelId, plugin.id), gui ? "plugin-gui" : "insert", gui);
    posthog?.capture("plugin_added", {
      plugin_type: pluginType,
      target_is_master: channelId === "master",
    });
  }

  function updatePlugin(
    channelId: string,
    pluginId: string,
    recipe: (draft: PluginInstance) => void,
    intent: ActionIntent = {},
  ): void {
    updateMixerChannel(
      channelId,
      (channel) => {
        const plugin = channel.inserts.find((candidate) => candidate.id === pluginId);
        if (plugin) recipe(plugin);
      },
      intent,
    );
  }

  function savePluginPreset(
    targetId: string,
    name: string,
    intent: ActionIntent = {
      intent: "plugin.preset.save",
      summary: `Saved plugin preset ${name.trim()}`,
    },
  ): void {
    const target = presetTargetsRef.current.find((candidate) => candidate.id === targetId);
    if (!target) return;
    setLibrary(
      (current) => ({
        ...current,
        userPresets: [createUserPreset(target, name), ...(current.userPresets ?? [])],
      }),
      intent,
    );
    posthog?.capture("plugin_preset_saved", { plugin_id: target.pluginId });
  }

  function applyPluginPreset(
    targetId: string,
    preset: UserPluginPreset,
    intent: ActionIntent = {
      intent: "plugin.preset.apply",
      summary: `Applied plugin preset ${preset.name}`,
    },
  ): void {
    const target = presetTargetsRef.current.find((candidate) => candidate.id === targetId);
    if (!target || !presetCanLoadInto(preset, target)) return;
    const currentProject =
      libraryRef.current.projects.find(
        (candidate) => candidate.id === libraryRef.current.activeProjectId,
      ) ?? project;

    if (targetId.startsWith("insert:")) {
      const [, channelId, pluginId] = targetId.split(":");
      const channel =
        channelId === "master"
          ? currentProject.masterChannel
          : currentProject.mixerChannels.find((candidate) => candidate.id === channelId);
      const insert = channel?.inserts.find((candidate) => candidate.id === pluginId);
      if (!channel || !insert) return;
      const definition = pluginDefinition(insert.pluginType);
      const parameters = Object.fromEntries(
        definition.parameters.map((parameter) => {
          const raw = preset.parameters[parameter.id];
          const value = Number.isFinite(raw)
            ? Math.max(parameter.min, Math.min(parameter.max, raw))
            : parameter.defaultValue;
          return [parameter.id, value];
        }),
      );
      updatePlugin(
        channel.id,
        insert.id,
        (draft) => {
          draft.parameters = parameters;
        },
        intent,
      );
      void engine.current.setPluginParameters(currentProject, insert, parameters);
    } else if (targetId.startsWith("instrument:")) {
      const trackId = targetId.slice("instrument:".length);
      const track = currentProject.tracks.find((candidate) => candidate.id === trackId);
      if (track?.kind !== "synth" || track.synth.instrument === "sampler") return;
      if (track.synth.instrument === "webler") {
        const parameters: Record<string, number> = Object.fromEntries(
          WEBLER_PARAMETERS.filter((parameter) => parameter.persisted).map((parameter) => {
            const raw = preset.parameters[parameter.id];
            const value = Number.isFinite(raw)
              ? Math.max(parameter.min, Math.min(parameter.max, raw))
              : parameter.default;
            return [parameter.id, value];
          }),
        ) as Record<string, number>;
        updateTrack(
          track.id,
          (draft) => {
            draft.synth.webler = { presetId: `user:${preset.id}`, parameters };
          },
          intent,
        );
        void engine.current.setWeblerParameters(currentProject, track, parameters);
      } else if (track.synth.instrument === "siren") {
        const parameters = Object.fromEntries(
          SIREN_WAM_PARAMETERS.map((parameter) => {
            const raw = preset.parameters[parameter.id];
            const clamped = Number.isFinite(raw)
              ? Math.max(parameter.minValue, Math.min(parameter.maxValue, raw))
              : parameter.defaultValue;
            return [
              parameter.id,
              parameter.discreteStep > 0
                ? Math.round(clamped / parameter.discreteStep) * parameter.discreteStep
                : clamped,
            ];
          }),
        ) as Record<string, number>;
        const state: SirenInstrumentState = {
          format: "gridline-plugin-state",
          pluginId: "audio.gridline.siren",
          schemaVersion: SIREN_STATE_SCHEMA_VERSION,
          parameters,
          routes: Array.isArray(preset.extension?.routes)
            ? (structuredClone(preset.extension.routes) as SirenInstrumentState["routes"])
            : [],
          lfoShapes: Array.isArray(preset.extension?.lfoShapes)
            ? (structuredClone(preset.extension.lfoShapes) as SirenInstrumentState["lfoShapes"])
            : [],
        };
        updateTrack(
          track.id,
          (draft) => {
            draft.synth.siren = state;
          },
          intent,
        );
        void engine.current.setSirenState(currentProject, track, state);
      } else {
        const definitions =
          track.synth.instrument === "monolite" ? MONOLITE_PARAMETERS : SIMPLE_SYNTH_PARAMETERS;
        const parameters: Record<string, number> = Object.fromEntries(
          Object.values(definitions).map((parameter) => {
            const raw = preset.parameters[parameter.id];
            const value = Number.isFinite(raw)
              ? Math.max(parameter.min, Math.min(parameter.max, raw))
              : parameter.defaultValue;
            return [parameter.id, parameter.step >= 1 ? Math.round(value) : value];
          }),
        ) as Record<string, number>;
        updateTrack(
          track.id,
          (draft) => {
            for (const [id, value] of Object.entries(parameters)) {
              applyBasicSynthParameter(draft, id, value);
            }
          },
          intent,
        );
        void engine.current.setBasicSynthParameters(currentProject, track, parameters);
      }
    }
    posthog?.capture("plugin_preset_loaded", { plugin_id: preset.pluginId });
  }

  function deletePluginPreset(
    presetId: string,
    intent: ActionIntent = {
      intent: "plugin.preset.delete",
      summary: "Deleted a user plugin preset",
    },
  ): void {
    setLibrary(
      (current) => ({
        ...current,
        userPresets: (current.userPresets ?? []).filter((preset) => preset.id !== presetId),
      }),
      intent,
    );
  }

  function removePlugin(channelId: string, pluginId: string): void {
    updateMixerChannel(channelId, (channel) => {
      channel.inserts = channel.inserts.filter((plugin) => plugin.id !== pluginId);
    });
    setSelectedPluginId((current) => (current === pluginId ? null : current));
    forgetDeviceWindows((id) => id === insertWindowId(channelId, pluginId));
  }

  function updateClip(
    trackId: string,
    clipId: string,
    recipe: (draft: Clip) => void,
    intent: ActionIntent = {},
  ): void {
    setLibrary((current) => updateActiveClip(current, trackId, clipId, recipe), intent);
  }

  function openContextMenu(
    event: React.MouseEvent | React.PointerEvent,
    actions: ContextAction[],
  ): void {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({
      x: Math.min(event.clientX, window.innerWidth - 210),
      y: Math.min(event.clientY, window.innerHeight - actions.length * 31 - 18),
      actions,
    });
  }

  function playbackProject(mode: "pattern" | "song" = playbackMode): DawProject {
    const current =
      libraryRef.current.projects.find(
        (candidate) => candidate.id === libraryRef.current.activeProjectId,
      ) ?? project;
    if (mode === "song") return current;
    const pattern =
      current.patterns.find((candidate) => candidate.id === selectedPatternId) ??
      current.patterns[0];
    if (!pattern) return current;
    const loopStart = Math.max(
      0,
      Math.min(current.loopStart, pattern.lengthBars - 1 / STEPS_PER_BAR),
    );
    const loopEnd = Math.max(
      loopStart + 1 / STEPS_PER_BAR,
      Math.min(current.loopEnd, pattern.lengthBars),
    );
    const cached = patternPlaybackProject.current;
    if (
      cached?.source === current &&
      cached.pattern === pattern &&
      cached.loopStart === loopStart &&
      cached.loopEnd === loopEnd
    ) {
      return cached.project;
    }
    const previewProject: DawProject = {
      ...current,
      loopEnabled: current.loopEnabled,
      loopStart,
      loopEnd,
      playlistItems: [
        {
          id: "pattern-preview",
          patternId: pattern.id,
          startBar: 0,
          lengthBars: pattern.lengthBars,
          lane: 0,
        },
      ],
    };
    patternPlaybackProject.current = {
      loopEnd,
      loopStart,
      pattern,
      project: previewProject,
      source: current,
    };
    return previewProject;
  }

  async function autoTriggerPianoRoll(
    origin: "keyboard" | "ai-platform" = "keyboard",
  ): Promise<void> {
    engine.current.stop();
    playbackRequest.current += 1;
    playbackIntent.current = true;
    setPlaybackMode("pattern");
    playhead.current.set(0);
    const started = await engine.current.start(
      () => playbackProject("pattern"),
      playhead.current.set,
      0,
    );
    playbackIntent.current = started;
    setPlaying(started);
    if (origin === "keyboard") {
      recordIntent("piano_roll.auto_trigger", "Auto-triggered the active piano roll", {
        actor: "human",
        origin,
      });
    }
  }

  async function executeAssistantRuntimeOperation(operation: GridlineEditOperation): Promise<void> {
    if (operation.type === "transport_control") {
      if (operation.action === "play" && !playbackIntent.current) {
        playbackIntent.current = true;
        const request = ++playbackRequest.current;
        const started = await engine.current.start(
          playbackProject,
          playhead.current.set,
          playhead.current.getSnapshot(),
        );
        if (request === playbackRequest.current) {
          playbackIntent.current = started;
          setPlaying(started);
        }
      } else if (operation.action === "pause") {
        playbackRequest.current += 1;
        playbackIntent.current = false;
        playhead.current.set(engine.current.pause(playhead.current.getSnapshot()));
        setPlaying(false);
      } else if (operation.action === "stop") {
        playbackRequest.current += 1;
        playbackIntent.current = false;
        engine.current.stop();
        setPlaying(false);
        playhead.current.set(
          playbackMode === "song" && project.loopEnabled ? project.loopStart * STEPS_PER_BAR : 0,
        );
      } else if (operation.action === "toggle-recording") {
        setRecording((current) => !current);
      }
      return;
    }
    if (operation.type === "transport_seek") {
      await seekPlayheadStep(operation.step);
      return;
    }
    if (operation.type === "transport_set_mode") {
      if (playbackIntent.current) {
        playbackRequest.current += 1;
        playbackIntent.current = false;
        engine.current.stop();
        setPlaying(false);
      }
      setPlaybackMode(operation.mode);
      return;
    }
    if (operation.type === "trigger_notes") {
      const currentProject =
        libraryRef.current.projects.find(
          (candidate) => candidate.id === libraryRef.current.activeProjectId,
        ) ?? project;
      const track = currentProject.tracks.find((candidate) => candidate.id === operation.trackId);
      if (!track) return;
      for (const pitch of operation.pitches) {
        await engine.current.previewNoteOn(currentProject, track, pitch);
        window.setTimeout(
          () => engine.current.previewNoteOff(pitch),
          Math.max(20, Math.min(30_000, operation.durationMs ?? 350)),
        );
      }
      return;
    }
    if (operation.type === "piano_roll_auto_trigger") {
      await autoTriggerPianoRoll("ai-platform");
      return;
    }
    if (operation.type === "save_plugin_preset") {
      savePluginPreset(operation.targetId, operation.name, {
        actor: "assistant",
        origin: "ai-platform",
        intent: "plugin.preset.save",
        summary: `Saved plugin preset ${operation.name.trim()}`,
      });
      return;
    }
    if (operation.type === "apply_plugin_preset") {
      const preset = (libraryRef.current.userPresets ?? []).find(
        (candidate) => candidate.id === operation.presetId,
      );
      if (!preset) return;
      applyPluginPreset(operation.targetId, preset, {
        actor: "assistant",
        origin: "ai-platform",
        intent: "plugin.preset.apply",
        summary: `Applied plugin preset ${preset.name}`,
      });
      return;
    }
    if (operation.type === "delete_plugin_preset") {
      deletePluginPreset(operation.presetId, {
        actor: "assistant",
        origin: "ai-platform",
        intent: "plugin.preset.delete",
        summary: "Deleted a user plugin preset",
      });
      return;
    }
    if (operation.type === "window_control") {
      windowZIndex.current += 1;
      setWindows((current) => ({
        ...current,
        [operation.windowId]: {
          ...current[operation.windowId],
          visible:
            operation.action === "toggle"
              ? !current[operation.windowId].visible
              : operation.action === "show",
          collapsed: false,
          zIndex: windowZIndex.current,
        },
      }));
    }
  }

  async function exportDiagnosticSnapshot(): Promise<void> {
    const safeName =
      project.name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "") || "project";
    const audioFiles = await Promise.all(
      library.samples.map(async (sample) => {
        try {
          const blob = await getSample(sample.id);
          return {
            id: sample.id,
            name: sample.name,
            type: sample.type,
            data: blob ? await blobToDataUrl(blob) : null,
          };
        } catch {
          return { id: sample.id, name: sample.name, type: sample.type, data: null };
        }
      }),
    );
    const snapshot = {
      format: "gridline-diagnostic-v1",
      appVersion: APP_VERSION,
      exportedAt: new Date().toISOString(),
      project,
      library: {
        activeProjectId: library.activeProjectId,
        projects: library.projects,
        samples: library.samples,
        sampleFolders: library.sampleFolders,
      },
      // Audio files are embedded as data URLs so one attachment can reproduce
      // the editor state. A null data field means the browser no longer had it.
      audioFiles,
      editor: {
        activeTrackId: activeTrack?.id ?? null,
        activeClipId: activeClip?.id ?? null,
        selectedPatternId,
        selectedNoteIds,
        playheadStep: playhead.current.getSnapshot(),
        playbackMode,
        windows,
      },
    };
    const download = document.createElement("a");
    download.href = URL.createObjectURL(
      new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" }),
    );
    download.download = `${safeName}-diagnostic.json`;
    download.click();
    window.setTimeout(() => URL.revokeObjectURL(download.href), 0);
  }

  async function saveProjectNow(): Promise<void> {
    if (!persistenceWarning) setPersistenceStatus("Saving…");
    try {
      const current = libraryRef.current;
      saveLibrary(current);
      if (hosted && hostReady) await saveHostLibrary(current);
      if (!persistenceWarning) setPersistenceStatus("Saved");
    } catch (error) {
      handleProjectSaveError(error);
    }
  }

  async function renderProjectAudio(
    options: ForwardRenderOptions,
    signal: AbortSignal,
    onProgress: (progress: number, stage?: "encoding" | "preparing" | "rendering") => void,
  ): Promise<RenderDialogResult> {
    const plan = createForwardRenderPlan(project, options);
    const useFastRenderer = options.renderMode === "fast";
    let renderEngine: AudioEngine | null = null;
    try {
      let audio: CapturedAudio;
      if (useFastRenderer) {
        onProgress(0, "preparing");
        audio = await renderProjectOffline(plan, {
          onProgress: (progress) => onProgress(progress, "rendering"),
          sampleRate: options.sampleRate,
          signal,
        });
      } else {
        onProgress(0, "preparing");
        renderEngine = new AudioEngine({
          latencyHint: "playback",
          sampleRate: options.sampleRate,
        });
        audio = await renderEngine.renderForward(plan.project, {
          durationSeconds: plan.durationSeconds,
          fromStep: plan.startStep,
          onProgress: (progress) => onProgress(progress, "rendering"),
          signal,
        });
      }
      if (signal.aborted) throw new DOMException("Audio render cancelled", "AbortError");
      onProgress(1, "encoding");
      const analysis = analyzeCapturedAudio(audio, options.channels);
      let encoded: ArrayBuffer;
      let mimeType: string;
      if (options.format === "mp3") {
        encoded = await encodeMp3(audio, options);
        mimeType = "audio/mpeg";
      } else {
        encoded = encodeWav(audio, options).wav;
        mimeType = "audio/wav";
      }
      if (signal.aborted) throw new DOMException("Audio render cancelled", "AbortError");
      onProgress(1, "encoding");
      const filename = audioExportFilename(project.name, options.format);
      const audioBlob = new Blob([encoded], { type: mimeType });
      const download = document.createElement("a");
      download.href = URL.createObjectURL(audioBlob);
      download.download = filename;
      download.click();
      window.setTimeout(() => URL.revokeObjectURL(download.href), 0);
      posthog?.capture("project_audio_rendered", {
        bit_depth: options.bitDepth,
        channels: options.channels,
        duration_seconds: plan.durationSeconds,
        format: options.format,
        mp3_bitrate: options.format === "mp3" ? options.mp3Bitrate : undefined,
        range: options.range,
        render_mode_requested: options.renderMode,
        render_mode_used: useFastRenderer ? "fast" : "realtime",
        sample_rate: audio.sampleRate,
      });
      return {
        audioBlob,
        clippedSamples: analysis.clippedSamples,
        filename,
        outputBytes: encoded.byteLength,
        peakAmplitude: analysis.peakAmplitude,
        renderMode: useFastRenderer ? "fast" : "realtime",
        waveform: createAudioWaveformPreview(audio),
      };
    } finally {
      renderEngine?.destroy();
    }
  }

  async function loadProjectFile(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPersistenceStatus("Loading…");
    try {
      const imported = await importGridlineProject(file);
      const assetIds = new Map<string, string>();
      const importedAssets: AudioAsset[] = [];
      const sampleWrites: Array<{ id: string; file: File }> = [];
      for (const asset of imported.assets) {
        const id = makeId("sample");
        assetIds.set(asset.id, id);
        sampleWrites.push({
          id,
          file: new File([asset.blob], asset.name, { type: asset.mimeType }),
        });
        importedAssets.push({
          id,
          name: asset.name,
          type: asset.mimeType,
          size: asset.blob.size,
          createdAt: Date.now(),
        });
      }
      await putSamples(sampleWrites);
      const loadedProject = structuredClone(imported.project);
      loadedProject.id = makeId("project");
      remapProjectSampleIds(loadedProject, assetIds);
      engine.current.destroy();
      engine.current = new AudioEngine();
      setPlaying(false);
      playhead.current.set(0);
      setSelectedTrackId(loadedProject.tracks[0]?.id ?? "");
      setSelectedPatternId(loadedProject.patterns[0]?.id ?? "");
      setSelectedClipId(loadedProject.tracks[0]?.clips[0]?.id ?? "");
      setSelectedNoteId(null);
      setSelectedNoteIds([]);
      setSelectedPlaylistItemId(null);
      setSelectedPlaylistItemIds([]);
      setSelectedMixerChannelId("");
      setSelectedPluginId(null);
      setDeviceWindows({});
      setLibrary((current) => {
        const activeIndex = current.projects.findIndex(
          (candidate) => candidate.id === current.activeProjectId,
        );
        const projects = [...current.projects];
        if (activeIndex >= 0) projects[activeIndex] = loadedProject;
        else projects.push(loadedProject);
        return {
          ...current,
          activeProjectId: loadedProject.id,
          projects,
          samples: [...(current.samples ?? []), ...importedAssets],
        };
      });
      setPersistenceStatus("Project loaded");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      setPersistenceStatus(message);
      showErrorToast(`Project load failed: ${message}`, "project-load-error");
    }
  }

  async function togglePlayback(): Promise<void> {
    if (playbackIntent.current) {
      playbackRequest.current += 1;
      playbackIntent.current = false;
      if (seekRestartTimer.current !== null) {
        window.clearTimeout(seekRestartTimer.current);
        seekRestartTimer.current = null;
      }
      pendingSeekStep.current = null;
      engine.current.pause(playhead.current.getSnapshot());
      playhead.current.set(playbackStartStep.current);
      setPlaying(false);
      recordIntent("transport.pause", "Paused playback");
      return;
    }
    playbackIntent.current = true;
    const request = ++playbackRequest.current;
    const playback = playbackProject();
    const loopStartStep = playback.loopStart * STEPS_PER_BAR;
    const loopEndStep = playback.loopEnd * STEPS_PER_BAR;
    const currentStep = playhead.current.getSnapshot();
    const startStep =
      playback.loopEnabled && (currentStep < loopStartStep || currentStep >= loopEndStep)
        ? loopStartStep
        : currentStep;
    playhead.current.set(startStep);
    playbackStartStep.current = startStep;
    let started = false;
    try {
      started = await engine.current.start(playbackProject, playhead.current.set, startStep);
    } catch {
      if (request !== playbackRequest.current) return;
      playbackIntent.current = false;
      setPlaying(false);
      return;
    }
    if (request !== playbackRequest.current) return;
    if (!started || !playbackIntent.current) {
      playbackIntent.current = false;
      setPlaying(false);
      return;
    }
    // AudioEngine.start publishes the correctly anchored first position before it resolves.
    // Start the animation-frame reader only after that handoff so it cannot sample the stale
    // scheduling frontier left by the previous playback run during asynchronous preparation.
    setPlaying(true);
    recordIntent("transport.play", `Started ${playbackMode} playback`);
    posthog?.capture("playback_started", {
      playback_mode: playbackMode,
      start_step: startStep,
    });
  }

  function stopPlayback(): void {
    playbackRequest.current += 1;
    playbackIntent.current = false;
    if (seekRestartTimer.current !== null) {
      window.clearTimeout(seekRestartTimer.current);
      seekRestartTimer.current = null;
    }
    pendingSeekStep.current = null;
    engine.current.stop();
    setPlaying(false);
    playhead.current.set(
      playbackMode === "song" && project.loopEnabled ? project.loopStart * STEPS_PER_BAR : 0,
    );
    recordIntent("transport.stop", "Stopped playback");
  }

  function seekPlayheadStep(step: number): void {
    const targetStep = Math.max(0, Math.min(MAX_BARS * STEPS_PER_BAR - 1, step));
    playhead.current.set(targetStep);
    if (!playbackIntent.current) return;
    pendingSeekStep.current = targetStep;
    playbackRequest.current += 1;
    if (seekRestartTimer.current !== null) {
      window.clearTimeout(seekRestartTimer.current);
    } else {
      engine.current.stop();
    }
    seekRestartTimer.current = window.setTimeout(() => {
      seekRestartTimer.current = null;
      const pendingStep = pendingSeekStep.current;
      pendingSeekStep.current = null;
      if (!playbackIntent.current || pendingStep === null) return;
      const request = ++playbackRequest.current;
      void engine.current
        .start(playbackProject, playhead.current.set, pendingStep)
        .then((started) => {
          if (request !== playbackRequest.current || started) return;
          playbackIntent.current = false;
          setPlaying(false);
        })
        .catch(() => {
          if (request !== playbackRequest.current) return;
          playbackIntent.current = false;
          setPlaying(false);
        });
    }, 32);
  }

  function selectTrack(track: Track): void {
    setSelectedTrackId(track.id);
    setSelectedClipId(activePattern?.clipIds[track.id] ?? track.clips[0]?.id ?? "");
    setSelectedNoteId(null);
    setSelectedNoteIds([]);
    setSelectionScope("track");
    if (track.kind !== "drum") setImportLane(null);
  }

  function selectClip(track: Track, clip: Clip): void {
    setSelectedTrackId(track.id);
    setSelectedClipId(clip.id);
    setSelectedNoteId(null);
    setSelectedNoteIds([]);
    setSelectionScope("clip");
  }

  function addTrack(kind: TrackKind, instrument?: Track["synth"]["instrument"]): void {
    const track = createTrack(kind, project.tracks.length);
    if (instrument) track.synth.instrument = instrument;
    setLibrary((current) => addActiveTrack(current, track, activePattern?.id));
    setSelectedTrackId(track.id);
    setSelectedClipId(track.clips[0].id);
    setSelectionScope("track");
    posthog?.capture("track_added", {
      track_kind: kind,
      instrument: instrument ?? track.synth.instrument,
    });
    showWindow("channel-rack", channelRackRowCount([...project.tracks, track]));
  }

  function removeTrack(trackId: string): void {
    if (project.tracks.length <= 1) return;
    const index = project.tracks.findIndex((track) => track.id === trackId);
    setLibrary((current) => removeActiveTrack(current, trackId));
    forgetDeviceWindows(
      (id) => id === instrumentWindowId(trackId) || id.startsWith(`sample:${trackId}:`),
    );
    const next = project.tracks[index === 0 ? 1 : index - 1];
    if (next) selectTrack(next);
  }

  function reorderTrack(from: number, to: number): void {
    setLibrary((current) => reorderActiveTrack(current, from, to));
  }

  function duplicateTrack(trackId: string, toIndex?: number): void {
    const sourceIndex = project.tracks.findIndex((track) => track.id === trackId);
    const source = project.tracks[sourceIndex];
    if (!source) return;
    const duplicate = structuredClone(source);
    duplicate.id = makeId("track");
    duplicate.name = `${source.name} copy`;
    duplicate.clips = duplicate.clips.map((clip) => {
      const id = makeId("clip");
      return {
        ...clip,
        id,
        notes: clip.notes.map((note) => ({ ...note, id: makeId("note") })),
      };
    });
    duplicate.pads = duplicate.pads.map((pad) => ({ ...pad, id: makeId("pad") }));
    const insertAt = Math.max(0, Math.min(project.tracks.length, toIndex ?? sourceIndex + 1));
    setLibrary((current) => insertActiveTrackDuplicate(current, source.id, duplicate, insertAt));
    setSelectedTrackId(duplicate.id);
    setSelectedClipId(duplicate.clips[0]?.id ?? "");
    setSelectedNoteId(null);
    setSelectionScope("track");
  }

  function duplicateClipById(trackId: string, clipId: string): void {
    const track = project.tracks.find((candidate) => candidate.id === trackId);
    const source = track?.clips.find((candidate) => candidate.id === clipId);
    if (!track || !source) return;
    const duplicate = structuredClone(source);
    duplicate.id = makeId("clip");
    duplicate.name = `${source.name} copy`;
    duplicate.startBar = Math.min(
      MAX_BARS - duplicate.lengthBars,
      source.startBar + source.lengthBars,
    );
    duplicate.notes = duplicate.notes.map((note) => ({ ...note, id: makeId("note") }));
    updateTrackTopology(trackId, (draft) => draft.clips.push(duplicate));
    setSelectedTrackId(trackId);
    setSelectedClipId(duplicate.id);
    setSelectedNoteId(null);
    setSelectionScope("clip");
  }

  function removeClipById(trackId: string, clipId: string): void {
    const track = project.tracks.find((candidate) => candidate.id === trackId);
    if (!track) return;
    updateTrackTopology(trackId, (draft) => {
      draft.clips = draft.clips.filter((clip) => clip.id !== clipId);
    });
    setSelectedTrackId(trackId);
    setSelectedClipId(track.clips.find((clip) => clip.id !== clipId)?.id ?? "");
    setSelectedNoteId(null);
    setSelectionScope("track");
  }

  function createNote(created: MidiNote, options: { preview?: boolean } = {}): void {
    if (!activeTrack || !activeClip) return;
    const existing = activeClip.notes.find(
      (note) => note.pitch === created.pitch && note.step === created.step,
    );
    if (existing) {
      setSelectedNoteId(existing.id);
      setSelectedNoteIds([existing.id]);
      setSelectionScope("note");
      return;
    }
    const capacitySteps = (MAX_BARS - activeClip.startBar) * STEPS_PER_BAR;
    const lengthSteps = Math.max(0.01, Math.min(created.lengthSteps, capacitySteps - created.step));
    updateClip(activeTrack.id, activeClip.id, (clip) => {
      clip.notes.push({
        id: created.id,
        pitch: created.pitch,
        step: created.step,
        lengthSteps,
        velocity: created.velocity,
        durationMode: created.durationMode,
        transition: created.transition,
      });
    });
    setSelectedNoteId(created.id);
    setSelectedNoteIds([created.id]);
    setSelectionScope("note");
    if (options.preview !== false && !playing)
      void engine.current.preview(project, activeTrack, created.pitch);
  }

  function createPianoRollNote(note: MidiNote, options: { preview?: boolean } = {}): void {
    if (activeTrack?.kind !== "drum" || !activeClip) {
      createNote(note, options);
      return;
    }
    const lane = drumLaneForPitch(note.pitch);
    if (lane === null || note.step >= STEPS_PER_BAR || activeClip.drumSteps[lane]?.[note.step])
      return;
    togglePatternDrumStep(activeTrack.id, activeClip.id, lane, note.step);
  }

  function deleteNote(noteId: string): void {
    if (!activeTrack || !activeClip) return;
    updateClip(activeTrack.id, activeClip.id, (clip) => {
      clip.notes = clip.notes.filter((note) => note.id !== noteId);
    });
    if (selectedNoteId === noteId) {
      setSelectedNoteId(null);
      setSelectedNoteIds([]);
      setSelectionScope("clip");
    }
  }

  function selectPianoNotes(noteIds: string[]): void {
    const uniqueIds = [...new Set(noteIds)];
    setSelectedNoteIds(uniqueIds);
    setSelectedNoteId(uniqueIds[0] ?? null);
    setSelectionScope(uniqueIds.length ? "note" : "clip");
  }

  function deleteSelectedNotes(): void {
    if (!activeTrack || !activeClip) return;
    const noteIds = new Set([...selectedNoteIds, selectedNoteId].filter(Boolean));
    if (!noteIds.size) return;
    updateClip(activeTrack.id, activeClip.id, (clip) => {
      clip.notes = clip.notes.filter((note) => !noteIds.has(note.id));
    });
    setSelectedNoteIds([]);
    setSelectedNoteId(null);
    setSelectionScope("clip");
  }

  function duplicateSelectedNotes(): void {
    if (!activeTrack || !activeClip || activeTrack.kind !== "synth") return;
    const noteIds = new Set([...selectedNoteIds, selectedNoteId].filter(Boolean));
    const selected = activeClip.notes.filter((note) => noteIds.has(note.id));
    if (!selected.length) return;
    const startStep = Math.min(...selected.map((note) => note.step));
    const endStep = Math.max(...selected.map((note) => note.step + note.lengthSteps));
    const stepOffset = endStep - startStep;
    const capacitySteps = (MAX_BARS - activeClip.startBar) * STEPS_PER_BAR;
    if (
      stepOffset <= 0 ||
      selected.some((note) => note.step + stepOffset + note.lengthSteps > capacitySteps)
    )
      return;
    const duplicates = selected.map((note) => ({
      ...note,
      id: makeId("note"),
      step: note.step + stepOffset,
    }));
    const destinations = new Set(duplicates.map((note) => `${note.pitch}:${note.step}`));
    if (
      activeClip.notes.some(
        (note) => !noteIds.has(note.id) && destinations.has(`${note.pitch}:${note.step}`),
      )
    )
      return;
    updateClip(activeTrack.id, activeClip.id, (clip) => clip.notes.push(...duplicates), {
      intent: "note.bulk.duplicate",
      summary: `Duplicated ${duplicates.length} notes`,
    });
    selectPianoNotes(duplicates.map((note) => note.id));
  }

  function deletePianoRollNote(noteId: string): void {
    if (activeTrack?.kind !== "drum" || !activeClip) {
      deleteNote(noteId);
      return;
    }
    const drumNote = parseDrumStepNoteId(noteId);
    if (!drumNote || !activeClip.drumSteps[drumNote.lane]?.[drumNote.step]) return;
    togglePatternDrumStep(activeTrack.id, activeClip.id, drumNote.lane, drumNote.step);
    if (selectedNoteId === noteId) setSelectedNoteId(null);
  }

  function previewPianoPitch(pitch: number): void {
    if (!activeTrack) return;
    if (activeTrack.kind === "drum") {
      const lane = drumLaneForPitch(pitch);
      if (lane !== null) void engine.current.previewPad(project, activeTrack, lane);
      return;
    }
    void engine.current.preview(project, activeTrack, pitch);
  }

  function resizeNote(noteId: string, lengthSteps: number): void {
    if (!activeTrack || !activeClip) return;
    const capacitySteps = (MAX_BARS - activeClip.startBar) * STEPS_PER_BAR;
    const nextLength = Math.max(0.01, Math.min(lengthSteps, capacitySteps));
    updateClip(activeTrack.id, activeClip.id, (clip) => {
      const note = clip.notes.find((candidate) => candidate.id === noteId);
      if (note) {
        note.lengthSteps = Math.max(0.01, Math.min(nextLength, capacitySteps - note.step));
        note.durationMode = "finite";
      }
    });
  }

  function moveNote(noteId: string, pitch: number, step: number): void {
    if (!activeTrack || !activeClip || activeTrack.kind !== "synth") return;
    const source = activeClip.notes.find((note) => note.id === noteId);
    if (!source) return;
    const capacitySteps = (MAX_BARS - activeClip.startBar) * STEPS_PER_BAR;
    const nextStep = Math.max(0, Math.min(step, capacitySteps - source.lengthSteps));
    if (source.pitch === pitch && source.step === nextStep) return;
    if (
      activeClip.notes.some(
        (note) => note.id !== noteId && note.pitch === pitch && note.step === nextStep,
      )
    )
      return;
    updateClip(activeTrack.id, activeClip.id, (clip) => {
      const note = clip.notes.find((candidate) => candidate.id === noteId);
      if (!note) return;
      note.pitch = pitch;
      note.step = nextStep;
    });
  }

  function moveNotes(noteIds: readonly string[], pitchDelta: number, stepDelta: number): void {
    if (!activeTrack || !activeClip || activeTrack.kind !== "synth") return;
    const selectedIds = new Set(noteIds);
    const notes = activeClip.notes.filter((note) => selectedIds.has(note.id));
    if (!notes.length) return;
    const capacitySteps = (MAX_BARS - activeClip.startBar) * STEPS_PER_BAR;
    const minPitch = Math.min(...notes.map((note) => note.pitch));
    const maxPitch = Math.max(...notes.map((note) => note.pitch));
    const minStep = Math.min(...notes.map((note) => note.step));
    const maxEnd = Math.max(...notes.map((note) => note.step + note.lengthSteps));
    const nextPitchDelta = Math.max(-minPitch, Math.min(pitchDelta, 127 - maxPitch));
    const nextStepDelta = Math.max(-minStep, Math.min(stepDelta, capacitySteps - maxEnd));
    if (!nextPitchDelta && !nextStepDelta) return;
    const destinations = new Set(
      notes.map((note) => `${note.pitch + nextPitchDelta}:${note.step + nextStepDelta}`),
    );
    if (
      activeClip.notes.some(
        (note) => !selectedIds.has(note.id) && destinations.has(`${note.pitch}:${note.step}`),
      )
    )
      return;
    updateClip(activeTrack.id, activeClip.id, (clip) => {
      clip.notes.forEach((note) => {
        if (!selectedIds.has(note.id)) return;
        note.pitch += nextPitchDelta;
        note.step += nextStepDelta;
      });
    });
  }

  function replacePlugin(channelId: string, pluginId: string, pluginType: AudioPluginType): void {
    const replacement = createPluginInstance(pluginType);
    updateMixerChannel(channelId, (channel) => {
      const index = channel.inserts.findIndex((plugin) => plugin.id === pluginId);
      if (index !== -1) channel.inserts[index] = replacement;
    });
    setSelectedMixerChannelId(channelId);
    setSelectedPluginId(replacement.id);
    forgetDeviceWindows((id) => id === insertWindowId(channelId, pluginId));
    posthog?.capture("plugin_replaced", {
      plugin_type: pluginType,
      target_is_master: channelId === "master",
    });
  }

  function updateNote(noteId: string, patch: Partial<Clip["notes"][number]>): void {
    if (!activeTrack || !activeClip || activeTrack.kind !== "synth") return;
    updateClip(activeTrack.id, activeClip.id, (clip) => {
      const note = clip.notes.find((candidate) => candidate.id === noteId);
      if (!note) return;
      Object.assign(note, patch);
      const capacitySteps = (MAX_BARS - clip.startBar) * STEPS_PER_BAR;
      note.lengthSteps = Math.max(0.01, Math.min(note.lengthSteps, capacitySteps - note.step));
    });
  }

  function auditionPianoNote(pitch: number): void {
    if (!playing && activeTrack?.kind === "synth") {
      void engine.current.previewNoteOn(project, activeTrack, pitch);
      return;
    }
    if (!playing) previewPianoPitch(pitch);
  }

  function endPianoNoteAudition(pitch: number): void {
    engine.current.previewNoteOff(pitch);
  }

  function pasteMidiPayload(payload: MidiClipboardPayload): void {
    if (activeTrack?.kind !== "synth" || !activeClip) return;
    const capacitySteps = (MAX_BARS - activeClip.startBar) * STEPS_PER_BAR;
    const playheadClipStep = Math.max(
      0,
      playhead.current.getSnapshot() - activeClip.startBar * STEPS_PER_BAR,
    );
    const targetStep = Math.min(
      capacitySteps - 1,
      selectedNote ? selectedNote.step + selectedNote.lengthSteps : playheadClipStep,
    );
    const pastedIds: string[] = [];
    updateClip(
      activeTrack.id,
      activeClip.id,
      (clip) => {
        for (const clipboardNote of payload.notes) {
          const step = targetStep + clipboardNote.relativeStep;
          if (step >= capacitySteps) continue;
          const id = makeId("note");
          pastedIds.push(id);
          clip.notes.push({
            id,
            step,
            pitch: clipboardNote.pitch,
            lengthSteps: Math.min(clipboardNote.lengthSteps, capacitySteps - step),
            velocity: clipboardNote.velocity,
            durationMode: clipboardNote.durationMode,
            transition: clipboardNote.transition,
            muted: clipboardNote.muted,
            pan: clipboardNote.pan,
            release: clipboardNote.release,
            finePitch: clipboardNote.finePitch,
            modX: clipboardNote.modX,
            modY: clipboardNote.modY,
            colorGroup: clipboardNote.colorGroup,
            groupId: clipboardNote.groupId,
            color: clipboardNote.color,
          });
        }
        const lastNoteEnd = Math.max(
          STEPS_PER_BAR,
          ...clip.notes.map((note) => note.step + note.lengthSteps),
        );
        clip.lengthBars = Math.min(
          MAX_BARS - clip.startBar,
          Math.max(clip.lengthBars, Math.ceil(lastNoteEnd / STEPS_PER_BAR)),
        );
      },
      { intent: "note.paste", summary: `Pasted ${payload.notes.length} notes` },
    );
    selectPianoNotes(pastedIds);
  }

  async function importMidiFile(file: File): Promise<void> {
    if (!isMidiFile(file)) return;
    const destinationTrack = activeTrack?.kind === "synth" ? activeTrack : null;
    const destinationClip = destinationTrack ? activeClip : null;
    setMidiImportError(false);
    setMidiImportMessage(`Reading ${file.name}…`);
    try {
      const pattern = parseMidiPattern(await file.arrayBuffer(), file.name);
      const imported = pattern.notes.map((note) => ({ ...note, id: makeId("note") }));
      let createdTrack = false;
      if (destinationTrack && destinationClip) {
        const availableBars = MAX_BARS - destinationClip.startBar;
        if (pattern.lengthBars > availableBars) {
          throw new Error(
            `This clip has room for ${availableBars} bars, but the MIDI needs ${pattern.lengthBars}.`,
          );
        }
        updateProject(
          (draft) => {
            const track = draft.tracks.find((candidate) => candidate.id === destinationTrack.id);
            const clip = track?.clips.find((candidate) => candidate.id === destinationClip.id);
            if (clip) {
              clip.notes.push(...imported);
              clip.lengthBars = Math.max(clip.lengthBars, pattern.lengthBars);
              if (clip.notes.length === imported.length) clip.name = pattern.name;
            }
            const group = draft.patterns.find((candidate) => candidate.id === activePattern?.id);
            if (group) group.lengthBars = Math.max(group.lengthBars, pattern.lengthBars);
          },
          {
            intent: "note.import",
            summary: `Imported ${imported.length} MIDI notes into ${destinationClip.name}`,
          },
        );
      } else {
        const importedTrack = createTrack("synth", project.tracks.length, pattern.name);
        importedTrack.clips[0].name = pattern.name;
        importedTrack.clips[0].notes = imported;
        importedTrack.clips[0].lengthBars = pattern.lengthBars;
        updateProject((draft) => {
          draft.tracks.push(importedTrack);
          const group =
            draft.patterns.find((candidate) => candidate.id === activePattern?.id) ??
            draft.patterns[0];
          if (group) {
            group.clipIds[importedTrack.id] = importedTrack.clips[0].id;
            group.lengthBars = Math.max(group.lengthBars, pattern.lengthBars);
          }
        });
        setSelectedTrackId(importedTrack.id);
        setSelectedClipId(importedTrack.clips[0].id);
        createdTrack = true;
      }
      setSelectedNoteId(imported[0]?.id ?? null);
      if (imported.length > 0) setSelectionScope("note");
      setMidiImportError(false);
      setMidiImportMessage(
        `Imported ${imported.length} notes across ${pattern.lengthBars} bar${pattern.lengthBars === 1 ? "" : "s"}${pattern.sourceTrackCount > 1 ? ` from ${pattern.sourceTrackCount} MIDI tracks` : ""}${createdTrack ? " into a new synth track" : ""}.`,
      );
      posthog?.capture("midi_imported", {
        note_count: imported.length,
        length_bars: pattern.lengthBars,
        source_track_count: pattern.sourceTrackCount,
        created_track: createdTrack,
      });
    } catch (error) {
      setMidiImportError(true);
      setMidiImportMessage(
        error instanceof Error ? error.message : "Could not import this MIDI file.",
      );
    }
  }

  async function importMidiInput(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    if (file) await importMidiFile(file);
    event.target.value = "";
  }

  function handleMidiDrop(event: ReactDragEvent<HTMLElement>): void {
    const midiFile = Array.from(event.dataTransfer.files).find(isMidiFile);
    if (!midiFile) return;
    event.preventDefault();
    void importMidiFile(midiFile);
  }

  function createSampleFolder(parentId?: string): void {
    const name = window.prompt("Folder name")?.trim();
    if (!name) return;
    const folder: SampleFolder = {
      id: makeId("sample-folder"),
      name,
      parentId,
      createdAt: Date.now(),
    };
    setLibrary((current) => ({
      ...current,
      sampleFolders: [...(current.sampleFolders ?? []), folder],
    }));
  }

  function moveSampleFolder(folderId: string, parentId?: string): void {
    if (folderId === parentId) return;
    const folders = library.sampleFolders ?? [];
    let ancestor = parentId;
    while (ancestor) {
      if (ancestor === folderId) return;
      ancestor = folders.find((folder) => folder.id === ancestor)?.parentId;
    }
    setLibrary((current) => ({
      ...current,
      sampleFolders: (current.sampleFolders ?? []).map((folder) =>
        folder.id === folderId ? { ...folder, parentId } : folder,
      ),
    }));
  }

  function moveSample(sampleId: string, folderId?: string): void {
    setLibrary((current) => ({
      ...current,
      samples: (current.samples ?? []).map((sample) =>
        sample.id === sampleId ? { ...sample, folderId } : sample,
      ),
    }));
  }

  async function importBrowserFiles(
    files: BrowserImportFile[],
    parentId?: string,
    target?: SampleImportTarget | null,
  ): Promise<AudioAsset[]> {
    const audioFiles = files.filter(
      ({ file }) =>
        file.type.startsWith("audio/") || /\.(wav|mp3|ogg|m4a|aac|flac)$/i.test(file.name),
    );
    if (audioFiles.length === 0) return [];
    const folders = [...(libraryRef.current.sampleFolders ?? [])];
    const addedFolders: SampleFolder[] = [];
    const assets: AudioAsset[] = [];
    const folderForPath = (parts: string[]): string | undefined => {
      let currentParent = parentId;
      for (const name of parts) {
        let folder = [...folders, ...addedFolders].find(
          (candidate) => candidate.parentId === currentParent && candidate.name === name,
        );
        if (!folder) {
          folder = {
            id: makeId("sample-folder"),
            name,
            parentId: currentParent,
            createdAt: Date.now(),
          };
          addedFolders.push(folder);
        }
        currentParent = folder.id;
      }
      return currentParent;
    };
    await Promise.all(
      audioFiles.map(async ({ file, relativePath }) => {
        const parts = relativePath.split(/[\\/]/).filter(Boolean);
        const folderId = folderForPath(parts.slice(0, -1));
        const id = makeId("sample");
        await putSample(id, file);
        assets.push({
          id,
          name: file.name,
          type: file.type || "audio/*",
          folderId,
          size: file.size,
          createdAt: Date.now(),
        });
      }),
    );
    setLibrary(
      (current) => ({
        ...current,
        sampleFolders: [...(current.sampleFolders ?? []), ...addedFolders],
        samples: [...(current.samples ?? []), ...assets],
        projects:
          target && assets[0]
            ? current.projects.map((candidate) => {
                if (candidate.id !== current.activeProjectId) return candidate;
                const draft = structuredClone(candidate);
                const track = draft.tracks.find((entry) => entry.id === target.trackId);
                if (track) {
                  if (target.kind === "pad") {
                    track.pads[target.lane].sampleId = assets[0].id;
                    track.pads[target.lane].sampleName = assets[0].name;
                  } else {
                    track.sampleId = assets[0].id;
                    track.sampleName = assets[0].name;
                  }
                  draft.updatedAt = Date.now();
                }
                return draft;
              })
            : current.projects,
      }),
      {
        intent: target ? "sample.import.assign" : "sample.import",
        summary: target
          ? `Imported and assigned ${assets[0]?.name ?? "a sample"}`
          : `Imported ${assets.length} sample${assets.length === 1 ? "" : "s"}`,
      },
    );
    posthog?.capture("samples_imported", {
      sample_count: assets.length,
      folder_count: addedFolders.length,
    });
    return assets;
  }

  async function importSample(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const files = Array.from(event.target.files ?? []).map((file) => ({
      file,
      relativePath:
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
    }));
    const target = sampleImportTarget.current;
    await importBrowserFiles(files, sampleImportFolderId.current, target);
    sampleImportFolderId.current = undefined;
    sampleImportTarget.current = null;
    event.target.value = "";
  }

  function addSampler(sampleId: string): void {
    const sample = (library.samples ?? []).find((candidate) => candidate.id === sampleId);
    if (!sample) return;
    const name = sample.name.replace(/\.[^.]+$/, "") || "Sampler";
    const track = createTrack("synth", project.tracks.length, name);
    track.synth.instrument = "sampler";
    track.sampleId = sample.id;
    track.sampleName = sample.name;
    updateProject((draft) => {
      draft.tracks.push(track);
      const pattern =
        draft.patterns.find((candidate) => candidate.id === activePattern?.id) ?? draft.patterns[0];
      if (pattern) pattern.clipIds[track.id] = track.clips[0].id;
    });
    setSelectedTrackId(track.id);
    setSelectedClipId(track.clips[0].id);
    setSelectionScope("track");
    showWindow("channel-rack", channelRackRowCount([...project.tracks, track]));
    posthog?.capture("sampler_added", {
      sample_type: sample.type || "audio",
    });
  }

  function loadSamplerSample(trackId: string, sampleId: string): void {
    const sample = (library.samples ?? []).find((candidate) => candidate.id === sampleId);
    if (!sample) return;
    updateTrack(trackId, (track) => {
      if (track.kind !== "synth" || track.synth.instrument !== "sampler") return;
      track.sampleId = sample.id;
      track.sampleName = sample.name;
    });
  }

  function toggleSamplerStep(
    trackId: string,
    clipId: string,
    step: number,
    enabled?: boolean,
  ): void {
    const track = project.tracks.find((candidate) => candidate.id === trackId);
    const clip = track?.clips.find((candidate) => candidate.id === clipId);
    if (!track || !clip || track.synth.instrument !== "sampler") return;
    const existing = clip.notes.find((note) => note.step === step);
    const enabling = enabled ?? !existing;
    updateClip(trackId, clipId, (draft) => {
      if (!enabling && existing)
        draft.notes = draft.notes.filter((note) => note.id !== existing.id);
      else if (enabling && !existing)
        draft.notes.push({
          id: makeId("note"),
          step,
          pitch: 60,
          lengthSteps: 1,
          velocity: 0.82,
          durationMode: "infinite",
        });
    });
    if (enabling && !existing) void engine.current.preview(project, track, 60);
  }

  const channelRackHandlers = useStableEventHandlers({
    onSelectTrack: (track: Track, _clip: Clip, lane?: number) => {
      selectTrack(track);
      setImportLane(track.kind === "drum" ? (lane ?? 0) : null);
    },
    onToggleDrumStep: togglePatternDrumStep,
    onToggleSamplerStep: toggleSamplerStep,
    onBeginStepPaint: () =>
      beginLibraryTransaction({
        intent: "drum.steps.paint",
        summary: "Painted step sequencer cells",
      }),
    onEndStepPaint: commitLibraryTransaction,
    onCommitStepPaint: (
      changes: Array<{
        trackId: string;
        clipId: string;
        step: number;
        enabled: boolean;
        lane?: number;
      }>,
    ) => {
      if (!changes.length) return;
      updateProject((draft) => {
        for (const change of changes) {
          const track = draft.tracks.find((candidate) => candidate.id === change.trackId);
          const clip = track?.clips.find((candidate) => candidate.id === change.clipId);
          if (!track || !clip) continue;
          if (change.lane !== undefined) {
            clip.drumSteps[change.lane][change.step] = change.enabled;
            continue;
          }
          const existing = clip.notes.find((note) => note.step === change.step);
          if (!change.enabled && existing) {
            clip.notes = clip.notes.filter((note) => note.id !== existing.id);
          } else if (change.enabled && !existing) {
            clip.notes.push({
              id: makeId("note"),
              step: change.step,
              pitch: 60,
              lengthSteps: 1,
              velocity: 0.82,
              durationMode: "infinite",
            });
          }
        }
      });
      const firstEnabled = changes.find((change) => change.enabled);
      if (!firstEnabled) return;
      const track = project.tracks.find((candidate) => candidate.id === firstEnabled.trackId);
      if (!track) return;
      if (firstEnabled.lane === undefined) void engine.current.preview(project, track, 60);
      else void engine.current.previewPad(project, track, firstEnabled.lane);
    },
    onPreviewPad: (track: Track, lane: number) =>
      void engine.current.previewPad(project, track, lane),
    isDeviceWindowOpen: (track: Track, lane?: number) => {
      const id =
        track.kind === "synth"
          ? instrumentWindowId(track.id)
          : sampleWindowId(track.id, track.pads[lane ?? 0].id);
      return deviceWindows[id]?.visible ?? false;
    },
    onToggleDeviceWindow: (track: Track, lane?: number) => {
      if (track.kind === "synth") {
        const gui =
          track.synth.instrument === "sampler"
            ? undefined
            : instrumentDefinition(track.synth.instrument).gui;
        toggleDeviceWindow(instrumentWindowId(track.id), gui ? "plugin-gui" : "sample", gui);
        return;
      }
      const pad = track.pads[lane ?? 0];
      if (!pad) return;
      setImportLane(lane ?? 0);
      toggleDeviceWindow(sampleWindowId(track.id, pad.id), "sample");
    },
    onOpenPianoRoll: (track: Track, clip: Clip, lane?: number) => {
      selectClip(track, clip);
      setImportLane(track.kind === "drum" ? (lane ?? 0) : null);
      showWindow("piano-roll");
    },
    onOpenBrowser: () => showWindow("browser"),
    onAddInstrument: (instrument: Track["synth"]["instrument"]) => addTrack("synth", instrument),
    onAddDrumChannel: () => addTrack("drum"),
    onRouteTrack: routeTrack,
    onMoveTrack: (trackId: string, targetIndex: number, duplicate: boolean) => {
      if (duplicate) {
        duplicateTrack(trackId, targetIndex);
        return;
      }
      const fromIndex = project.tracks.findIndex((track) => track.id === trackId);
      if (fromIndex >= 0) reorderTrack(fromIndex, targetIndex);
    },
    onAddSampler: addSampler,
    onTrackContextMenu: (event: React.MouseEvent, track: Track) => {
      const index = project.tracks.findIndex((candidate) => candidate.id === track.id);
      const freeMixerChannel = project.mixerChannels.find(
        (channel) => !project.tracks.some((candidate) => candidate.mixerChannelId === channel.id),
      );
      openContextMenu(event, [
        {
          label: freeMixerChannel
            ? `Assign to free mixer channel (${freeMixerChannel.name})`
            : "No free mixer channels",
          disabled: !freeMixerChannel,
          action: () => {
            if (freeMixerChannel) routeTrack(track.id, freeMixerChannel.id);
          },
        },
        {
          label: "Rename channel",
          action: () => {
            const name = window.prompt("Channel name", track.name)?.trim();
            if (name) updateTrack(track.id, (draft) => (draft.name = name));
          },
        },
        { label: "Duplicate channel", action: () => duplicateTrack(track.id) },
        {
          label: "Move up",
          disabled: index <= 0,
          action: () => reorderTrack(index, index - 1),
        },
        {
          label: "Move down",
          disabled: index < 0 || index >= project.tracks.length - 1,
          action: () => reorderTrack(index, index + 1),
        },
        {
          label: track.muted ? "Unmute channel" : "Mute channel",
          action: () => updateTrack(track.id, (draft) => (draft.muted = !draft.muted)),
        },
        {
          label: "Delete channel",
          danger: true,
          disabled: project.tracks.length <= 1,
          action: () => removeTrack(track.id),
        },
      ]);
    },
  });
  const pluginBrowserHandlers = useStableEventHandlers({
    onSelectPluginTarget: setSelectedMixerChannelId,
    onAddInstrument: (instrument: Track["synth"]["instrument"]) => addTrack("synth", instrument),
    onAddPlugin: addPlugin,
    onImportAudio: (folderId?: string) => {
      sampleImportTarget.current = null;
      sampleImportFolderId.current = folderId;
      fileInput.current?.click();
    },
    onImportFolder: (folderId?: string) => {
      sampleImportTarget.current = null;
      sampleImportFolderId.current = folderId;
      folderInput.current?.click();
    },
    onImportDropped: (files: BrowserImportFile[], folderId?: string) =>
      void importBrowserFiles(files, folderId),
    onCreateFolder: createSampleFolder,
    onMoveFolder: moveSampleFolder,
    onMoveSample: moveSample,
    onAddSampler: (sample: AudioAsset) => addSampler(sample.id),
    onPreviewSample: (sample: AudioAsset) => void engine.current.previewSample(project, sample.id),
    onAssignSample: (sample: AudioAsset) => {
      if (activeTrack?.kind !== "drum" || importLane === null) return;
      updateTrack(activeTrack.id, (track) => {
        track.pads[importLane].sampleId = sample.id;
        track.pads[importLane].sampleName = sample.name;
      });
    },
  });
  const mixerHandlers = useStableEventHandlers({
    onSelectChannel: setSelectedMixerChannelId,
    onSelectPlugin: setSelectedPluginId,
    isPluginWindowOpen: (channelId: string, pluginId: string) =>
      deviceWindows[insertWindowId(channelId, pluginId)]?.visible ?? false,
    onTogglePluginWindow: (channelId: string, pluginId: string) => {
      const channel =
        channelId === "master"
          ? project.masterChannel
          : project.mixerChannels.find((candidate) => candidate.id === channelId);
      const plugin = channel?.inserts.find((candidate) => candidate.id === pluginId);
      const gui = plugin ? pluginDefinition(plugin.pluginType).gui : undefined;
      toggleDeviceWindow(insertWindowId(channelId, pluginId), gui ? "plugin-gui" : "insert", gui);
    },
    onUpdateChannel: updateMixerChannel,
    onAddPlugin: addPlugin,
    onReplacePlugin: replacePlugin,
    onUpdatePlugin: updatePlugin,
    onRemovePlugin: removePlugin,
    onRoute: routeMixerChannel,
    onUpdateSend: updateMixerSendLevel,
    onAddChannel: addMixerChannel,
    onRemoveChannel: removeMixerChannel,
    onOpenContextMenu: openContextMenu,
  });

  if (!activePattern) {
    return <div className="empty-editor">Create a pattern to begin.</div>;
  }

  return (
    <PlayheadProvider store={playhead.current}>
      <AutomationDisplaySynchronizer
        audioEngine={engine.current}
        project={project}
        playing={playing}
      />
      <div
        className="bp6-dark daw-shell"
        onPointerDownCapture={(event) => {
          const target = event.target as Element | null;
          if (
            target?.closest(
              'input[type="range"], [role="slider"], .bp6-slider, .mixer-knob, .tap-sampler__knob, .vst-ui-knob',
            )
          ) {
            beginLibraryTransaction({
              intent: "plugin.parameter.change",
              summary: "Changed a continuous parameter",
            });
          }
        }}
      >
        <input
          ref={fileInput}
          className="hidden"
          type="file"
          multiple
          accept="audio/wav,audio/mpeg,audio/ogg,.wav,.mp3,.ogg"
          onChange={(event) => void importSample(event)}
        />
        <input
          ref={(element) => {
            folderInput.current = element;
            element?.setAttribute("webkitdirectory", "");
            element?.setAttribute("directory", "");
          }}
          className="hidden"
          type="file"
          multiple
          accept="audio/*,.wav,.mp3,.ogg,.m4a,.aac,.flac"
          onChange={(event) => void importSample(event)}
        />
        <input
          ref={midiFileInput}
          className="hidden"
          type="file"
          accept=".mid,.midi,audio/midi,audio/x-midi,application/midi,application/x-midi"
          onChange={(event) => void importMidiInput(event)}
        />
        <input
          ref={projectFileInput}
          className="hidden"
          type="file"
          accept=".gridline,application/vnd.gridline.project+json,application/json"
          onChange={(event) => void loadProjectFile(event)}
        />

        <PlayheadTransportHeader
          project={project}
          pattern={activePattern}
          playing={playing}
          recording={recording}
          playbackMode={playbackMode}
          readMasterWaveform={readMasterWaveform}
          visibleWindows={{
            browser: windows.browser.visible,
            "channel-rack": windows["channel-rack"].visible,
            "piano-roll": windows["piano-roll"].visible,
            playlist: windows.playlist.visible,
            mixer: windows.mixer.visible,
            "audio-graph": windows["audio-graph"].visible,
          }}
          onTogglePlayback={() => void togglePlayback()}
          onSetPlaybackMode={(mode) => {
            if (playing) stopPlayback();
            setPlaybackMode(mode);
            recordIntent("transport.mode.select", `Selected ${mode} playback mode`);
          }}
          onStop={stopPlayback}
          onToggleMetronome={() =>
            updateProject(
              (draft) => {
                draft.metronomeEnabled = !draft.metronomeEnabled;
              },
              { intent: "transport.metronome.toggle", summary: "Toggled the metronome" },
            )
          }
          onToggleRecording={() => {
            setRecording((current) => !current);
            recordIntent(
              "transport.record.toggle",
              recording ? "Stopped recording" : "Started recording",
            );
          }}
          midiInput={midiController.snapshot}
          onDisableMidiInput={midiController.disable}
          onEnableMidiInput={midiController.enable}
          onBeginParameterEdit={(intent, summary) => beginLibraryTransaction({ intent, summary })}
          onCommitParameterEdit={commitLibraryTransaction}
          canUndo={canUndoLibrary(library)}
          canRedo={canRedoLibrary(library)}
          onUndo={() => setLibraryState(undoLibraryAction)}
          onRedo={() => setLibraryState(redoLibraryAction)}
          onSetBpm={(bpm) => setLibrary((current) => updateActiveProjectMetadata(current, { bpm }))}
          onBpmContextMenu={(event) => {
            event.preventDefault();
            openParameterMenu(
              {
                parameterId: BPM_PARAMETER.id,
                label: BPM_PARAMETER.label,
                clientX: event.clientX,
                clientY: event.clientY,
              },
              {
                pluginId: "gridline.transport",
                instanceId: "transport",
                parameter: BPM_PARAMETER,
                getValue: () => project.bpm,
                setValue: (bpm) =>
                  setLibrary((current) => updateActiveProjectMetadata(current, { bpm })),
                createAutomationClip: () =>
                  createAutomationClip(
                    { kind: "transport", parameterId: "bpm" },
                    BPM_PARAMETER,
                    project.bpm,
                  ),
              },
            );
          }}
          onRenameProject={(name) =>
            setLibrary((current) => updateActiveProjectMetadata(current, { name }))
          }
          onSelectPattern={selectPattern}
          onCreatePattern={createNewPattern}
          onToggleWindow={toggleWindow}
          persistenceStatus={persistenceStatus}
          persistenceWarning={persistenceWarning}
          onSaveProject={() => void saveProjectNow()}
          onLoadProject={() => projectFileInput.current?.click()}
          onExportAudio={() => setRenderDialogOpen(true)}
          onExportDiagnostics={exportDiagnosticSnapshot}
          releaseFeedOpen={releaseFeedOpen}
          hasReleaseUpdates={newReleaseNotes.length > 0}
          onToggleReleaseFeed={() => {
            setFeedbackOpen(false);
            setReleaseFeedOpen((open) => !open);
          }}
          feedbackOpen={feedbackOpen}
          onToggleFeedback={() => {
            setReleaseFeedOpen(false);
            setFeedbackOpen((open) => {
              if (!open) posthog?.capture("feedback_opened", { app_version: APP_VERSION });
              return !open;
            });
          }}
          authControls={authControls}
        />

        <main className="daw-desktop">
          <PluginBrowserWindow
            geometry={windows.browser}
            subtitle={`${library.samples?.length ?? 0} audio files`}
            onChange={updateWindow}
            onFocus={focusWindow}
          >
            <PluginBrowser
              project={pluginBrowserProject}
              samples={library.samples ?? []}
              folders={library.sampleFolders ?? []}
              activeTrack={activeTrack}
              activePadIndex={importLane}
              pluginTargetId={selectedMixerChannelId || "master"}
              {...pluginBrowserHandlers}
              presetTargets={presetTargets}
              preferredPresetTargetId={preferredPresetTargetId}
              userPresets={userPresets}
              onSavePreset={savePluginPreset}
              onApplyPreset={applyPluginPreset}
              onDeletePreset={deletePluginPreset}
            />
          </PluginBrowserWindow>

          <PlaylistWindow
            geometry={windows.playlist}
            subtitle={`${project.playlistItems.length + project.playlistAudioItems.length + project.playlistAutomationItems.length} clips`}
            onChange={updateWindow}
            onFocus={focusWindow}
          >
            <PlayheadPatternPlaylist
              project={project}
              samples={library.samples ?? []}
              selectedPatternId={activePattern.id}
              selectedItemId={selectedPlaylistItemId}
              selectedItemIds={selectedPlaylistItemIds}
              editModeShortcutsEnabled={playlistWindowFocused}
              onSelectPattern={selectPattern}
              onOpenChannelRack={(patternId) => {
                selectPattern(patternId);
                showWindow("channel-rack");
              }}
              onOpenAutomation={openAutomationEditor}
              onCreatePattern={createNewPattern}
              onAddItem={addPlaylistItem}
              onAddAudioItem={addPlaylistAudioItem}
              onMoveItem={movePlaylistItem}
              onSelectItem={(id) => {
                setSelectedPlaylistItemId(id);
                setSelectedPlaylistItemIds((current) => (current.includes(id) ? current : [id]));
                setSelectionScope("playlist-item");
                const item = project.playlistItems.find((candidate) => candidate.id === id);
                if (item) {
                  const pattern = project.patterns.find(
                    (candidate) => candidate.id === item.patternId,
                  );
                  if (pattern) {
                    setSelectedPatternId(pattern.id);
                    setSelectedClipId(activeTrack ? (pattern.clipIds[activeTrack.id] ?? "") : "");
                  }
                }
              }}
              onSelectItems={(ids) => {
                const nextIds = [...ids];
                setSelectedPlaylistItemIds(nextIds);
                setSelectedPlaylistItemId(nextIds.at(-1) ?? null);
                setSelectionScope(nextIds.length ? "playlist-item" : "track");
              }}
              onChangeClips={applyPlaylistClips}
              onChangeTracks={applyPlaylistTracks}
              onBeginAutomationEdit={(itemId) => {
                const item = project.playlistAutomationItems.find(
                  (candidate) => candidate.id === itemId,
                );
                beginLibraryTransaction({
                  intent: "automation.point.edit",
                  summary: `Edited ${item?.parameter.label ?? "playlist"} automation`,
                });
              }}
              onAutomationPointsChange={(itemId, points) =>
                updateProject(
                  (draft) => {
                    const item = draft.playlistAutomationItems.find(
                      (candidate) => candidate.id === itemId,
                    );
                    if (item) item.points = points.map((point) => ({ ...point }));
                  },
                  { intent: "automation.point.edit", summary: "Edited playlist automation" },
                )
              }
              onDuplicateItem={duplicatePlaylistItem}
              onSeek={(step) => void seekPlayheadStep(step)}
              onSetLoop={(start, end) => {
                updateProject((draft) => {
                  draft.loopStart = start / STEPS_PER_BAR;
                  draft.loopEnd = end / STEPS_PER_BAR;
                  draft.loopEnabled = true;
                });
                seekPlayheadStep(start);
              }}
              onDisableLoop={() =>
                updateProject((draft) => {
                  draft.loopEnabled = false;
                })
              }
              onPatternContextMenu={(event, pattern) =>
                openContextMenu(event, [
                  {
                    label: "Rename pattern",
                    action: () => {
                      const name = window.prompt("Pattern name", pattern.name)?.trim();
                      if (name) {
                        setLibrary((current) => updateActivePattern(current, pattern.id, { name }));
                      }
                    },
                  },
                  {
                    label: "Change color…",
                    labelElement: (
                      <input
                        type="color"
                        aria-label={`Change ${pattern.name} color`}
                        value={pattern.color}
                        onClick={(inputEvent) => inputEvent.stopPropagation()}
                        onChange={(inputEvent) => {
                          const color = inputEvent.target.value;
                          setLibrary((current) =>
                            updateActivePattern(current, pattern.id, { color }),
                          );
                        }}
                      />
                    ),
                  },
                  { label: "Duplicate pattern", action: () => duplicatePattern(pattern.id) },
                  {
                    label: "Delete pattern",
                    danger: true,
                    disabled: project.patterns.length <= 1,
                    action: () => removePattern(pattern.id),
                  },
                ])
              }
              onItemContextMenu={(event, item) => {
                const muted = item.muted ?? false;
                const isPattern = "patternId" in item;
                const isAudio = "sampleId" in item;
                openContextMenu(event, [
                  ...(!isPattern && !isAudio
                    ? [
                        {
                          label: "Edit automation",
                          action: () => openAutomationEditor(item.id),
                        },
                      ]
                    : []),
                  ...(isPattern
                    ? [{ label: "Select pattern", action: () => selectPattern(item.patternId) }]
                    : isAudio
                      ? [
                          {
                            label: "Preview audio",
                            action: () => void engine.current.previewSample(project, item.sampleId),
                          },
                          {
                            label: "Stretch audio",
                            labelElement: (
                              <Switch
                                checked={item.stretch ?? false}
                                onClick={(switchEvent) => switchEvent.stopPropagation()}
                                onChange={(switchEvent) => {
                                  const stretch = switchEvent.currentTarget.checked;
                                  updateProject((draft) => {
                                    const target = draft.playlistAudioItems.find(
                                      (candidate) => candidate.id === item.id,
                                    );
                                    if (target) target.stretch = stretch;
                                  });
                                }}
                              />
                            ),
                            action: () =>
                              updateProject((draft) => {
                                const target = draft.playlistAudioItems.find(
                                  (candidate) => candidate.id === item.id,
                                );
                                if (target) target.stretch = !(target.stretch ?? false);
                              }),
                          },
                        ]
                      : []),
                  ...(isPattern || isAudio
                    ? [
                        {
                          label: "Make unique",
                          action: () => {
                            if (isPattern) makeUniquePlaylistPattern(item.id, item.patternId);
                            else if (isAudio) void makeUniquePlaylistAudio(item.id, item.sampleId);
                          },
                        },
                      ]
                    : []),
                  {
                    label: muted ? "Unmute clip" : "Mute clip",
                    action: () =>
                      updateProject((draft) => {
                        const target = isPattern
                          ? draft.playlistItems.find((candidate) => candidate.id === item.id)
                          : isAudio
                            ? draft.playlistAudioItems.find((candidate) => candidate.id === item.id)
                            : draft.playlistAutomationItems.find(
                                (candidate) => candidate.id === item.id,
                              );
                        if (target) target.muted = !target.muted;
                      }),
                  },
                  {
                    label: "Duplicate clip",
                    action: () => duplicatePlaylistItem(item.id),
                  },
                  {
                    label: "Delete clip",
                    danger: true,
                    action: () => removePlaylistItem(item.id),
                  },
                ]);
              }}
            />
          </PlaylistWindow>

          {activeAutomationItem && (
            <AutomationEditorWindow
              geometry={automationEditorWindow}
              subtitle={activeAutomationItem.parameter.label}
              onChange={updateAutomationEditorWindow}
              onFocus={focusAutomationEditorWindow}
            >
              <Suspense fallback={<div className="empty-editor">Loading Automation Editor…</div>}>
                <AutomationEditor
                  item={activeAutomationItem}
                  targetLabel={automationTargetLabel(project, activeAutomationItem)}
                  automationActive={activeAutomationIsAudible}
                  onSeek={(step) => void seekPlayheadStep(step)}
                  onBeginPointEdit={() =>
                    beginLibraryTransaction({
                      intent: "automation.point.edit",
                      summary: `Edited ${activeAutomationItem.parameter.label} automation`,
                    })
                  }
                  onPointsChange={(points) =>
                    updateProject(
                      (draft) => {
                        const item = draft.playlistAutomationItems.find(
                          (candidate) => candidate.id === activeAutomationItem.id,
                        );
                        if (item) item.points = points.map((point) => ({ ...point }));
                      },
                      {
                        intent: "automation.point.edit",
                        summary: `Edited ${activeAutomationItem.parameter.label} automation`,
                      },
                    )
                  }
                />
              </Suspense>
            </AutomationEditorWindow>
          )}

          <ChannelRackWindow
            geometry={windows["channel-rack"]}
            subtitle={activePattern.name}
            onChange={updateWindow}
            onFocus={focusWindow}
          >
            <PlayheadChannelRack
              project={channelRackProject}
              pattern={activePattern}
              selectedTrackId={activeTrack?.id ?? ""}
              {...channelRackHandlers}
            />
          </ChannelRackWindow>

          <PianoRollWindow
            geometry={windows["piano-roll"]}
            subtitle={activeTrack?.name ?? "Select a channel"}
            onChange={updateWindow}
            onFocus={focusWindow}
          >
            {activeTrack && activeClip && pianoRollClip ? (
              <section
                className="floating-piano-layout"
                aria-label="Piano Roll editor"
                onDragOver={(event) => {
                  if (
                    activeTrack.kind === "synth" &&
                    Array.from(event.dataTransfer.items).some((item) => item.kind === "file")
                  )
                    event.preventDefault();
                }}
                onDrop={activeTrack.kind === "synth" ? handleMidiDrop : undefined}
              >
                <div className="window-toolbar piano-toolbar">
                  <HTMLSelect
                    aria-label="Piano Roll channel"
                    value={activeTrack.id}
                    onChange={(event) => {
                      const track = project.tracks.find(
                        (candidate) => candidate.id === event.target.value,
                      );
                      if (track) selectTrack(track);
                    }}
                    options={project.tracks.map((track) => ({
                      value: track.id,
                      label: track.name,
                    }))}
                  />
                  <InputGroup
                    small
                    aria-label="Pattern clip name"
                    value={activeClip.name}
                    onFocus={() =>
                      beginLibraryTransaction({ intent: "clip.rename", summary: "Renamed clip" })
                    }
                    onBlur={commitLibraryTransaction}
                    onChange={(event) =>
                      updateClip(activeTrack.id, activeClip.id, (clip) => {
                        clip.name = event.target.value;
                      })
                    }
                  />
                  <div className="toolbar-spacer" />
                  {activeTrack.kind === "synth" && (
                    <Button
                      small
                      icon="import"
                      text="Import MIDI"
                      onClick={() => midiFileInput.current?.click()}
                    />
                  )}
                </div>
                {midiImportMessage && (
                  <div className={`midi-import-status ${midiImportError ? "is-error" : ""}`}>
                    {midiImportMessage}
                  </div>
                )}
                <div className="floating-piano-editor">
                  <Suspense fallback={<div className="empty-editor">Loading Piano Roll…</div>}>
                    <PlayheadPianoRoll
                      key={activeTrack.id}
                      track={activeTrack}
                      clip={pianoRollClip}
                      selectedNoteId={selectedNoteId}
                      selectedNoteIds={selectedNoteIds}
                      loopEnabled={
                        project.loopEnabled &&
                        project.loopStart * STEPS_PER_BAR >= activeClip.startBar * STEPS_PER_BAR &&
                        project.loopEnd * STEPS_PER_BAR <=
                          (activeClip.startBar + activeClip.lengthBars) * STEPS_PER_BAR
                      }
                      loopStartStep={Math.max(
                        0,
                        Math.round(project.loopStart * STEPS_PER_BAR) -
                          activeClip.startBar * STEPS_PER_BAR,
                      )}
                      loopEndStep={Math.max(
                        1,
                        Math.min(
                          activeClip.lengthBars * STEPS_PER_BAR,
                          Math.round(project.loopEnd * STEPS_PER_BAR) -
                            activeClip.startBar * STEPS_PER_BAR,
                        ),
                      )}
                      onSeekStep={(step) =>
                        void seekPlayheadStep(activeClip.startBar * STEPS_PER_BAR + step)
                      }
                      onSetLoopSteps={(start, end) => {
                        updateProject((draft) => {
                          draft.loopStart = activeClip.startBar + start / STEPS_PER_BAR;
                          draft.loopEnd = activeClip.startBar + end / STEPS_PER_BAR;
                          draft.loopEnabled = true;
                        });
                        seekPlayheadStep(activeClip.startBar * STEPS_PER_BAR + start);
                      }}
                      onClearLoop={() => updateProject((draft) => (draft.loopEnabled = false))}
                      onCreate={createPianoRollNote}
                      onDelete={deletePianoRollNote}
                      onResize={resizeNote}
                      onMove={activeTrack.kind === "synth" ? moveNote : undefined}
                      onMoveMany={activeTrack.kind === "synth" ? moveNotes : undefined}
                      onUpdate={activeTrack.kind === "synth" ? updateNote : undefined}
                      onCommitNotes={
                        activeTrack.kind === "synth"
                          ? (notes, change) => {
                              const intent =
                                change.reason === "delete"
                                  ? "note.bulk.delete"
                                  : change.reason === "duplicate"
                                    ? "note.bulk.duplicate"
                                    : change.reason === "create"
                                      ? "note.bulk.add"
                                      : "note.bulk.edit";
                              updateClip(
                                activeTrack.id,
                                activeClip.id,
                                (clip) => {
                                  clip.notes = notes.map((note) => ({ ...note }));
                                  const lastEnd = Math.max(
                                    STEPS_PER_BAR,
                                    ...clip.notes.map((note) => note.step + note.lengthSteps),
                                  );
                                  clip.lengthBars = Math.min(
                                    MAX_BARS - clip.startBar,
                                    Math.max(clip.lengthBars, Math.ceil(lastEnd / STEPS_PER_BAR)),
                                  );
                                },
                                { intent, summary: `Piano roll: ${change.reason}` },
                              );
                            }
                          : undefined
                      }
                      onSelect={(noteId) => {
                        selectPianoNotes([noteId]);
                      }}
                      onSelectMany={selectPianoNotes}
                      onPreview={previewPianoPitch}
                      onAudition={auditionPianoNote}
                      onAuditionEnd={endPianoNoteAudition}
                      activePitches={activePerformancePitches}
                      ghostNotes={activeTrack.kind === "synth" ? pianoRollGhostNotes : undefined}
                      pitches={activeTrack.kind === "drum" ? DRUM_LANE_PITCHES : undefined}
                      pitchLabel={
                        activeTrack.kind === "drum"
                          ? (pitch) => {
                              const lane = drumLaneForPitch(pitch);
                              return lane === null ? noteName(pitch) : activeTrack.pads[lane].name;
                            }
                          : undefined
                      }
                    />
                  </Suspense>
                </div>
              </section>
            ) : (
              <div className="empty-editor">Select a channel in the Channel Rack.</div>
            )}
          </PianoRollWindow>

          <MixerWindow
            geometry={windows.mixer}
            subtitle={selectedMixerChannelId || "Master"}
            onChange={updateWindow}
            onFocus={focusWindow}
          >
            <MixerView
              project={project}
              audioEngine={engine.current}
              selectedChannelId={selectedMixerChannelId || activeTrack?.mixerChannelId || "master"}
              selectedPluginId={selectedPluginId}
              {...mixerHandlers}
            />
          </MixerWindow>

          <AudioGraphWindow
            geometry={windows["audio-graph"]}
            subtitle={`${project.tracks.length} sources · ${project.mixerChannels.length + 1} buses`}
            onChange={updateWindow}
            onFocus={focusWindow}
          >
            <Suspense fallback={<div className="empty-editor">Loading Audio Graph…</div>}>
              <AudioGraph
                project={audioGraphProject}
                plugins={PLUGIN_CATALOG}
                getActivityLevels={getAudioGraphActivityLevels}
              />
            </Suspense>
          </AudioGraphWindow>

          {project.tracks
            .filter((track) => track.kind === "synth")
            .map((track) => {
              const id = instrumentWindowId(track.id);
              const geometry = deviceWindows[id];
              if (!geometry) return null;
              const gui =
                track.synth.instrument === "sampler"
                  ? undefined
                  : instrumentDefinition(track.synth.instrument).gui;
              const resolvedGeometry = gui ? fitWindowGeometryToEditor(geometry, gui) : geometry;
              const editorScale = gui ? (resolvedGeometry.width - 2) / gui.width : 1;
              const instrumentName =
                track.synth.instrument === "sampler"
                  ? "Sampler"
                  : track.synth.instrument === "webler"
                    ? "Webler"
                    : track.synth.instrument === "siren"
                      ? "Siren"
                      : track.synth.instrument === "gridline-simple-synth"
                        ? "Gridline Simple Synth"
                        : "MonoLite";
              return (
                <FloatingWindow
                  key={id}
                  id={id}
                  title={`${track.name} - ${instrumentName}`}
                  subtitle={`Instrument / ${track.id.slice(-8)}`}
                  geometry={resolvedGeometry}
                  className={`device-instance-window instrument-device-window ${
                    gui ? "plugin-owned-device-window " : ""
                  }${
                    track.synth.instrument === "siren"
                      ? "siren-device-window"
                      : track.synth.instrument === "webler"
                        ? "webler-device-window"
                        : ""
                  }`}
                  minimumWidth={gui ? gui.width / 2 + 2 : 360}
                  minimumHeight={gui ? gui.height / 2 + 36 : 260}
                  contentAspectRatio={gui ? gui.width / gui.height : undefined}
                  onChange={updateDeviceWindow}
                  onFocus={focusDeviceWindow}
                >
                  <div className="device-editor-scroll">
                    {track.synth.instrument === "sampler" && (
                      <InstanceIdentity
                        kind="CHANNEL INSTRUMENT"
                        name={track.name}
                        instanceId={track.id}
                        color={track.color}
                      />
                    )}
                    <Suspense fallback={<DeviceEditorLoading />}>
                      {track.synth.instrument === "sampler" ? (
                        <SamplerTrackControls
                          track={track}
                          onPreview={() => void engine.current.preview(project, track, 60)}
                          onSampleDrop={(sampleId) => loadSamplerSample(track.id, sampleId)}
                          onImport={() => {
                            selectTrack(track);
                            setImportLane(null);
                            sampleImportTarget.current = { kind: "sampler", trackId: track.id };
                            sampleImportFolderId.current = undefined;
                            fileInput.current?.click();
                          }}
                          updateTrack={updateTrackSettings}
                        />
                      ) : track.synth.instrument === "siren" ? (
                        <SirenTrackControls
                          project={project}
                          track={track}
                          audioEngine={engine.current}
                          editorScale={editorScale}
                          updateTrack={updateTrackSettings}
                          onOpenParameterMenu={(target, parameter, currentValue, setValue) =>
                            openInstrumentParameterMenu(
                              track,
                              target,
                              parameter,
                              currentValue,
                              setValue,
                            )
                          }
                        />
                      ) : track.synth.instrument === "webler" ? (
                        <WeblerTrackControls
                          project={project}
                          track={track}
                          audioEngine={engine.current}
                          editorScale={editorScale}
                          playing={playing}
                          updateTrack={updateTrackSettings}
                          onOpenParameterMenu={(target, parameter, currentValue, setValue) =>
                            openInstrumentParameterMenu(
                              track,
                              target,
                              parameter,
                              currentValue,
                              setValue,
                            )
                          }
                        />
                      ) : track.synth.instrument === "monolite" ||
                        track.synth.instrument === "gridline-simple-synth" ? (
                        <BasicSynthTrackControls
                          project={project}
                          track={track}
                          audioEngine={engine.current}
                          editorScale={editorScale}
                          updateTrack={updateTrackSettings}
                          onOpenParameterMenu={(target, parameter, currentValue, setValue) =>
                            openInstrumentParameterMenu(
                              track,
                              target,
                              parameter,
                              currentValue,
                              setValue,
                            )
                          }
                        />
                      ) : (
                        <div className="plugin-gui-status is-error">Instrument GUI unavailable</div>
                      )}
                    </Suspense>
                  </div>
                </FloatingWindow>
              );
            })}

          {project.tracks
            .filter((track) => track.kind === "drum")
            .flatMap((track) =>
              track.pads.map((pad, lane) => {
                const id = sampleWindowId(track.id, pad.id);
                const geometry = deviceWindows[id];
                if (!geometry) return null;
                return (
                  <FloatingWindow
                    key={id}
                    id={id}
                    title={`${track.name} - ${pad.name}`}
                    subtitle={pad.sampleName ?? "Built-in drum voice"}
                    geometry={geometry}
                    className="device-instance-window sample-device-window"
                    minimumWidth={360}
                    minimumHeight={260}
                    onChange={updateDeviceWindow}
                    onFocus={focusDeviceWindow}
                  >
                    <SampleControls
                      track={track}
                      pad={pad}
                      lane={lane}
                      onPreview={() => void engine.current.previewPad(project, track, lane)}
                      onImport={() => {
                        selectTrack(track);
                        setImportLane(lane);
                        sampleImportTarget.current = { kind: "pad", trackId: track.id, lane };
                        sampleImportFolderId.current = undefined;
                        fileInput.current?.click();
                      }}
                      updateTrack={updateTrackSettings}
                    />
                  </FloatingWindow>
                );
              }),
            )}

          {[...project.mixerChannels, project.masterChannel].flatMap((channel) =>
            channel.inserts.map((plugin) => {
              const id = insertWindowId(channel.id, plugin.id);
              const geometry = deviceWindows[id];
              if (!geometry) return null;
              const definition = pluginDefinition(plugin.pluginType);
              const gui = definition.gui;
              const resolvedGeometry = gui ? fitWindowGeometryToEditor(geometry, gui) : geometry;
              return (
                <FloatingWindow
                  key={id}
                  id={id}
                  title={gui ? plugin.name : `${channel.name} - ${plugin.name}`}
                  subtitle={gui ? undefined : `Insert / ${plugin.id.slice(-8)}`}
                  geometry={resolvedGeometry}
                  className={`device-instance-window insert-device-window${
                    gui ? " plugin-gui-device-window plugin-owned-device-window" : ""
                  }`}
                  minimumWidth={gui ? gui.width / 2 + 2 : 350}
                  minimumHeight={gui ? gui.height / 2 + 36 : 320}
                  contentAspectRatio={gui ? gui.width / gui.height : undefined}
                  onChange={updateDeviceWindow}
                  onFocus={focusDeviceWindow}
                >
                  <PluginControls
                    project={project}
                    channel={channel}
                    plugin={plugin}
                    audioEngine={engine.current}
                    onUpdate={(recipe) => updatePlugin(channel.id, plugin.id, recipe)}
                    onRemove={() => removePlugin(channel.id, plugin.id)}
                    onOpenParameterMenu={(target) => {
                      const parameter = definition.parameters.find(
                        (candidate) => candidate.id === target.parameterId,
                      );
                      if (!parameter) return;
                      const setParameter = (value: number) => {
                        updatePlugin(channel.id, plugin.id, (draft) => {
                          draft.parameters[parameter.id] = value;
                        });
                        void engine.current.setPluginParameter(
                          project,
                          plugin,
                          parameter.id,
                          value,
                        );
                      };
                      const actionParameter: WamParameterActionDefinition = {
                        id: parameter.id,
                        label: parameter.name,
                        defaultValue: parameter.defaultValue,
                        minValue: parameter.min,
                        maxValue: parameter.max,
                        automatable: true,
                      };
                      openParameterMenu(target, {
                        pluginId: definition.pluginId,
                        instanceId: plugin.id,
                        parameter: actionParameter,
                        getValue: () => plugin.parameters[parameter.id] ?? parameter.defaultValue,
                        setValue: setParameter,
                        createAutomationClip: () =>
                          createAutomationClip(
                            {
                              kind: "insert",
                              channelId: channel.id,
                              instanceId: plugin.id,
                              pluginId: definition.pluginId,
                              parameterId: parameter.id,
                            },
                            actionParameter,
                            plugin.parameters[parameter.id] ?? parameter.defaultValue,
                          ),
                      });
                    }}
                  />
                </FloatingWindow>
              );
            }),
          )}
        </main>

        {contextMenu && (
          <div className="app-context-menu" style={{ left: contextMenu.x, top: contextMenu.y }}>
            <Menu>
              {contextMenu.actions.map((item) => (
                <MenuItem
                  key={item.label}
                  text={item.label}
                  disabled={item.disabled}
                  intent={item.danger ? "danger" : "none"}
                  labelElement={item.labelElement}
                  onClick={() => {
                    item.action?.();
                    if (!item.children) setContextMenu(null);
                  }}
                >
                  {item.children?.map((child) => (
                    <MenuItem
                      key={child.label}
                      text={child.label}
                      disabled={child.disabled}
                      intent={child.danger ? "danger" : "none"}
                      labelElement={child.labelElement}
                      onClick={() => {
                        child.action?.();
                        setContextMenu(null);
                      }}
                    />
                  ))}
                </MenuItem>
              ))}
            </Menu>
          </div>
        )}
        <span className="app-version">v{APP_VERSION}</span>
        <RenderDialog
          open={renderDialogOpen}
          project={project}
          onClose={() => setRenderDialogOpen(false)}
          onRender={renderProjectAudio}
        />
        {releaseFeedOpen && (
          <aside className="release-feed" aria-label="Release history">
            <div className="release-feed-heading">
              <div>
                <span className="whats-new-kicker">RELEASE HISTORY</span>
                <strong>Everything that's new</strong>
              </div>
              <button
                type="button"
                className="whats-new-dismiss"
                aria-label="Close release history"
                onClick={() => setReleaseFeedOpen(false)}
              >
                ×
              </button>
            </div>
            <div className="release-feed-list">
              {RELEASE_NOTES.map((release) => (
                <section key={release.version} className="whats-new-release">
                  <span>v{release.version}</span>
                  {release.images && (
                    <div
                      className={`release-note-gallery${release.images.length > 2 ? " is-preview-grid" : ""}`}
                    >
                      {release.images.map((releaseImage) => (
                        <img
                          key={releaseImage.src}
                          className="release-note-thumbnail"
                          src={releaseImage.src}
                          alt={releaseImage.alt}
                          width={releaseImage.width}
                          height={releaseImage.height}
                          loading="lazy"
                        />
                      ))}
                    </div>
                  )}
                  <ul>
                    {release.highlights.map((highlight) => (
                      <li key={highlight}>{highlight}</li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </aside>
        )}
        {feedbackOpen && <FeedbackPanel onClose={() => setFeedbackOpen(false)} />}
        {newReleaseNotes.length > 0 && (
          <aside className="whats-new" aria-label="What's new">
            <div className="whats-new-heading">
              <div>
                <span className="whats-new-kicker">WHAT'S NEW</span>
                <strong>New since your last visit</strong>
              </div>
              <button
                type="button"
                className="whats-new-dismiss"
                aria-label="Dismiss what's new"
                onClick={() => setNewReleaseNotes([])}
              >
                ×
              </button>
            </div>
            {newReleaseNotes.map((release) => (
              <section key={release.version} className="whats-new-release">
                <span>v{release.version}</span>
                {release.images && (
                  <div
                    className={`release-note-gallery${release.images.length > 2 ? " is-preview-grid" : ""}`}
                  >
                    {release.images.map((releaseImage) => (
                      <img
                        key={releaseImage.src}
                        className="release-note-thumbnail"
                        src={releaseImage.src}
                        alt={releaseImage.alt}
                        width={releaseImage.width}
                        height={releaseImage.height}
                      />
                    ))}
                  </div>
                )}
                <ul>
                  {release.highlights.map((highlight) => (
                    <li key={highlight}>{highlight}</li>
                  ))}
                </ul>
              </section>
            ))}
          </aside>
        )}
      </div>
    </PlayheadProvider>
  );
}

interface MixerViewProps {
  project: DawProject;
  audioEngine: AudioEngine;
  selectedChannelId: string;
  selectedPluginId: string | null;
  onSelectChannel: (id: string) => void;
  onSelectPlugin: (id: string | null) => void;
  isPluginWindowOpen: (channelId: string, pluginId: string) => boolean;
  onTogglePluginWindow: (channelId: string, pluginId: string) => void;
  onUpdateChannel: (id: string, recipe: (draft: MixerChannel) => void) => void;
  onAddPlugin: (id: string, type: AudioPluginType, index?: number) => void;
  onReplacePlugin: (channelId: string, pluginId: string, type: AudioPluginType) => void;
  onUpdatePlugin: (
    channelId: string,
    pluginId: string,
    recipe: (draft: PluginInstance) => void,
  ) => void;
  onRemovePlugin: (channelId: string, pluginId: string) => void;
  onRoute: (sourceId: string, destinationId: string, action: MixerRouteAction) => void;
  onUpdateSend: (sourceId: string, destinationId: string, level: number) => void;
  onAddChannel: () => void;
  onRemoveChannel: (channelId: string) => void;
  onOpenContextMenu: (event: React.MouseEvent, actions: ContextAction[]) => void;
}

const MIXER_STRIP_WIDTH = 132;
const MIXER_STRIP_GAP = 4;
const MIXER_STRIP_PITCH = MIXER_STRIP_WIDTH + MIXER_STRIP_GAP;
const MIXER_STRIP_OVERSCAN = 3;

interface MixerStripWindow {
  start: number;
  end: number;
}

function MixerView({
  project,
  audioEngine,
  selectedChannelId,
  selectedPluginId,
  onSelectChannel,
  onSelectPlugin,
  isPluginWindowOpen,
  onTogglePluginWindow,
  onUpdateChannel,
  onAddPlugin,
  onReplacePlugin,
  onUpdatePlugin,
  onRemovePlugin,
  onRoute,
  onUpdateSend,
  onAddChannel,
  onRemoveChannel,
  onOpenContextMenu,
}: MixerViewProps): React.JSX.Element {
  recordComponentRender("MixerView");
  const channels = [project.masterChannel, ...project.mixerChannels];
  const mixerBoardRef = useRef<HTMLDivElement>(null);
  const [stripWindow, setStripWindow] = useState<MixerStripWindow>(() => ({
    start: 0,
    end: Math.min(project.mixerChannels.length, 12),
  }));
  const updateStripWindow = useCallback(
    (board: HTMLDivElement) => {
      const firstVisible = Math.max(
        0,
        Math.floor(Math.max(0, board.scrollLeft - MIXER_STRIP_PITCH) / MIXER_STRIP_PITCH),
      );
      const visibleCount = Math.max(1, Math.ceil(board.clientWidth / MIXER_STRIP_PITCH));
      const start = Math.max(0, firstVisible - MIXER_STRIP_OVERSCAN);
      const end = Math.min(
        project.mixerChannels.length,
        firstVisible + visibleCount + MIXER_STRIP_OVERSCAN,
      );
      setStripWindow((current) =>
        current.start === start && current.end === end ? current : { start, end },
      );
    },
    [project.mixerChannels.length],
  );
  useLayoutEffect(() => {
    const board = mixerBoardRef.current;
    if (!board) return;
    updateStripWindow(board);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => updateStripWindow(board));
    observer.observe(board);
    return () => observer.disconnect();
  }, [updateStripWindow]);
  const selectedChannel =
    channels.find((channel) => channel.id === selectedChannelId) ?? project.masterChannel;
  const selectedRoutingChannel = useStableMixerRoutingSource(selectedChannel);
  const sourcesByChannel = useMemo(() => {
    const sources = new Map<string, Track[]>();
    for (const track of project.tracks) {
      const channelSources = sources.get(track.mixerChannelId) ?? [];
      channelSources.push(track);
      sources.set(track.mixerChannelId, channelSources);
    }
    return sources;
  }, [project.tracks]);
  const openChannelMenu = useCallback(
    (event: React.MouseEvent, menuChannel: MixerChannel, menuIsMaster: boolean) =>
      onOpenContextMenu(event, [
        {
          label: menuChannel.muted ? "Unmute channel" : "Mute channel",
          action: () => onUpdateChannel(menuChannel.id, (draft) => (draft.muted = !draft.muted)),
        },
        {
          label: menuChannel.solo ? "Unsolo channel" : "Solo channel",
          disabled: menuIsMaster,
          action: () => onUpdateChannel(menuChannel.id, (draft) => (draft.solo = !draft.solo)),
        },
        {
          label: "Reset level, pan, and stereo",
          action: () =>
            onUpdateChannel(menuChannel.id, (draft) => {
              draft.volume = menuIsMaster ? 0.78 : 1;
              draft.pan = 0;
              draft.stereoSeparation = 0;
            }),
        },
        {
          label: "Delete mixer channel",
          danger: true,
          disabled: menuIsMaster,
          action: () => onRemoveChannel(menuChannel.id),
        },
      ]),
    [onOpenContextMenu, onRemoveChannel, onUpdateChannel],
  );
  const visibleChannels = project.mixerChannels.slice(stripWindow.start, stripWindow.end);
  const leadingStripCount = stripWindow.start;
  const trailingStripCount = project.mixerChannels.length - stripWindow.end;
  const spacerWidth = (stripCount: number) =>
    Math.max(0, stripCount * MIXER_STRIP_PITCH - MIXER_STRIP_GAP);
  const renderStrip = (channel: MixerChannel, insertNumber: number, isMaster = false) => {
    const sourceRoute = selectedRoutingChannel.sends.find(
      (send) => send.destinationId === channel.id,
    );
    return (
      <MixerInsertStrip
        key={channel.id}
        channel={channel}
        insertNumber={insertNumber}
        sources={sourcesByChannel.get(channel.id) ?? EMPTY_TRACK_SOURCES}
        isMaster={isMaster}
        selected={selectedChannel.id === channel.id}
        selectedPluginId={selectedPluginId}
        selectedChannelId={selectedChannel.id}
        routingSourceName={selectedRoutingChannel.name}
        routingSourceColor={selectedRoutingChannel.color}
        routeToMasterEnabled={selectedRoutingChannel.masterSendEnabled}
        sourceRoute={sourceRoute}
        isPluginWindowOpen={isPluginWindowOpen}
        onSelectChannel={onSelectChannel}
        onSelectPlugin={onSelectPlugin}
        onTogglePluginWindow={onTogglePluginWindow}
        onUpdateChannel={onUpdateChannel}
        onAddPlugin={onAddPlugin}
        onReplacePlugin={onReplacePlugin}
        onUpdatePlugin={onUpdatePlugin}
        onRemovePlugin={onRemovePlugin}
        onRoute={onRoute}
        onUpdateSend={onUpdateSend}
        onOpenContextMenu={onOpenContextMenu}
        onOpenChannelMenu={openChannelMenu}
      />
    );
  };

  return (
    <MixerMeterProvider audioEngine={audioEngine}>
      <main className="mixer-workspace">
        <section className="mixer-main">
          <div
            ref={mixerBoardRef}
            className="mixer-board"
            data-total-strips={channels.length}
            data-visible-start={stripWindow.start}
            data-visible-end={stripWindow.end}
            onScroll={(event) => updateStripWindow(event.currentTarget)}
          >
            <ConnectedMasterMeter />
            {renderStrip(project.masterChannel, 0, true)}
            {leadingStripCount > 0 && (
              <div
                className="mixer-strip-spacer"
                style={{ width: spacerWidth(leadingStripCount) }}
                aria-hidden="true"
              />
            )}
            {visibleChannels.map((channel, index) =>
              renderStrip(channel, stripWindow.start + index + 1),
            )}
            {trailingStripCount > 0 && (
              <div
                className="mixer-strip-spacer"
                style={{ width: spacerWidth(trailingStripCount) }}
                aria-hidden="true"
              />
            )}
            <button
              className="mixer-add-channel-strip"
              type="button"
              aria-label="Add mixer channel"
              title="Add mixer channel"
              onClick={onAddChannel}
            >
              <span aria-hidden="true">+</span>
            </button>
          </div>
        </section>
      </main>
    </MixerMeterProvider>
  );
}

function InstanceIdentity({
  kind,
  name,
  instanceId,
  color,
}: {
  kind: string;
  name: string;
  instanceId: string;
  color: string;
}): React.JSX.Element {
  return (
    <div className="instance-identity">
      <span className="instance-color" style={{ background: color }} />
      <div>
        <span className="eyebrow">{kind}</span>
        <strong>{name}</strong>
        <small>Instance {instanceId.slice(-8)}</small>
      </div>
    </div>
  );
}

function DeviceEditorLoading(): React.JSX.Element {
  return <div className="siren-channel-status">Loading instrument editor…</div>;
}

function SampleControls({
  track,
  pad,
  lane,
  onPreview,
  onImport,
  updateTrack,
}: {
  track: Track;
  pad: DrumPad;
  lane: number;
  onPreview: () => void;
  onImport: () => void;
  updateTrack: (trackId: string, recipe: (draft: Track) => void) => void;
}): React.JSX.Element {
  return (
    <div className="device-editor-scroll sample-device-editor">
      <InstanceIdentity
        kind="CHANNEL SAMPLE"
        name={`${track.name} / ${pad.name}`}
        instanceId={`${track.id}-${pad.id}`}
        color={track.color}
      />
      <div className="sample-waveform" aria-label={`${pad.name} waveform preview`} role="img">
        <svg viewBox="0 0 480 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 50 L12 47 L24 57 L36 29 L48 73 L60 18 L72 82 L84 36 L96 62 L108 43 L120 55 L132 31 L144 68 L156 22 L168 77 L180 40 L192 60 L204 46 L216 54 L228 37 L240 65 L252 28 L264 72 L276 39 L288 59 L300 45 L312 55 L324 41 L336 61 L348 34 L360 67 L372 43 L384 57 L396 47 L408 54 L420 45 L432 56 L444 48 L456 52 L468 49 L480 50" />
        </svg>
      </div>
      <div className="sample-file-card">
        <span className="eyebrow">SOURCE</span>
        <strong>{pad.sampleName ?? "Built-in synthesized drum voice"}</strong>
        <small>
          {pad.sampleId ? `Library asset ${pad.sampleId.slice(-8)}` : "No audio file assigned"}
        </small>
      </div>
      <div className="control-field">
        <span>
          Pad volume <b>{Math.round(pad.volume * 100)}%</b>
        </span>
        <Slider
          min={0}
          max={1.5}
          stepSize={0.01}
          labelRenderer={false}
          value={pad.volume}
          onChange={(value) =>
            updateTrack(track.id, (draft) => {
              draft.pads[lane].volume = value;
            })
          }
        />
      </div>
      <div className="device-action-row">
        <Button icon="play" text="Preview" onClick={onPreview} />
        <Button
          icon="import"
          text={pad.sampleId ? "Replace sample" : "Load sample"}
          onClick={onImport}
        />
      </div>
    </div>
  );
}

function PluginControls({
  project,
  channel,
  plugin,
  audioEngine,
  onUpdate,
  onRemove,
  onOpenParameterMenu,
}: {
  project: DawProject;
  channel: MixerChannel;
  plugin: PluginInstance;
  audioEngine: AudioEngine;
  onUpdate: (recipe: (draft: PluginInstance) => void) => void;
  onRemove: () => void;
  onOpenParameterMenu: (target: ParameterContextTarget) => void;
}): React.JSX.Element {
  const definition = pluginDefinition(plugin.pluginType);
  if (definition.gui) {
    return (
      <PluginGui
        project={project}
        plugin={plugin}
        audioEngine={audioEngine}
        nativeWidth={definition.gui.width}
        nativeHeight={definition.gui.height}
        onUpdate={onUpdate}
        onOpenParameterMenu={onOpenParameterMenu}
      />
    );
  }
  return (
    <div className="device-editor-scroll plugin-instance-editor">
      <InstanceIdentity
        kind="MIXER INSERT"
        name={`${channel.name} / ${plugin.name}`}
        instanceId={plugin.id}
        color={channel.color}
      />
      <div className="plugin-editor-heading">
        <div>
          <span className="eyebrow">{definition.vendor}</span>
          <strong>{plugin.name}</strong>
          <small>{definition.description}</small>
        </div>
        <Switch
          checked={plugin.enabled}
          label="Enabled"
          onChange={() => onUpdate((draft) => (draft.enabled = !draft.enabled))}
        />
      </div>
      <div className="plugin-parameters">
        {definition.parameters.map((parameter) => (
          <label key={parameter.id}>
            <span>
              {parameter.name}
              <b>
                {plugin.parameters[parameter.id] ?? parameter.defaultValue}
                {parameter.unit ?? ""}
              </b>
            </span>
            <input
              type="range"
              min={parameter.min}
              max={parameter.max}
              step={parameter.step}
              value={plugin.parameters[parameter.id] ?? parameter.defaultValue}
              onChange={(event) =>
                onUpdate((draft) => {
                  draft.parameters[parameter.id] = Number(event.target.value);
                })
              }
            />
          </label>
        ))}
      </div>
      <Button minimal icon="trash" intent="danger" text="Remove insert" onClick={onRemove} />
    </div>
  );
}

function PluginGui({
  project,
  plugin,
  audioEngine,
  nativeWidth,
  nativeHeight,
  onUpdate,
  onOpenParameterMenu,
}: {
  project: DawProject;
  plugin: PluginInstance;
  audioEngine: AudioEngine;
  nativeWidth: number;
  nativeHeight: number;
  onUpdate: (recipe: (draft: PluginInstance) => void) => void;
  onOpenParameterMenu: (target: ParameterContextTarget) => void;
}): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null);
  const update = useRef(onUpdate);
  const openParameterMenu = useRef(onOpenParameterMenu);
  const instance = useRef({ project, plugin });
  update.current = onUpdate;
  openParameterMenu.current = onOpenParameterMenu;
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let active = true;
    let gui: HTMLElement | null = null;
    let resizeFrame = 0;
    let resizeObserver: ResizeObserver | null = null;
    const onContextRequest = (event: Event) => {
      event.preventDefault();
      openParameterMenu.current((event as CustomEvent<ParameterContextTarget>).detail);
    };
    void audioEngine
      .createPluginGui(instance.current.project, instance.current.plugin, (id, value) => {
        update.current((draft) => {
          draft.parameters[id] = value;
        });
      })
      .then((element) => {
        gui = element;
        if (!active) return;
        element.addEventListener(PARAMETER_CONTEXT_REQUEST_EVENT, onContextRequest);
        const guiHost = host.current;
        guiHost?.replaceChildren(element);
        const fitGui = () => {
          if (!guiHost) return;
          const scale = Math.max(
            0.1,
            Math.min(guiHost.clientWidth / nativeWidth, guiHost.clientHeight / nativeHeight),
          );
          element.style.transform = `scale(${scale.toFixed(5)})`;
          element.style.transformOrigin = "top left";
        };
        resizeObserver = new ResizeObserver(fitGui);
        if (guiHost) resizeObserver.observe(guiHost);
        resizeFrame = window.requestAnimationFrame(fitGui);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        console.error(`Unable to initialize the ${instance.current.plugin.name} GUI`, error);
        if (active) setStatus("error");
      });
    return () => {
      active = false;
      window.cancelAnimationFrame(resizeFrame);
      resizeObserver?.disconnect();
      gui?.removeEventListener(PARAMETER_CONTEXT_REQUEST_EVENT, onContextRequest);
      gui?.remove();
    };
  }, [audioEngine, nativeHeight, nativeWidth]);

  return (
    <div className="plugin-gui-viewport">
      {status !== "ready" && (
        <div className={`plugin-gui-status${status === "error" ? " is-error" : ""}`}>
          {status === "loading" ? `Loading ${plugin.name}…` : `${plugin.name} GUI unavailable`}
        </div>
      )}
      <div ref={host} className="plugin-gui-host" />
    </div>
  );
}
const BASIC_SYNTH_WAVEFORMS: readonly OscillatorType[] = ["sine", "sawtooth", "square", "triangle"];
const BASIC_SYNTH_NUMERIC_PARAMETERS = new Set([
  "attack",
  "decay",
  "sustain",
  "release",
  "cutoff",
  "resonance",
  "gain",
  "portamento_time",
]);

function applyBasicSynthParameter(track: Track, id: string, value: number): void {
  if (id === "waveform") {
    track.synth.waveform =
      BASIC_SYNTH_WAVEFORMS[Math.max(0, Math.min(3, Math.round(value)))] ?? "sawtooth";
    return;
  }
  if (BASIC_SYNTH_NUMERIC_PARAMETERS.has(id)) {
    if (id === "portamento_time") {
      track.synth.portamentoTime = value;
      return;
    }
    track.synth[
      id as "attack" | "decay" | "sustain" | "release" | "cutoff" | "resonance" | "gain"
    ] = value;
  }
}

function basicSynthPresetParameters(track: Track): Record<string, number> {
  return {
    waveform: Math.max(0, BASIC_SYNTH_WAVEFORMS.indexOf(track.synth.waveform)),
    attack: track.synth.attack,
    decay: track.synth.decay,
    sustain: track.synth.sustain,
    release: track.synth.release,
    cutoff: track.synth.cutoff,
    resonance: track.synth.resonance,
    gain: track.synth.gain,
    portamento_time: track.synth.portamentoTime ?? 0.08,
  };
}
