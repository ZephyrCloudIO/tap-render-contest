import {
  findEventRange,
  TRANSPORT_EPSILON_STEPS,
  TransportOwnership,
  type TransportSegment,
  TransportTimeline,
} from "@tap-daw/audio-engine";
import { hasSamplerProcessing, samplerProcessingSignature } from "@tap-daw/sampler/processing";
import { SamplerProcessingWorker } from "@tap-daw/sampler/processing-worker";
import { DEFAULT_SAMPLER_SETTINGS } from "@tap-daw/sampler/settings";
import { BusCompressorHostEffect } from "@tap-daw/vst-bus-compressor/host";
import { DelayHostEffect } from "@tap-daw/vst-delay/host";
import { FractureHostEffect } from "@tap-daw/vst-fracture/host";
import { LpHostEffect } from "@tap-daw/vst-lp/host";
import { MonoLiteHostInstrument } from "@tap-daw/vst-monolite/host";
import type { MonoLiteParameterValues } from "@tap-daw/vst-monolite/parameters";
import { ReverbHostEffect } from "@tap-daw/vst-reverb/host";
import { SimpleSynthHostInstrument } from "@tap-daw/vst-simple-synth/host";
import type { SimpleSynthParameterValues } from "@tap-daw/vst-simple-synth/parameters";
import { SirenHostInstrument, type SirenInstrumentState } from "@tap-daw/vst-siren/host";
import { TapeMachineHostEffect } from "@tap-daw/vst-tape-machine/host";
import {
  createWeblerInstrument,
  type WeblerInstrument,
  type WeblerParameterId,
} from "@tap-daw/vst-webler";
import {
  ArrangementCompileCancelledError,
  ArrangementCompilerWorker,
} from "./arrangementCompilerWorker";
import {
  ARRANGEMENT_EVENT_KIND,
  arrangementEventsAreCurrent,
  arrangementProjectSourcesAreEqual,
  bindArrangementEventSource,
  type CompiledArrangementEvents,
  compileArrangementEvents,
} from "./arrangementEvents";
import {
  AudioPreparationQueue,
  type AudioPreparationStatus,
  type AudioPreparationTask,
} from "./audioPreparationQueue";
import {
  automationValueAtStep,
  projectBpmAtStep,
  projectStepRangeDurationSeconds,
} from "./automation";
import { isInfiniteNote } from "./channelRackNotes";
import {
  type DawProject,
  type DrumPad,
  type MixerChannel,
  type PluginInstance,
  projectEndStep,
  STEPS_PER_BAR,
  type Track,
} from "./model";
import { createPlaybackPreparationPlan, type PreparationTarget } from "./playbackPreparation";
import { createPluginAudioGraph, type PluginAudioGraph } from "./plugins";
import { type RenderPlaylistItem, RenderPlaylistPlayer } from "./renderPlaylistPlayer";
import { RenderSamplePlayer } from "./renderSamplePlayer";
import { getSample } from "./storage";
import { WamRenderSequencer, wamHostGroupFor } from "./wamRenderSequencer";
import {
  createWamSequencerCompilerInput,
  createWamSequencerPlan,
  type WamSequencerPlan,
  type WamSequencerTarget,
} from "./wamSequencerPlan";
import { WamSequencerCompilerWorker } from "./wamSequencerWorker";

type StepListener = (absoluteStep: number) => void;

export interface StereoMeterLevel {
  left: number;
  right: number;
}

export interface ForwardRenderedAudio {
  audioBuffer?: AudioBuffer;
  channels: readonly Float32Array[];
  sampleRate: number;
}

export interface ForwardRenderAudioOptions {
  durationSeconds: number;
  fromStep?: number;
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
}

export interface OfflineRenderAudioOptions extends ForwardRenderAudioOptions {
  endStep?: number;
  sampleRate: number;
}

/** Keeps only mixer branches that can receive audio during this render. */
function offlineSignalPathProject(
  project: DawProject,
  effectChannels: readonly PreparationTarget[],
): DawProject {
  const activeChannelIds = new Set(effectChannels.map((target) => target.id));
  for (const channel of project.mixerChannels) {
    if (channel.solo) activeChannelIds.add(channel.id);
  }
  if (project.mixerChannels.every((channel) => activeChannelIds.has(channel.id))) return project;
  return {
    ...project,
    mixerChannels: project.mixerChannels.filter((channel) => activeChannelIds.has(channel.id)),
  };
}

function startCancellableOfflineRendering(
  context: OfflineAudioContext,
  signal?: AbortSignal,
  onProgress?: (progress: number) => void,
): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const durationSeconds = context.length / context.sampleRate;
    const reportProgress = () => {
      onProgress?.(
        Math.max(0, Math.min(0.999, context.currentTime / Math.max(durationSeconds, 1e-6))),
      );
    };
    const progressTimer = onProgress ? setInterval(reportProgress, 50) : undefined;
    const cleanup = () => {
      if (progressTimer !== undefined) clearInterval(progressTimer);
      signal?.removeEventListener("abort", abort);
    };
    const abort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      const renderQuantumSeconds = 128 / context.sampleRate;
      const finalSuspendTime = context.length / context.sampleRate - renderQuantumSeconds;
      const suspendAt = Math.min(finalSuspendTime, context.currentTime + renderQuantumSeconds);
      if (context.state === "running" && suspendAt > context.currentTime) {
        void context.suspend(suspendAt).catch(() => undefined);
      }
      reject(new DOMException("Audio render cancelled", "AbortError"));
    };
    signal?.addEventListener("abort", abort, { once: true });
    reportProgress();
    context.startRendering().then(
      (rendered) => {
        if (settled) return;
        settled = true;
        cleanup();
        onProgress?.(1);
        resolve(rendered);
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      },
    );
    if (signal?.aborted) abort();
  });
}

interface PendingForwardCapture extends ForwardRenderAudioOptions {
  reject: (error: unknown) => void;
  resolve: (audio: ForwardRenderedAudio) => void;
}

interface HeldWeblerNote {
  instrument: WeblerInstrument;
  noteId: string;
}

interface MixerControlNodes {
  gain: GainNode;
  leftCross: GainNode;
  leftDirect: GainNode;
  pan: StereoPannerNode;
  rightCross: GainNode;
  rightDirect: GainNode;
}

interface PreviewWeblerNote {
  trackId: string;
  token: symbol;
}

interface HeldSirenNote {
  instrument: SirenHostInstrument;
  pitch: number;
}

interface PreviewSirenNote {
  trackId: string;
  token: symbol;
}

type BasicSynthKind = "monolite" | "gridline-simple-synth";

interface HostedBasicSynth {
  instanceId: string;
  kind: BasicSynthKind;
  output: AudioNode;
  connect(destination: AudioNode): void;
  setParameters(values: Record<string, number>): Promise<void>;
  scheduleParameter(id: string, value: number, time: number): void;
  syncParameterDisplay(id: string, value: number): void;
  setPortamento(fromPitch: number, seconds: number): void;
  noteOn(note: number, velocity: number, time: number): void;
  noteOff(note: number, time: number): void;
  allNotesOff(time: number): void;
  clearScheduledEvents(time: number): Promise<void>;
  createGui(onChange: (id: string, value: number) => void): Promise<HTMLElement>;
  destroy(): void;
}

interface HeldBasicSynthNote {
  instrument: HostedBasicSynth;
  pitch: number;
}

interface PreviewBasicSynthNote {
  trackId: string;
  token: symbol;
}

const BASIC_SYNTH_WAVEFORMS: readonly OscillatorType[] = ["sine", "sawtooth", "square", "triangle"];
function isBasicSynth(
  track: Track,
): track is Track & { synth: Track["synth"] & { instrument: BasicSynthKind } } {
  return (
    track.synth.instrument === "monolite" || track.synth.instrument === "gridline-simple-synth"
  );
}
function basicSynthParameters(track: Track): Record<string, number> {
  return {
    waveform: Math.max(0, BASIC_SYNTH_WAVEFORMS.indexOf(track.synth.waveform)),
    attack: track.synth.attack,
    decay: track.synth.decay,
    sustain: track.synth.sustain,
    release: track.synth.release,
    portamento_time: track.synth.portamentoTime ?? 0.08,
    cutoff: track.synth.cutoff,
    resonance: track.synth.resonance,
    gain: track.synth.gain,
  };
}

function transportAutomationTimingSignature(project: DawProject): string {
  return JSON.stringify({
    items: project.playlistAutomationItems
      .filter((item) => item.target.kind === "transport")
      .map((item) => ({
        lane: item.lane,
        lengthBars: item.lengthBars,
        muted: item.muted,
        points: item.points,
        startBar: item.startBar,
        target: item.target,
      })),
    tracks: (project.playlistTracks ?? []).map((track) => ({
      muted: track.muted,
      solo: track.solo,
    })),
  });
}

function renderSequencerConfigurationIsCurrent(left: DawProject, right: DawProject): boolean {
  if (
    left.bpm !== right.bpm ||
    left.swing !== right.swing ||
    left.loopEnabled !== right.loopEnabled ||
    left.loopStart !== right.loopStart ||
    left.loopEnd !== right.loopEnd ||
    transportAutomationTimingSignature(left) !== transportAutomationTimingSignature(right) ||
    left.tracks.length !== right.tracks.length
  ) {
    return false;
  }
  return left.tracks.every((track, index) => {
    const other = right.tracks[index];
    if (
      track.id !== other.id ||
      track.kind !== other.kind ||
      track.synth.instrument !== other.synth.instrument
    ) {
      return false;
    }
    if (track.kind === "drum") {
      if (track.pads.length !== other.pads.length) return false;
      return track.pads.every((pad, padIndex) => {
        const otherPad = other.pads[padIndex];
        return pad.sampleId === otherPad?.sampleId && pad.volume === otherPad?.volume;
      });
    }
    if (track.synth.instrument === "sampler") {
      return (
        track.sampleId === other.sampleId &&
        JSON.stringify(track.synth.sampler) === JSON.stringify(other.synth.sampler)
      );
    }
    return true;
  });
}

interface HostedPluginEffect {
  input: AudioNode;
  output: AudioNode;
  sidechainInput?: AudioNode;
  setParameters(values: Record<string, number>, bpm: number): void;
  scheduleParameter(id: string, value: number, time: number): void;
  syncParameterDisplay(id: string, value: number): void;
  reset(): Promise<void>;
  createGui(onParameterChange: (id: string, value: number) => void): Promise<HTMLElement>;
  disconnect(): void;
  destroy(): void;
}

function isHostedPluginEffect(insert: PluginInstance): boolean {
  return (
    insert.pluginType === "filter" ||
    insert.pluginType === "fracture" ||
    insert.pluginType === "delay" ||
    insert.pluginType === "reverb" ||
    insert.pluginType === "compressor" ||
    insert.pluginType === "tape-machine"
  );
}

const METER_FLOOR_DB = -60;
const MAX_PROCESSED_SAMPLER_BUFFERS = 24;
const SCHEDULER_INTERVAL_MS = 25;
// Covers the measured 250 ms UI-thread stress case and the ~430 ms lazy editor-opening path.
// Longer stalls still require moving the sequencer event queue into an AudioWorklet.
const SCHEDULER_LOOKAHEAD_SECONDS = 0.5;
// Playlist's finest Alt+modifier loop grid is 1/256 bar, or 1/16 of a step.
const MIN_LOOP_LENGTH_STEPS = 1 / 16;

/** Maps the mixer’s 0–125% fader scale to gain, with the final 25% reaching +5.6 dB. */
function mixerLevelToGain(level: number): number {
  if (level <= 0) return 0;
  if (level <= 1) return level;
  return 10 ** ((((Math.min(level, 1.25) - 1) / 0.25) * 5.6) / 20);
}

export function samplesToMeterLevel(samples: Float32Array<ArrayBufferLike>): number {
  if (samples.length === 0) return 0;
  let squaredTotal = 0;
  for (const sample of samples) squaredTotal += sample * sample;
  const rms = Math.sqrt(squaredTotal / samples.length);
  if (rms <= 0.001) return 0;
  const decibels = 20 * Math.log10(rms);
  return Math.max(0, Math.min(1, (decibels - METER_FLOOR_DB) / -METER_FLOOR_DB));
}

export class AudioEngine {
  private readonly audioContextOptions: AudioContextOptions;
  private context: AudioContext | null = null;
  private masterInput: GainNode | null = null;
  private readonly mixerInputs = new Map<string, GainNode>();
  private readonly trackOutputs = new Map<
    string,
    { gain: GainNode; pan: StereoPannerNode; analyser: AnalyserNode }
  >();
  private masterControls: { gain: GainNode; pan: StereoPannerNode } | null = null;
  private outputGate: GainNode | null = null;
  private outputGateTarget: AudioNode | null = null;
  private outputGateConnected = false;
  private outputMuted = false;
  private audibilityGeneration = 0;
  private readonly mixerControls = new Map<string, MixerControlNodes>();
  private readonly mixerSendControls = new Map<string, GainNode>();
  private readonly compressorSidechainInputs = new Map<string, AudioNode[]>();
  private mixerSignature = "";
  private mixerNodes: AudioNode[] = [];
  private pluginGraphs: PluginAudioGraph[] = [];
  private readonly pluginControls = new Map<string, PluginAudioGraph>();
  private readonly meterAnalysers = new Map<string, AnalyserNode>();
  private readonly meterBuffers = new Map<string, Float32Array<ArrayBuffer>>();
  private readonly meterLevels = new Map<string, number>();
  private readonly stereoMeterAnalysers = new Map<
    string,
    { left: AnalyserNode; right: AnalyserNode }
  >();
  private readonly stereoMeterBuffers = new Map<
    string,
    { left: Float32Array<ArrayBuffer>; right: Float32Array<ArrayBuffer> }
  >();
  private readonly stereoMeterLevels = new Map<string, StereoMeterLevel>();
  private timer: number | null = null;
  private readonly playbackOwnership = new TransportOwnership();
  private readonly transportTimeline = new TransportTimeline();
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly processedSamplerBuffers = new Map<string, AudioBuffer>();
  private readonly processedSamplerBufferPromises = new Map<string, Promise<AudioBuffer | null>>();
  private samplerProcessingWorker: SamplerProcessingWorker | null = null;
  private readonly sources = new Set<AudioScheduledSourceNode>();
  private readonly playlistLaneGains = new Map<number, GainNode>();
  private arrangementEvents: CompiledArrangementEvents | null = null;
  private readonly arrangementCompiler = new ArrangementCompilerWorker();
  private continuationCache: {
    events: CompiledArrangementEvents;
    indices: readonly number[];
    step: number;
  } | null = null;
  private pendingEffectReset: Promise<void> = Promise.resolve();
  private pendingInstrumentFlush: Promise<void> = Promise.resolve();
  private readonly previewSynthNotes = new Map<number, PreviewBasicSynthNote>();
  private readonly basicSynthInstruments = new Map<string, HostedBasicSynth>();
  private readonly basicSynthInstrumentPromises = new Map<string, Promise<HostedBasicSynth>>();
  private readonly basicSynthParameterSources = new Map<string, Track["synth"]>();
  private readonly heldBasicSynthNotes = new Map<string, HeldBasicSynthNote>();
  private readonly weblerInstruments = new Map<string, WeblerInstrument>();
  private readonly heldWeblerNotes = new Map<string, HeldWeblerNote>();
  private readonly previewWeblerNotes = new Map<number, PreviewWeblerNote>();
  private readonly weblerInstrumentPromises = new Map<string, Promise<WeblerInstrument>>();
  private readonly weblerParameterSources = new Map<string, object | undefined>();
  private readonly sirenInstruments = new Map<string, SirenHostInstrument>();
  private readonly sirenInstrumentPromises = new Map<string, Promise<SirenHostInstrument>>();
  private readonly sirenStateSignatures = new Map<string, string>();
  private readonly lastScheduledPitches = new Map<string, number>();
  private readonly heldSirenNotes = new Map<string, HeldSirenNote>();
  private readonly previewSirenNotes = new Map<number, PreviewSirenNote>();
  private readonly hostedEffects = new Map<string, HostedPluginEffect>();
  private readonly hostedEffectPromises = new Map<string, Promise<HostedPluginEffect>>();
  private readonly hostedEffectParameterSources = new Map<
    string,
    { bpm: number; parameters: PluginInstance["parameters"] }
  >();
  private readonly hostedEffectFailures = new Set<string>();
  private readonly queuedHostedEffectIds = new Set<string>();
  private readonly preparationQueue = new AudioPreparationQueue(4);
  private readonly preparationOwners = new Set<number>();
  private wamRenderSequencer: WamRenderSequencer | null = null;
  private wamRenderSequencerPromise: Promise<WamRenderSequencer> | null = null;
  private readonly wamSequencerCompiler = new WamSequencerCompilerWorker();
  private readonly renderSamplePlayers = new Map<string, RenderSamplePlayer>();
  private readonly renderSamplePlayerPromises = new Map<
    string,
    Promise<RenderSamplePlayer | null>
  >();
  private readonly renderSampleConfigurationSignatures = new Map<string, string>();
  private renderPlaylistPlayer: RenderPlaylistPlayer | null = null;
  private renderPlaylistPlayerPromise: Promise<RenderPlaylistPlayer | null> | null = null;
  private renderPlaylistPlayerGeneration = 0;
  private renderPlaylistResourceSignature = "";
  private renderPlaylistItemSignature = "";
  private pendingForwardCapture: PendingForwardCapture | null = null;
  private cancelForwardCapture: ((reason?: unknown) => void) | null = null;

  constructor(audioContextOptions: AudioContextOptions = { latencyHint: "interactive" }) {
    this.audioContextOptions = audioContextOptions;
  }

  private async ensureContext(): Promise<AudioContext> {
    if (!this.context) {
      this.context = new AudioContext(this.audioContextOptions);
    }
    if (this.context.state === "suspended") await this.context.resume();
    return this.context;
  }

  private async ensureAudibleContext(audibilityGeneration: number): Promise<AudioContext | null> {
    const context = await this.ensureContext();
    await Promise.all([this.pendingEffectReset, this.pendingInstrumentFlush]);
    if (!this.isAudibilityCurrent(audibilityGeneration)) return null;
    this.openOutput(context.currentTime);
    return context;
  }

  /**
   * Builds and schedules a complete project into an offline context. Asset-backed and hosted-WAM
   * projects must be rejected by the caller before using this synchronous scheduling seam.
   */
  scheduleOfflineProject(
    project: DawProject,
    context: OfflineAudioContext,
    fromStep = 0,
    toStep = projectEndStep(project),
  ): number {
    if (this.context) throw new Error("Audio engine already owns a context");
    this.context = context as unknown as AudioContext;
    this.syncMixer(project);

    const firstStep = Math.max(0, fromStep);
    const endStep = Math.max(firstStep, Math.min(projectEndStep(project), toStep));
    let scheduledAt = 0;
    let segmentStart = firstStep;
    while (segmentStart < endStep) {
      const stepIndex = Math.floor(segmentStart);
      const segmentEnd = Math.min(endStep, stepIndex + 1);
      const secondsPerStep = 60 / projectBpmAtStep(project, stepIndex) / 4;
      const segmentDuration =
        (segmentEnd - segmentStart) *
        (secondsPerStep + (stepIndex % 2 === 1 ? secondsPerStep * project.swing : 0));
      if (firstStep === 0 && segmentStart === stepIndex && segmentEnd === stepIndex + 1) {
        this.scheduleProjectStep(project, stepIndex, scheduledAt, secondsPerStep);
      } else {
        this.scheduleProjectRange(
          project,
          {
            cycleStart: segmentStart === firstStep,
            endAt: scheduledAt + segmentDuration,
            endStep: segmentEnd,
            startAt: scheduledAt,
            startStep: segmentStart,
          },
          secondsPerStep,
        );
      }
      scheduledAt += segmentDuration;
      segmentStart = segmentEnd;
    }
    this.releaseAllHeldVoices(scheduledAt);
    return scheduledAt;
  }

  async start(getProject: () => DawProject, onStep: StepListener, fromStep = 0): Promise<boolean> {
    const playbackGeneration = this.playbackOwnership.begin();
    this.preparationQueue.cancelPending();
    this.haltPlayback("restart");
    await Promise.all([this.pendingEffectReset, this.pendingInstrumentFlush]);
    if (!this.isPlaybackCurrent(playbackGeneration)) return false;
    const context = await this.ensureContext();
    if (!this.isPlaybackCurrent(playbackGeneration)) return false;
    const initialProject = getProject();
    const arrangementEvents = await this.arrangementEventsForPlayback(
      initialProject,
      playbackGeneration,
    );
    if (!arrangementEvents || !this.isPlaybackCurrent(playbackGeneration)) return false;
    const preparationPlan = createPlaybackPreparationPlan(
      initialProject,
      arrangementEvents,
      fromStep,
    );
    this.preparationOwners.add(playbackGeneration);
    try {
      await this.prepareHostedEffects(initialProject, preparationPlan.effectChannels);
      if (!this.isPlaybackCurrent(playbackGeneration)) return false;
      this.syncMixer(initialProject, false);
      await this.prepareInstruments(
        initialProject,
        arrangementEvents,
        preparationPlan.instrumentTracks,
        preparationPlan.playlistAudio,
      );
    } finally {
      this.preparationOwners.delete(playbackGeneration);
    }
    if (!this.isPlaybackCurrent(playbackGeneration)) return false;
    const startsAt = context.currentTime + (this.pendingForwardCapture ? 0.25 : 0.05);
    this.transportTimeline.reset(fromStep, startsAt);
    if (this.pendingForwardCapture) {
      const capture = this.pendingForwardCapture;
      this.pendingForwardCapture = null;
      this.beginForwardCapture(initialProject, startsAt, capture);
    }
    const renderSequencerReady = await this.configureRenderSequencer(
      initialProject,
      arrangementEvents,
      fromStep,
      startsAt,
      playbackGeneration,
    );
    if (!this.isPlaybackCurrent(playbackGeneration)) return false;
    if (!renderSequencerReady) {
      this.playbackOwnership.invalidate();
      this.haltPlayback();
      return false;
    }
    this.openOutput(context.currentTime);
    let playbackProject = initialProject;
    let playbackEvents = arrangementEvents;
    let observedProject = initialProject;
    let pendingRefreshProject: DawProject | null = null;
    let refreshApplying = false;
    let refreshVersion = 0;
    let schedule: () => void;

    const applyRefresh = async (
      compiledEvents: CompiledArrangementEvents,
      version: number,
    ): Promise<void> => {
      if (!this.isPlaybackCurrent(playbackGeneration) || version !== refreshVersion) return;
      const applyStartedAt = performance.now();
      refreshApplying = true;
      const position = this.transportTimeline.positionAt(context.currentTime, fromStep);
      this.silenceOutput();
      this.stopScheduledSources();
      const releaseAt = context.currentTime;
      const stopRenderSequencer = this.wamRenderSequencer?.stop() ?? Promise.resolve();
      const flush = () =>
        stopRenderSequencer.then(() => this.clearScheduledInstrumentEvents(releaseAt));
      this.pendingInstrumentFlush = this.pendingInstrumentFlush.then(flush, flush);
      await Promise.all([this.pendingEffectReset, this.pendingInstrumentFlush]);
      if (!this.isPlaybackCurrent(playbackGeneration) || version !== refreshVersion) return;
      const project = pendingRefreshProject;
      if (!project) return;
      const reboundEvents = bindArrangementEventSource(compiledEvents, project);
      this.arrangementEvents = reboundEvents;
      playbackEvents = reboundEvents;
      playbackProject = project;
      const restartAt = context.currentTime + 0.05;
      this.transportTimeline.reset(position, restartAt);
      const renderSequencerReady = await this.configureRenderSequencer(
        project,
        reboundEvents,
        position,
        restartAt,
        playbackGeneration,
      );
      if (!this.isPlaybackCurrent(playbackGeneration) || version !== refreshVersion) return;
      if (!renderSequencerReady) {
        refreshApplying = false;
        this.playbackOwnership.invalidate();
        this.haltPlayback();
        return;
      }
      const latestProject = pendingRefreshProject;
      if (!latestProject) return;
      if (
        !arrangementProjectSourcesAreEqual(project, latestProject) ||
        !renderSequencerConfigurationIsCurrent(project, latestProject)
      ) {
        refreshVersion += 1;
        void applyRefresh(reboundEvents, refreshVersion);
        return;
      }
      if (latestProject !== project) {
        playbackProject = latestProject;
        playbackEvents = bindArrangementEventSource(reboundEvents, latestProject);
        this.arrangementEvents = playbackEvents;
      }
      pendingRefreshProject = null;
      refreshApplying = false;
      this.openOutput(context.currentTime);
      const metrics = (
        window as typeof window & {
          __gridlinePerformanceMetrics?: {
            arrangementRefreshApplyMs?: number;
            arrangementRefreshes?: number;
          };
        }
      ).__gridlinePerformanceMetrics;
      if (metrics) {
        metrics.arrangementRefreshApplyMs = performance.now() - applyStartedAt;
        metrics.arrangementRefreshes = (metrics.arrangementRefreshes ?? 0) + 1;
      }
      schedule();
    };

    const beginRefresh = (project: DawProject, reuseCurrentEvents: boolean): void => {
      refreshVersion += 1;
      const version = refreshVersion;
      this.arrangementCompiler.cancel();
      this.wamSequencerCompiler.cancel();
      pendingRefreshProject = project;
      if (reuseCurrentEvents) {
        void applyRefresh(playbackEvents, version);
        return;
      }
      const startedAt = performance.now();
      let pendingEvents: ReturnType<ArrangementCompilerWorker["compile"]>;
      try {
        pendingEvents = this.arrangementCompiler.compile(project);
      } catch (error) {
        console.error("Unable to dispatch live arrangement refresh", error);
        return;
      }
      const metrics = (
        window as typeof window & {
          __gridlinePerformanceMetrics?: {
            arrangementRefreshCompileMs?: number;
            arrangementRefreshDispatchMs?: number;
          };
        }
      ).__gridlinePerformanceMetrics;
      if (metrics) metrics.arrangementRefreshDispatchMs = performance.now() - startedAt;
      void pendingEvents
        .then((events) => {
          if (metrics) metrics.arrangementRefreshCompileMs = performance.now() - startedAt;
          return applyRefresh(bindArrangementEventSource(events, project), version);
        })
        .catch((error) => {
          if (error instanceof ArrangementCompileCancelledError || version !== refreshVersion) {
            return;
          }
          if (!this.isPlaybackCurrent(playbackGeneration)) return;
          console.warn(
            "Arrangement refresh worker unavailable; compiling on the host thread",
            error,
          );
          void applyRefresh(compileArrangementEvents(project), version);
        });
    };

    schedule = () => {
      if (!this.isPlaybackCurrent(playbackGeneration)) return;
      const project = getProject();
      if (project !== observedProject) {
        this.syncMixer(project);
        observedProject = project;
        if (arrangementEventsAreCurrent(playbackEvents, project)) {
          const needsSequencerRefresh = !renderSequencerConfigurationIsCurrent(
            playbackProject,
            project,
          );
          if (refreshApplying || needsSequencerRefresh) beginRefresh(project, true);
          else {
            if (pendingRefreshProject) {
              refreshVersion += 1;
              this.arrangementCompiler.cancel();
              pendingRefreshProject = null;
              refreshApplying = false;
            }
            playbackProject = project;
          }
        } else if (
          pendingRefreshProject &&
          arrangementProjectSourcesAreEqual(pendingRefreshProject, project)
        ) {
          pendingRefreshProject = project;
        } else {
          beginRefresh(project, false);
        }
      }
      if (refreshApplying) return;
      const secondsPerStep = 60 / playbackProject.bpm / 4;
      const projectEnd = projectEndStep(playbackProject);
      const loopStartStep = Math.max(0, playbackProject.loopStart * STEPS_PER_BAR);
      const loopEndStep = Math.max(
        loopStartStep + MIN_LOOP_LENGTH_STEPS,
        playbackProject.loopEnd * STEPS_PER_BAR,
      );
      const playbackStartStep = playbackProject.loopEnabled ? loopStartStep : 0;
      const playbackEndStep = playbackProject.loopEnabled ? loopEndStep : projectEnd;
      const result = this.transportTimeline.scheduleUntil({
        now: context.currentTime,
        lookaheadSeconds: SCHEDULER_LOOKAHEAD_SECONDS,
        secondsPerStep,
        secondsPerStepAtStep: (step) => 60 / projectBpmAtStep(playbackProject, step) / 4,
        swing: playbackProject.swing,
        startStep: playbackStartStep,
        endStep: playbackEndStep,
        onIntegerStep: (step, at) => {
          if (playbackProject.metronomeEnabled && step % (STEPS_PER_BAR / 4) === 0) {
            this.scheduleMetronome(at, step % STEPS_PER_BAR === 0);
          }
          this.scheduleAutomation(playbackProject, step, at);
        },
      });
      onStep(result.position);
    };
    schedule();
    if (!this.isPlaybackCurrent(playbackGeneration)) return false;
    this.timer = window.setInterval(schedule, SCHEDULER_INTERVAL_MS);
    return true;
  }

  stop(): void {
    this.cancelForwardCapture?.();
    this.pendingForwardCapture?.reject(new DOMException("Audio render cancelled", "AbortError"));
    this.pendingForwardCapture = null;
    this.playbackOwnership.invalidate();
    this.preparationQueue.cancelPending();
    this.haltPlayback();
  }

  getPreparationStatus(): AudioPreparationStatus {
    const status = this.preparationQueue.status;
    return { ...status, ready: status.ready && this.preparationOwners.size === 0 };
  }

  async renderForward(
    project: DawProject,
    options: ForwardRenderAudioOptions,
  ): Promise<ForwardRenderedAudio> {
    this.stop();
    const capture = new Promise<ForwardRenderedAudio>((resolve, reject) => {
      this.pendingForwardCapture = { ...options, reject, resolve };
    });
    try {
      const started = await this.start(
        () => project,
        () => undefined,
        options.fromStep ?? 0,
      );
      if (!started) throw new Error("The audio engine could not start the render.");
      return await capture;
    } catch (error) {
      this.pendingForwardCapture?.reject(error);
      this.pendingForwardCapture = null;
      this.cancelForwardCapture?.(error);
      await capture.catch(() => undefined);
      throw error;
    } finally {
      this.stop();
    }
  }

  async renderOffline(
    project: DawProject,
    options: OfflineRenderAudioOptions,
  ): Promise<ForwardRenderedAudio> {
    if (this.context) throw new Error("Audio engine already owns a context");
    if (options.signal?.aborted) {
      throw new DOMException("Audio render cancelled", "AbortError");
    }

    const fromStep = Math.max(0, options.fromStep ?? 0);
    const endStep = Math.max(fromStep, options.endStep ?? projectEndStep(project));
    const frameCount = Math.max(1, Math.ceil(options.durationSeconds * options.sampleRate));
    const context = new OfflineAudioContext(2, frameCount, options.sampleRate);
    this.context = context as unknown as AudioContext;
    const playbackGeneration = this.playbackOwnership.begin();
    const arrangement = this.arrangementEventsFor(project);
    const preparationPlan = createPlaybackPreparationPlan(project, arrangement, fromStep);
    const signalPathProject = offlineSignalPathProject(project, preparationPlan.effectChannels);

    options.onProgress?.(0);
    await this.prepareHostedEffects(signalPathProject, preparationPlan.effectChannels);
    if (!this.isPlaybackCurrent(playbackGeneration)) {
      throw new DOMException("Audio render cancelled", "AbortError");
    }
    this.syncMixer(signalPathProject, false);
    await this.prepareInstruments(
      signalPathProject,
      arrangement,
      preparationPlan.instrumentTracks,
      preparationPlan.playlistAudio,
    );
    if (!this.isPlaybackCurrent(playbackGeneration) || options.signal?.aborted) {
      throw new DOMException("Audio render cancelled", "AbortError");
    }

    const sequencerReady = await this.configureRenderSequencer(
      signalPathProject,
      arrangement,
      fromStep,
      0,
      playbackGeneration,
      false,
    );
    if (!sequencerReady) throw new Error("The fast render sequencer could not start.");
    this.scheduleOfflineAutomation(signalPathProject, fromStep, endStep);
    this.openOutput(0);
    const rendered = await startCancellableOfflineRendering(
      context,
      options.signal,
      options.onProgress,
    );
    if (options.signal?.aborted) {
      throw new DOMException("Audio render cancelled", "AbortError");
    }
    options.onProgress?.(1);
    return {
      audioBuffer: rendered,
      channels: Array.from({ length: Math.min(2, rendered.numberOfChannels) }, (_, channel) =>
        rendered.getChannelData(channel),
      ),
      sampleRate: rendered.sampleRate,
    };
  }

  private scheduleOfflineAutomation(project: DawProject, fromStep: number, endStep: number): void {
    let scheduledAt = 0;
    let segmentStart = fromStep;
    while (segmentStart < endStep) {
      const nearestStep = Math.round(segmentStart);
      if (Math.abs(segmentStart - nearestStep) < TRANSPORT_EPSILON_STEPS) {
        this.scheduleAutomation(project, nearestStep, scheduledAt);
      }
      const stepIndex = Math.floor(segmentStart);
      const segmentEnd = Math.min(endStep, stepIndex + 1);
      scheduledAt += projectStepRangeDurationSeconds(project, segmentStart, segmentEnd);
      segmentStart = segmentEnd;
    }
  }

  private beginForwardCapture(
    project: DawProject,
    startsAt: number,
    request: PendingForwardCapture,
  ): void {
    const context = this.context;
    const source = this.meterAnalysers.get(project.masterChannel.id);
    if (!context || !source) {
      request.reject(new Error("The master output is unavailable for rendering."));
      return;
    }
    if (request.signal?.aborted) {
      request.reject(new DOMException("Audio render cancelled", "AbortError"));
      return;
    }

    const channelCount = 2;
    const targetFrames = Math.max(1, Math.ceil(request.durationSeconds * context.sampleRate));
    const chunks: Float32Array[][] = Array.from({ length: channelCount }, () => []);
    const processor = context.createScriptProcessor(2_048, channelCount, channelCount);
    const silentOutput = context.createGain();
    silentOutput.gain.value = 0;
    let writtenFrames = 0;
    let settled = false;

    // This renderer owns its AudioEngine, so the live bounce can run silently while the normal
    // Studio engine remains available. The zero-gain destination keeps ScriptProcessor active.
    try {
      source.disconnect(context.destination);
    } catch {
      // Some browsers do not expose the exact destination connection for selective disconnect.
    }
    source.connect(processor);
    processor.connect(silentOutput).connect(context.destination);

    const cleanup = () => {
      processor.onaudioprocess = null;
      processor.disconnect();
      silentOutput.disconnect();
      request.signal?.removeEventListener("abort", abort);
      if (this.cancelForwardCapture === cancel) this.cancelForwardCapture = null;
    };
    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      const channels = chunks.map((channelChunks) => {
        const result = new Float32Array(targetFrames);
        let offset = 0;
        for (const chunk of channelChunks) {
          result.set(chunk, offset);
          offset += chunk.length;
        }
        return result;
      });
      request.onProgress?.(1);
      request.resolve({ channels, sampleRate: context.sampleRate });
    };
    const cancel = (reason?: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      request.reject(reason ?? new DOMException("Audio render cancelled", "AbortError"));
    };
    const abort = () => cancel();
    this.cancelForwardCapture = cancel;
    request.signal?.addEventListener("abort", abort, { once: true });

    processor.onaudioprocess = (event) => {
      if (settled) return;
      const blockStart = event.playbackTime;
      const blockFrames = event.inputBuffer.length;
      const blockEnd = blockStart + blockFrames / context.sampleRate;
      if (blockEnd <= startsAt) return;
      const startOffset = Math.max(0, Math.round((startsAt - blockStart) * context.sampleRate));
      const available = Math.max(0, blockFrames - startOffset);
      const copyFrames = Math.min(available, targetFrames - writtenFrames);
      if (copyFrames <= 0) {
        if (writtenFrames >= targetFrames) finish();
        return;
      }
      for (let channel = 0; channel < channelCount; channel += 1) {
        const sourceChannel = event.inputBuffer.getChannelData(
          Math.min(channel, event.inputBuffer.numberOfChannels - 1),
        );
        chunks[channel].push(sourceChannel.slice(startOffset, startOffset + copyFrames));
      }
      writtenFrames += copyFrames;
      request.onProgress?.(writtenFrames / targetFrames);
      if (writtenFrames >= targetFrames) finish();
    };
  }

  pause(fallbackStep = 0): number {
    const position = this.getPlaybackPosition(fallbackStep);
    this.playbackOwnership.invalidate();
    this.preparationQueue.cancelPending();
    this.haltPlayback("pause");
    return position;
  }

  private haltPlayback(mode: "pause" | "restart" | "stop" = "stop"): void {
    this.audibilityGeneration += 1;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.releasePreviewNotes();
    this.transportTimeline.clear();
    if (mode === "stop") this.silenceOutput();
    this.arrangementCompiler.cancel();
    this.wamSequencerCompiler.cancel();
    this.stopScheduledSources();
    const releaseAt = this.context?.currentTime ?? 0;
    const haltRenderSequencer =
      (mode === "pause" ? this.wamRenderSequencer?.pause() : this.wamRenderSequencer?.stop()) ??
      Promise.resolve();
    const finishHalt = () =>
      haltRenderSequencer.then(() => {
        if (mode === "pause") {
          this.releaseAllHeldVoices(releaseAt);
          for (const instrument of this.weblerInstruments.values()) {
            instrument.setTransport(120, false, 0, releaseAt);
          }
          return;
        }
        return this.clearScheduledInstrumentEvents(releaseAt);
      });
    this.pendingInstrumentFlush = this.pendingInstrumentFlush.then(finishHalt, finishHalt);
  }

  private stopScheduledSources(): void {
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        // The source may already have ended.
      }
    }
    this.sources.clear();
    this.lastScheduledPitches.clear();
  }

  private isPlaybackCurrent(playbackGeneration: number | undefined): boolean {
    return this.playbackOwnership.isCurrent(playbackGeneration);
  }

  private isAudibilityCurrent(audibilityGeneration: number | undefined): boolean {
    return audibilityGeneration === undefined || audibilityGeneration === this.audibilityGeneration;
  }

  private isAudioRequestCurrent(
    playbackGeneration: number | undefined,
    audibilityGeneration: number | undefined,
  ): boolean {
    return (
      this.isPlaybackCurrent(playbackGeneration) && this.isAudibilityCurrent(audibilityGeneration)
    );
  }

  getPlaybackPosition(fallbackStep = 0): number {
    if (!this.context) return fallbackStep;
    return this.transportTimeline.positionAt(this.context.currentTime, fallbackStep);
  }

  private openOutput(at: number): void {
    this.outputMuted = false;
    const gain = this.outputGate?.gain;
    if (!gain) return;
    if (!this.outputGateConnected && this.outputGateTarget) {
      this.outputGate?.connect(this.outputGateTarget);
      this.outputGateConnected = true;
    }
    gain.cancelScheduledValues(at);
    gain.setValueAtTime(1, at);
  }

  private silenceOutput(): void {
    this.outputMuted = true;
    const metrics = (
      window as typeof window & {
        __gridlinePerformanceMetrics?: { hardOutputSilences?: number };
      }
    ).__gridlinePerformanceMetrics;
    if (metrics) metrics.hardOutputSilences = (metrics.hardOutputSilences ?? 0) + 1;
    if (this.context && this.outputGate) {
      const at = this.context.currentTime;
      const gain = this.outputGate.gain;
      gain.cancelScheduledValues(at);
      gain.setValueAtTime(0, at);
      if (this.outputGateConnected) this.outputGate.disconnect();
    }
    this.outputGateConnected = false;
    const resetEffects = () =>
      Promise.allSettled([...this.hostedEffects.values()].map((effect) => effect.reset())).then(
        () => undefined,
      );
    this.pendingEffectReset = this.pendingEffectReset.then(resetEffects, resetEffects);
  }

  destroy(): void {
    this.stop();
    this.samplerProcessingWorker?.destroy();
    this.samplerProcessingWorker = null;
    this.processedSamplerBufferPromises.clear();
    this.processedSamplerBuffers.clear();
    this.buffers.clear();
    this.destroyWeblerInstruments();
    this.destroySirenInstruments();
    this.destroyBasicSynthInstruments();
    this.destroyRenderSamplePlayers();
    this.destroyRenderPlaylistPlayer();
    this.destroyHostedEffects();
    this.wamRenderSequencer?.destroy();
    this.arrangementCompiler.destroy();
    this.wamSequencerCompiler.destroy();
    this.wamRenderSequencer = null;
    this.wamRenderSequencerPromise = null;
    const context = this.context as (BaseAudioContext & { close?: () => Promise<void> }) | null;
    if (context?.close) void context.close();
    this.context = null;
    this.arrangementEvents = null;
  }

  getMixerLevels(): Record<string, number> {
    const levels: Record<string, number> = {};
    for (const [channelId, analyser] of this.meterAnalysers) {
      let buffer = this.meterBuffers.get(channelId);
      if (!buffer || buffer.length !== analyser.fftSize) {
        buffer = new Float32Array(analyser.fftSize);
        this.meterBuffers.set(channelId, buffer);
      }
      analyser.getFloatTimeDomainData(buffer);
      const measured = samplesToMeterLevel(buffer);
      const previous = this.meterLevels.get(channelId) ?? 0;
      const level = measured >= previous ? measured : previous * 0.84;
      const visibleLevel = level < 0.006 ? 0 : level;
      this.meterLevels.set(channelId, visibleLevel);
      levels[channelId] = visibleLevel;
    }
    return levels;
  }

  readMixerWaveform(channelId: string, target: Float32Array<ArrayBuffer>): boolean {
    const analyser = this.meterAnalysers.get(channelId);
    if (!analyser || target.length === 0) {
      target.fill(0);
      return false;
    }
    let source = this.meterBuffers.get(channelId);
    if (!source || source.length !== analyser.fftSize) {
      source = new Float32Array(analyser.fftSize);
      this.meterBuffers.set(channelId, source);
    }
    analyser.getFloatTimeDomainData(source);
    let trigger = 0;
    for (let index = 1; index < source.length / 2; index += 1) {
      if (source[index - 1] <= 0 && source[index] > 0) {
        trigger = index;
        break;
      }
    }
    const available = Math.max(1, source.length - trigger - 1);
    for (let index = 0; index < target.length; index += 1) {
      const sourceIndex =
        trigger + Math.round((index / Math.max(1, target.length - 1)) * available);
      target[index] = source[Math.min(source.length - 1, sourceIndex)];
    }
    return true;
  }

  getMixerStereoLevels(): Record<string, StereoMeterLevel> {
    const levels: Record<string, StereoMeterLevel> = {};
    for (const [channelId, analysers] of this.stereoMeterAnalysers) {
      let buffers = this.stereoMeterBuffers.get(channelId);
      if (!buffers || buffers.left.length !== analysers.left.fftSize) {
        buffers = {
          left: new Float32Array(analysers.left.fftSize),
          right: new Float32Array(analysers.right.fftSize),
        };
        this.stereoMeterBuffers.set(channelId, buffers);
      }
      analysers.left.getFloatTimeDomainData(buffers.left);
      analysers.right.getFloatTimeDomainData(buffers.right);
      const measured = {
        left: samplesToMeterLevel(buffers.left),
        right: samplesToMeterLevel(buffers.right),
      };
      const previous = this.stereoMeterLevels.get(channelId) ?? { left: 0, right: 0 };
      const level = {
        left: measured.left >= previous.left ? measured.left : previous.left * 0.84,
        right: measured.right >= previous.right ? measured.right : previous.right * 0.84,
      };
      const visibleLevel = {
        left: level.left < 0.006 ? 0 : level.left,
        right: level.right < 0.006 ? 0 : level.right,
      };
      this.stereoMeterLevels.set(channelId, visibleLevel);
      levels[channelId] = visibleLevel;
    }
    return levels;
  }

  async preview(project: DawProject, track: Track, pitch: number, velocity = 0.72): Promise<void> {
    const audibilityGeneration = this.audibilityGeneration;
    const context = await this.ensureAudibleContext(audibilityGeneration);
    if (!context) return;
    this.syncMixer(project);
    if (track.synth.instrument === "sampler" && track.sampleId) {
      await this.triggerSampler(
        project,
        track,
        pitch,
        context.currentTime,
        0.4,
        velocity,
        undefined,
        audibilityGeneration,
      );
    } else {
      if (track.synth.instrument === "webler") {
        await this.triggerWebler(
          project,
          track,
          pitch,
          context.currentTime,
          0.18,
          velocity,
          false,
          undefined,
          undefined,
          audibilityGeneration,
        );
      } else if (track.synth.instrument === "siren") {
        await this.triggerSiren(
          project,
          track,
          pitch,
          context.currentTime,
          0.18,
          velocity,
          false,
          undefined,
          undefined,
          audibilityGeneration,
        );
      } else if (isBasicSynth(track)) {
        await this.triggerBasicSynth(
          track,
          pitch,
          context.currentTime,
          0.18,
          velocity,
          false,
          undefined,
          undefined,
          audibilityGeneration,
        );
      }
    }
  }

  async previewNoteOn(
    project: DawProject,
    track: Track,
    pitch: number,
    velocity = 0.72,
  ): Promise<void> {
    if (track.synth.instrument === "webler") {
      const token = Symbol(`webler-preview-${track.id}-${pitch}`);
      this.previewWeblerNotes.set(pitch, { trackId: track.id, token });
      const audibilityGeneration = this.audibilityGeneration;
      const context = await this.ensureAudibleContext(audibilityGeneration);
      if (!context) return;
      this.syncMixer(project);
      const instrument = await this.weblerInstrumentFor(project, track);
      const pending = this.previewWeblerNotes.get(pitch);
      if (!pending || pending.token !== token || !this.isAudibilityCurrent(audibilityGeneration)) {
        return;
      }

      const startAt = context.currentTime;
      this.syncWeblerParameters(track, instrument, startAt);
      instrument.setTransport(project.bpm, true, (startAt * project.bpm) / 60, startAt);
      const scope = this.previewWeblerVoiceScope(track.id);
      this.releaseWeblerVoice(scope, pitch, startAt);
      const noteId = `webler:${track.id}:preview:${pitch}:${startAt}`;
      instrument.noteOn(noteId, pitch, velocity, startAt);
      this.heldWeblerNotes.set(`${scope}:${pitch}`, { instrument, noteId });
      return;
    }

    if (isBasicSynth(track)) {
      this.previewNoteOff(pitch);
      const token = Symbol(`synth-preview-${track.id}-${pitch}`);
      this.previewSynthNotes.set(pitch, { trackId: track.id, token });
      const audibilityGeneration = this.audibilityGeneration;
      const context = await this.ensureAudibleContext(audibilityGeneration);
      if (!context) return;
      const pending = this.previewSynthNotes.get(pitch);
      if (!pending || pending.token !== token) return;
      this.syncMixer(project);
      const startAt = context.currentTime;
      await this.triggerBasicSynth(
        track,
        pitch,
        startAt,
        0,
        velocity,
        true,
        this.previewSynthVoiceScope(track.id),
        undefined,
        audibilityGeneration,
      );
      return;
    }

    if (track.synth.instrument !== "siren") {
      await this.preview(project, track, pitch, velocity);
      return;
    }

    const token = Symbol(`siren-preview-${track.id}-${pitch}`);
    this.previewSirenNotes.set(pitch, { trackId: track.id, token });
    const audibilityGeneration = this.audibilityGeneration;
    const context = await this.ensureAudibleContext(audibilityGeneration);
    if (!context) return;
    this.syncMixer(project);
    const instrument = await this.sirenInstrumentFor(project, track);
    const pending = this.previewSirenNotes.get(pitch);
    if (!pending || pending.token !== token || !this.isAudibilityCurrent(audibilityGeneration)) {
      return;
    }

    const startAt = context.currentTime;
    const scope = this.previewSirenVoiceScope(track.id);
    this.releaseSirenVoice(scope, pitch, startAt);
    instrument.noteOn(pitch, velocity, startAt);
    this.heldSirenNotes.set(`${scope}:${pitch}`, { instrument, pitch });
  }

  previewNoteOff(pitch: number): boolean {
    const previewSynthNote = this.previewSynthNotes.get(pitch);
    if (previewSynthNote) {
      this.previewSynthNotes.delete(pitch);
      this.releaseBasicSynthVoice(
        this.previewSynthVoiceScope(previewSynthNote.trackId),
        pitch,
        this.context?.currentTime ?? 0,
      );
      return true;
    }

    const pendingWebler = this.previewWeblerNotes.get(pitch);
    if (pendingWebler) {
      this.previewWeblerNotes.delete(pitch);
      this.releaseWeblerVoice(
        this.previewWeblerVoiceScope(pendingWebler.trackId),
        pitch,
        this.context?.currentTime ?? 0,
      );
      return true;
    }

    const pending = this.previewSirenNotes.get(pitch);
    if (!pending) return false;
    this.previewSirenNotes.delete(pitch);
    this.releaseSirenVoice(
      this.previewSirenVoiceScope(pending.trackId),
      pitch,
      this.context?.currentTime ?? 0,
    );
    return true;
  }

  releasePreviewNotes(): void {
    for (const pitch of [...this.previewSynthNotes.keys()]) this.previewNoteOff(pitch);
    for (const pitch of [...this.previewWeblerNotes.keys()]) this.previewNoteOff(pitch);
    for (const pitch of [...this.previewSirenNotes.keys()]) this.previewNoteOff(pitch);
  }

  async previewSample(project: DawProject, sampleId: string): Promise<void> {
    const audibilityGeneration = this.audibilityGeneration;
    const context = await this.ensureAudibleContext(audibilityGeneration);
    if (!context) return;
    this.syncMixer(project);
    const buffer = await this.loadBuffer(sampleId);
    if (!buffer || !this.masterInput || !this.isAudibilityCurrent(audibilityGeneration)) return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    gain.gain.value = 0.72;
    source.buffer = buffer;
    source.connect(gain).connect(this.masterInput);
    this.sources.add(source);
    source.onended = () => this.sources.delete(source);
    source.start();
  }

  async previewPad(
    project: DawProject,
    track: Track,
    padIndex: number,
    velocity = 1,
  ): Promise<void> {
    const audibilityGeneration = this.audibilityGeneration;
    const context = await this.ensureAudibleContext(audibilityGeneration);
    if (!context) return;
    this.syncMixer(project);
    await this.triggerPad(
      track,
      track.pads[padIndex],
      padIndex,
      context.currentTime,
      undefined,
      audibilityGeneration,
      velocity,
    );
  }

  private scheduleProjectStep(
    project: DawProject,
    absoluteStep: number,
    time: number,
    secondsPerStep: number,
    playbackGeneration?: number,
  ): void {
    this.scheduleProjectRange(
      project,
      {
        startAt: time,
        endAt: time + secondsPerStep,
        startStep: absoluteStep,
        endStep: absoluteStep + 1,
        cycleStart: absoluteStep === 0,
      },
      secondsPerStep,
      playbackGeneration,
    );
  }

  private scheduleProjectRange(
    project: DawProject,
    segment: TransportSegment,
    secondsPerStep: number,
    playbackGeneration?: number,
    preparedEvents?: CompiledArrangementEvents,
  ): void {
    if (!this.isPlaybackCurrent(playbackGeneration)) return;
    const nearestStep = Math.round(segment.startStep);
    if (Math.abs(segment.startStep - nearestStep) < TRANSPORT_EPSILON_STEPS) {
      if (project.metronomeEnabled && nearestStep % (STEPS_PER_BAR / 4) === 0) {
        this.scheduleMetronome(segment.startAt, nearestStep % STEPS_PER_BAR === 0);
      }
      this.scheduleAutomation(project, nearestStep, segment.startAt);
    }
    const events = preparedEvents ?? this.arrangementEventsFor(project);
    if (segment.endStep <= 0 || segment.startStep >= events.endStep) return;
    if (segment.cycleStart) {
      for (const eventIndex of this.continuationEventsAt(events, segment.startStep)) {
        this.scheduleProjectEvent(
          project,
          events,
          eventIndex,
          segment.startStep,
          segment.startAt,
          secondsPerStep,
          segment.startStep - events.eventSteps[eventIndex],
          playbackGeneration,
        );
      }
    }
    const range = findEventRange(events.eventSteps, segment.startStep, segment.endStep);
    const segmentSteps = segment.endStep - segment.startStep;
    const segmentSeconds = segment.endAt - segment.startAt;
    for (let eventIndex = range.startIndex; eventIndex < range.endIndex; eventIndex += 1) {
      const eventStep = events.eventSteps[eventIndex];
      const eventAt =
        segment.startAt + ((eventStep - segment.startStep) / segmentSteps) * segmentSeconds;
      this.scheduleProjectEvent(
        project,
        events,
        eventIndex,
        eventStep,
        eventAt,
        secondsPerStep,
        0,
        playbackGeneration,
      );
    }
  }

  private scheduleProjectEvent(
    project: DawProject,
    events: CompiledArrangementEvents,
    eventIndex: number,
    absoluteStep: number,
    time: number,
    secondsPerStep: number,
    elapsedSteps: number,
    playbackGeneration?: number,
  ): void {
    const kind = events.eventKinds[eventIndex];
    if (kind === ARRANGEMENT_EVENT_KIND.audio) {
      const item = project.playlistAudioItems[events.payloadIndices[eventIndex]];
      if (item) {
        const remainingItemSteps = Math.max(0, events.eventEndSteps[eventIndex] - absoluteStep);
        if (remainingItemSteps <= TRANSPORT_EPSILON_STEPS) return;
        void this.triggerPlaylistAudio(
          item.sampleId,
          time,
          Math.min(
            remainingItemSteps,
            this.stepsUntilPlaybackBoundary(
              project,
              absoluteStep,
              playbackGeneration !== undefined,
            ),
          ) * secondsPerStep,
          item.gain,
          item.offsetBars ?? 0,
          elapsedSteps / STEPS_PER_BAR,
          item.sourceLengthBars ?? item.lengthBars,
          item.lengthBars,
          secondsPerStep,
          item.stretch ?? false,
          playbackGeneration,
          item.lane,
        );
      }
      return;
    }

    if (kind === ARRANGEMENT_EVENT_KIND.releaseScope) {
      const scope = events.scopes[events.scopeIndices[eventIndex]];
      if (scope) this.releaseHeldVoiceScope(scope, time + secondsPerStep);
      return;
    }

    const track = project.tracks[events.trackIndices[eventIndex]];
    if (!track) return;
    if (kind === ARRANGEMENT_EVENT_KIND.drum) {
      const lane = events.payloadIndices[eventIndex];
      const pad = track.pads[lane];
      if (pad) void this.triggerPad(track, pad, lane, time, playbackGeneration);
      return;
    }

    const note = events.notes[events.payloadIndices[eventIndex]];
    const scope = events.scopes[events.scopeIndices[eventIndex]];
    if (note && scope) {
      const remainingNoteSteps = Math.max(0, events.eventEndSteps[eventIndex] - absoluteStep);
      if (remainingNoteSteps <= TRANSPORT_EPSILON_STEPS) return;
      this.scheduleNote(
        project,
        track,
        note,
        scope,
        time,
        secondsPerStep,
        Math.min(
          remainingNoteSteps,
          this.stepsUntilPlaybackBoundary(project, absoluteStep, playbackGeneration !== undefined),
        ),
        playbackGeneration,
      );
    }
  }

  private continuationEventsAt(events: CompiledArrangementEvents, step: number): readonly number[] {
    if (
      this.continuationCache?.events === events &&
      Math.abs(this.continuationCache.step - step) < TRANSPORT_EPSILON_STEPS
    ) {
      return this.continuationCache.indices;
    }
    const indices: number[] = [];
    for (let index = 0; index < events.eventSteps.length; index += 1) {
      const kind = events.eventKinds[index];
      if (kind !== ARRANGEMENT_EVENT_KIND.audio && kind !== ARRANGEMENT_EVENT_KIND.note) continue;
      if (
        events.eventSteps[index] < step - TRANSPORT_EPSILON_STEPS &&
        events.eventEndSteps[index] > step + TRANSPORT_EPSILON_STEPS
      ) {
        indices.push(index);
      }
    }
    this.continuationCache = { events, indices, step };
    return indices;
  }

  private scheduleAutomation(project: DawProject, absoluteStep: number, time: number): void {
    const playlistTracks = project.playlistTracks ?? [];
    const soloActive = playlistTracks.some((track) => track.solo);
    for (const item of project.playlistAutomationItems ?? []) {
      const lane = playlistTracks[item.lane];
      if (lane?.muted || (soloActive && !lane?.solo)) continue;
      const value = automationValueAtStep(item, absoluteStep);
      if (value === undefined) continue;
      const target = item.target;
      if (target.kind === "transport") continue;
      if (target.kind === "insert") {
        this.hostedEffects
          .get(target.instanceId)
          ?.scheduleParameter(target.parameterId, value, time);
        continue;
      }
      const track = project.tracks.find((candidate) => candidate.id === target.trackId);
      if (!track || track.muted) continue;
      if (track.synth.instrument === "siren") {
        this.sirenInstruments.get(track.id)?.scheduleParameter(target.parameterId, value, time);
      } else if (track.synth.instrument === "webler") {
        this.weblerInstruments
          .get(track.id)
          ?.setParameter(target.parameterId as WeblerParameterId, value, time);
      } else if (isBasicSynth(track)) {
        this.basicSynthInstruments
          .get(track.id)
          ?.scheduleParameter(target.parameterId, value, time);
      }
    }
  }

  /** Mirrors the value currently heard by automation into any open plugin editor. */
  syncAutomationDisplays(project: DawProject, absoluteStep: number): void {
    const playlistTracks = project.playlistTracks ?? [];
    const soloActive = playlistTracks.some((track) => track.solo);
    for (const item of project.playlistAutomationItems ?? []) {
      const lane = playlistTracks[item.lane];
      if (lane?.muted || (soloActive && !lane?.solo)) continue;
      const value = automationValueAtStep(item, absoluteStep);
      if (value === undefined) continue;
      const target = item.target;
      if (target.kind === "transport") continue;
      if (target.kind === "insert") {
        this.hostedEffects.get(target.instanceId)?.syncParameterDisplay(target.parameterId, value);
        continue;
      }
      const track = project.tracks.find((candidate) => candidate.id === target.trackId);
      if (!track || track.muted) continue;
      if (track.synth.instrument === "siren") {
        this.sirenInstruments.get(track.id)?.syncParameterDisplay(target.parameterId, value);
      } else if (isBasicSynth(track)) {
        this.basicSynthInstruments.get(track.id)?.syncParameterDisplay(target.parameterId, value);
      }
    }
  }

  restoreAutomationDisplays(project: DawProject): void {
    for (const item of project.playlistAutomationItems ?? []) {
      const target = item.target;
      if (target.kind === "transport") continue;
      if (target.kind === "insert") {
        const channel = [...project.mixerChannels, project.masterChannel].find(
          (candidate) => candidate.id === target.channelId,
        );
        const insert = channel?.inserts.find((candidate) => candidate.id === target.instanceId);
        const value = insert?.parameters[target.parameterId];
        if (typeof value === "number")
          this.hostedEffects
            .get(target.instanceId)
            ?.syncParameterDisplay(target.parameterId, value);
        continue;
      }
      const track = project.tracks.find((candidate) => candidate.id === target.trackId);
      if (!track) continue;
      if (track.synth.instrument === "siren") {
        const value = track.synth.siren?.parameters[target.parameterId];
        if (typeof value === "number")
          this.sirenInstruments.get(track.id)?.syncParameterDisplay(target.parameterId, value);
      } else if (isBasicSynth(track)) {
        const value = basicSynthParameters(track)[target.parameterId];
        if (typeof value === "number")
          this.basicSynthInstruments.get(track.id)?.syncParameterDisplay(target.parameterId, value);
      }
    }
  }

  private scheduleMetronome(time: number, accent: boolean): void {
    if (!this.context || !this.masterInput) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.frequency.setValueAtTime(accent ? 1760 : 1320, time);
    gain.gain.setValueAtTime(accent ? 0.18 : 0.11, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
    oscillator.connect(gain).connect(this.masterInput);
    this.sources.add(oscillator);
    oscillator.onended = () => this.sources.delete(oscillator);
    oscillator.start(time);
    oscillator.stop(time + 0.05);
  }

  private stepsUntilPlaybackBoundary(
    project: DawProject,
    absoluteStep: number,
    useLoopBoundary = true,
  ): number {
    const boundaryStep =
      useLoopBoundary && project.loopEnabled
        ? project.loopEnd * STEPS_PER_BAR
        : projectEndStep(project);
    return Math.max(TRANSPORT_EPSILON_STEPS, boundaryStep - absoluteStep);
  }

  private arrangementEventsFor(project: DawProject): CompiledArrangementEvents {
    if (!this.arrangementEvents || !arrangementEventsAreCurrent(this.arrangementEvents, project)) {
      this.arrangementEvents = compileArrangementEvents(project);
    }
    return this.arrangementEvents;
  }

  syncProject(project: DawProject): void {
    this.syncMixer(project);
  }

  private async arrangementEventsForPlayback(
    project: DawProject,
    playbackGeneration: number,
  ): Promise<CompiledArrangementEvents | null> {
    if (this.arrangementEvents && arrangementEventsAreCurrent(this.arrangementEvents, project)) {
      return this.arrangementEvents;
    }
    const startedAt = performance.now();
    try {
      const pendingEvents = this.arrangementCompiler.compile(project);
      const metrics = (
        window as typeof window & {
          __gridlinePerformanceMetrics?: {
            arrangementWorkerCompileMs?: number;
            arrangementWorkerDispatchMs?: number;
          };
        }
      ).__gridlinePerformanceMetrics;
      if (metrics) metrics.arrangementWorkerDispatchMs = performance.now() - startedAt;
      const events = await pendingEvents;
      if (!this.isPlaybackCurrent(playbackGeneration)) return null;
      this.arrangementEvents = bindArrangementEventSource(events, project);
      if (metrics) metrics.arrangementWorkerCompileMs = performance.now() - startedAt;
      return this.arrangementEvents;
    } catch (error) {
      if (!this.isPlaybackCurrent(playbackGeneration)) return null;
      console.warn("Arrangement worker unavailable; compiling on the host thread", error);
      this.arrangementEvents = compileArrangementEvents(project);
      return this.arrangementEvents;
    }
  }

  private scheduleNote(
    project: DawProject,
    track: Track,
    note: DawProject["tracks"][number]["clips"][number]["notes"][number],
    voiceScope: string,
    time: number,
    secondsPerStep: number,
    maximumDurationSteps: number,
    playbackGeneration?: number,
  ): void {
    const duration = Math.max(
      secondsPerStep * Math.min(note.lengthSteps, maximumDurationSteps),
      0.001,
    );
    const previousPitch = this.lastScheduledPitches.get(voiceScope);
    this.lastScheduledPitches.set(voiceScope, note.pitch);
    const portamentoFromPitch = note.transition === "portamento" ? previousPitch : undefined;
    if (track.synth.instrument === "sampler" && track.sampleId) {
      void this.triggerSampler(
        project,
        track,
        note.pitch,
        time,
        duration,
        note.velocity,
        playbackGeneration,
      );
    } else if (track.synth.instrument === "webler") {
      void this.triggerWebler(
        project,
        track,
        note.pitch,
        time,
        duration,
        note.velocity,
        isInfiniteNote(note),
        voiceScope,
        playbackGeneration,
        undefined,
        portamentoFromPitch,
      );
    } else if (track.synth.instrument === "siren") {
      void this.triggerSiren(
        project,
        track,
        note.pitch,
        time,
        duration,
        note.velocity,
        isInfiniteNote(note),
        voiceScope,
        playbackGeneration,
        undefined,
        portamentoFromPitch,
      );
    } else if (isBasicSynth(track)) {
      void this.triggerBasicSynth(
        track,
        note.pitch,
        time,
        duration,
        note.velocity,
        isInfiniteNote(note),
        voiceScope,
        playbackGeneration,
        undefined,
        portamentoFromPitch,
      );
    }
  }

  private previewSynthVoiceScope(trackId: string): string {
    return `preview:${trackId}`;
  }

  private previewSirenVoiceScope(trackId: string): string {
    return `preview:${trackId}`;
  }

  private previewWeblerVoiceScope(trackId: string): string {
    return `preview:${trackId}`;
  }

  private async prepareInstruments(
    project: DawProject,
    arrangement: CompiledArrangementEvents,
    targets: readonly PreparationTarget[],
    playlistAudio: PreparationTarget | null,
  ): Promise<void> {
    const tracks = new Map(project.tracks.map((track) => [track.id, track]));
    const tasks: AudioPreparationTask[] = [];
    for (const target of targets) {
      const track = tracks.get(target.id);
      if (!track) continue;
      if (track.kind === "drum" || track.synth.instrument === "sampler") {
        tasks.push({
          key: `instrument:${track.id}`,
          priority: target.priority,
          run: async () => {
            await this.renderSamplePlayerFor(track);
          },
        });
      } else if (track.synth.instrument === "webler") {
        tasks.push({
          key: `instrument:${track.id}`,
          priority: target.priority,
          run: async () => {
            await this.weblerInstrumentFor(project, track, false);
          },
        });
      } else if (track.synth.instrument === "siren") {
        tasks.push({
          key: `instrument:${track.id}`,
          priority: target.priority,
          run: async () => {
            await this.sirenInstrumentFor(project, track, false);
          },
        });
      } else if (isBasicSynth(track)) {
        tasks.push({
          key: `instrument:${track.id}`,
          priority: target.priority,
          run: async () => {
            await this.basicSynthInstrumentFor(track);
          },
        });
      }
    }
    if (playlistAudio) {
      tasks.push({
        key: playlistAudio.id,
        priority: playlistAudio.priority,
        run: async () => {
          await this.prepareRenderPlaylistPlayer(project, arrangement);
        },
      });
    }
    await this.preparationQueue.run(tasks);
  }

  private async prepareRenderSamplePlayers(
    project: DawProject,
    arrangement: CompiledArrangementEvents,
    targets: readonly PreparationTarget[],
    playlistAudio: PreparationTarget | null,
  ): Promise<void> {
    const tracks = new Map(project.tracks.map((track) => [track.id, track]));
    const tasks: AudioPreparationTask[] = [];
    for (const target of targets) {
      const track = tracks.get(target.id);
      if (!track || (track.kind !== "drum" && track.synth.instrument !== "sampler")) continue;
      tasks.push({
        key: `instrument:${track.id}`,
        priority: target.priority,
        run: async () => {
          await this.renderSamplePlayerFor(track);
        },
      });
    }
    if (playlistAudio) {
      tasks.push({
        key: playlistAudio.id,
        priority: playlistAudio.priority,
        run: async () => {
          await this.prepareRenderPlaylistPlayer(project, arrangement);
        },
      });
    } else {
      this.destroyRenderPlaylistPlayer();
    }
    await this.preparationQueue.run(tasks);
  }

  private ensureRenderSequencer(): Promise<WamRenderSequencer> {
    if (this.wamRenderSequencer) return Promise.resolve(this.wamRenderSequencer);
    if (this.wamRenderSequencerPromise) return this.wamRenderSequencerPromise;
    if (!this.context) return Promise.reject(new Error("Audio context is unavailable"));
    this.wamRenderSequencerPromise = WamRenderSequencer.create(this.context)
      .then((sequencer) => {
        this.wamRenderSequencer = sequencer;
        return sequencer;
      })
      .finally(() => {
        this.wamRenderSequencerPromise = null;
      });
    return this.wamRenderSequencerPromise;
  }

  private async configureRenderSequencer(
    project: DawProject,
    arrangement: CompiledArrangementEvents,
    fromStep: number,
    startsAt: number,
    playbackGeneration: number,
    waitForAcknowledgement = true,
  ): Promise<boolean> {
    if (!this.context || !this.isPlaybackCurrent(playbackGeneration)) return false;
    const preparationPlan = createPlaybackPreparationPlan(project, arrangement, fromStep);
    await this.prepareRenderSamplePlayers(
      project,
      arrangement,
      preparationPlan.instrumentTracks,
      preparationPlan.playlistAudio,
    );
    if (!this.isPlaybackCurrent(playbackGeneration)) return false;
    const tracksById = new Map(project.tracks.map((track) => [track.id, track]));
    const targets: WamSequencerTarget[] = preparationPlan.instrumentTracks.flatMap(({ id }) => {
      const track = tracksById.get(id);
      if (!track) return [];
      const samplePlayer = this.renderSamplePlayers.get(track.id);
      if (samplePlayer && this.renderSampleConfigurationSignatures.has(track.id)) {
        return [
          {
            instanceId: samplePlayer.instanceId,
            kind: samplePlayer.kind,
            trackId: track.id,
          },
        ];
      }
      if (isBasicSynth(track)) {
        const instrument = this.basicSynthInstruments.get(track.id);
        return instrument ? [{ instanceId: instrument.instanceId, trackId: track.id }] : [];
      }
      if (track.synth.instrument === "siren") {
        const instrument = this.sirenInstruments.get(track.id);
        return instrument ? [{ instanceId: instrument.instanceId, trackId: track.id }] : [];
      }
      if (track.synth.instrument === "webler") {
        const instrument = this.weblerInstruments.get(track.id);
        if (!instrument) return [];
        instrument.setTransport(project.bpm, true, (startsAt * project.bpm) / 60, startsAt);
        return [{ instanceId: instrument.instanceId, trackId: track.id }];
      }
      return [];
    });
    if (
      preparationPlan.playlistAudio &&
      this.renderPlaylistPlayer &&
      this.renderPlaylistResourceSignature &&
      this.renderPlaylistItemSignature
    ) {
      targets.push({ instanceId: this.renderPlaylistPlayer.instanceId, kind: "playlist" });
    }
    const expectedTargetCount =
      preparationPlan.instrumentTracks.length + (preparationPlan.playlistAudio ? 1 : 0);
    if (targets.length !== expectedTargetCount) {
      console.error(
        `Unable to prepare every render-thread playback target (${targets.length}/${expectedTargetCount})`,
      );
      return false;
    }
    if (targets.length === 0) return true;
    const inputStartedAt = performance.now();
    const input = createWamSequencerCompilerInput(
      project,
      arrangement,
      targets,
      fromStep,
      this.context.sampleRate,
    );
    if (!input) return false;
    const metrics = (
      window as typeof window & {
        __gridlinePerformanceMetrics?: {
          renderSequencerCompileDispatchMs?: number;
          renderSequencerWorkerCompileMs?: number;
        };
      }
    ).__gridlinePerformanceMetrics;
    if (metrics) metrics.renderSequencerCompileDispatchMs = performance.now() - inputStartedAt;
    const workerStartedAt = performance.now();
    let plan: WamSequencerPlan | null;
    try {
      plan = await this.wamSequencerCompiler.compile(input);
      if (metrics) metrics.renderSequencerWorkerCompileMs = performance.now() - workerStartedAt;
    } catch (error) {
      if (!this.isPlaybackCurrent(playbackGeneration)) return false;
      console.warn("WAM sequencing worker unavailable; compiling on the host thread", error);
      plan = createWamSequencerPlan(
        project,
        arrangement,
        targets,
        fromStep,
        this.context.sampleRate,
      );
    }
    if (!this.isPlaybackCurrent(playbackGeneration) || !plan) return false;
    try {
      const sequencer = await this.ensureRenderSequencer();
      if (!this.isPlaybackCurrent(playbackGeneration)) {
        await sequencer.stop();
        return false;
      }
      const configured = sequencer.configure(plan, startsAt, this.context.sampleRate);
      if (!waitForAcknowledgement) {
        void configured.then((availableTargetCount) => {
          if (availableTargetCount !== targets.length) {
            console.error(
              `Offline render target registration incomplete (${availableTargetCount}/${targets.length})`,
            );
          }
        });
        return true;
      }
      const availableTargetCount = await configured;
      if (!this.isPlaybackCurrent(playbackGeneration)) {
        await sequencer.stop();
        return false;
      }
      if (availableTargetCount !== targets.length) {
        await sequencer.stop();
        console.error(
          `Render-thread playback target registration incomplete (${availableTargetCount}/${targets.length})`,
        );
        return false;
      }
      return true;
    } catch (error) {
      console.error("Unable to initialize render-thread MIDI sequencing", error);
      return false;
    }
  }

  private *hostedEffectInserts(project: DawProject): Generator<PluginInstance> {
    for (const channel of project.mixerChannels) {
      for (const insert of channel.inserts) {
        if (isHostedPluginEffect(insert)) yield insert;
      }
    }
    for (const insert of project.masterChannel.inserts) {
      if (isHostedPluginEffect(insert)) yield insert;
    }
  }

  private async createHostedEffect(insert: PluginInstance): Promise<HostedPluginEffect> {
    if (!this.context) throw new Error("Audio context is unavailable");
    const context = this.context;
    if (insert.pluginType === "fracture") {
      const effect = await FractureHostEffect.create(context, insert.parameters);
      return {
        input: effect.input,
        output: effect.output,
        setParameters: (values) => void effect.setParameters(values),
        scheduleParameter: (id, value, time) => effect.scheduleParameter(id as never, value, time),
        syncParameterDisplay: (id, value) => effect.syncParameterDisplay(id as never, value),
        reset: () => effect.reset(),
        createGui: (onParameterChange) => effect.createGui(onParameterChange),
        disconnect: () => effect.output.disconnect(),
        destroy: () => effect.destroy(),
      };
    }
    if (insert.pluginType === "compressor") {
      const effect = await BusCompressorHostEffect.create(context, insert.parameters);
      return {
        input: effect.input,
        output: effect.output,
        sidechainInput: effect.sidechainInput,
        setParameters: (values) => void effect.setParameters(values),
        scheduleParameter: (id, value, time) => effect.scheduleParameter(id as never, value, time),
        syncParameterDisplay: (id, value) => effect.syncParameterDisplay(id as never, value),
        reset: () => effect.reset(),
        createGui: (onParameterChange) => effect.createGui(onParameterChange),
        disconnect: () => effect.output.disconnect(),
        destroy: () => effect.destroy(),
      };
    }
    if (insert.pluginType === "tape-machine") {
      const effect = await TapeMachineHostEffect.create(context, insert.parameters);
      return {
        input: effect.input,
        output: effect.output,
        setParameters: (values) => void effect.setParameters(values),
        scheduleParameter: (id, value, time) => effect.scheduleParameter(id as never, value, time),
        syncParameterDisplay: (id, value) => effect.syncParameterDisplay(id as never, value),
        reset: () => effect.reset(),
        createGui: (onParameterChange) => effect.createGui(onParameterChange),
        disconnect: () => effect.output.disconnect(),
        destroy: () => effect.destroy(),
      };
    }
    if (insert.pluginType === "filter") {
      const effect = await LpHostEffect.create(context, insert.parameters);
      return {
        input: effect.input,
        output: effect.output,
        setParameters: (values) => void effect.setParameters(values),
        scheduleParameter: (id, value, time) => effect.scheduleParameter(id as never, value, time),
        syncParameterDisplay: (id, value) => effect.syncParameterDisplay(id as never, value),
        reset: () => effect.reset(),
        createGui: (onParameterChange) => effect.createGui(onParameterChange),
        disconnect: () => effect.output.disconnect(),
        destroy: () => effect.destroy(),
      };
    }
    if (insert.pluginType === "delay") {
      const effect = await DelayHostEffect.create(context, insert.parameters);
      return {
        input: effect.input,
        output: effect.output,
        setParameters: (values, bpm) => {
          effect.setTempo(bpm);
          void effect.setParameters(values);
        },
        scheduleParameter: (id, value, time) => effect.scheduleParameter(id as never, value, time),
        syncParameterDisplay: (id, value) => effect.syncParameterDisplay(id as never, value),
        reset: () => effect.reset(),
        createGui: (onParameterChange) => effect.createGui(onParameterChange),
        disconnect: () => effect.output.disconnect(),
        destroy: () => effect.destroy(),
      };
    }
    if (insert.pluginType === "reverb") {
      const effect = await ReverbHostEffect.create(context, insert.parameters);
      return {
        input: effect.input,
        output: effect.output,
        setParameters: (values, bpm) => effect.setParameters(values, bpm),
        scheduleParameter: (id, value, time) => effect.scheduleParameter(id as never, value, time),
        syncParameterDisplay: (id, value) => effect.syncParameterDisplay(id as never, value),
        reset: () => effect.reset(),
        createGui: (onParameterChange) =>
          effect.createGui((id, value) => onParameterChange(id, value)),
        disconnect: () => effect.disconnect(),
        destroy: () => effect.destroy(),
      };
    }
    throw new Error(`${insert.pluginType} is not a hosted WAM2 effect`);
  }

  private async hostedEffectFor(insert: PluginInstance, bpm: number): Promise<HostedPluginEffect> {
    const existing = this.hostedEffects.get(insert.id);
    if (existing) {
      this.syncHostedEffectParameters(insert, bpm, existing);
      return existing;
    }
    const pending = this.hostedEffectPromises.get(insert.id);
    if (pending) return pending;
    const creation = this.createHostedEffect(insert)
      .then((effect) => {
        this.hostedEffectFailures.delete(insert.id);
        this.syncHostedEffectParameters(insert, bpm, effect);
        this.hostedEffects.set(insert.id, effect);
        return effect;
      })
      .catch((error: unknown) => {
        this.hostedEffectFailures.add(insert.id);
        throw error;
      })
      .finally(() => this.hostedEffectPromises.delete(insert.id));
    this.hostedEffectPromises.set(insert.id, creation);
    return creation;
  }

  private syncHostedEffectParameters(
    insert: PluginInstance,
    bpm: number,
    effect: HostedPluginEffect,
  ): void {
    const source = this.hostedEffectParameterSources.get(insert.id);
    if (source?.bpm === bpm && source.parameters === insert.parameters) return;
    effect.setParameters(insert.parameters, bpm);
    this.hostedEffectParameterSources.set(insert.id, { bpm, parameters: insert.parameters });
  }

  private async prepareHostedEffects(
    project: DawProject,
    targets: readonly PreparationTarget[],
  ): Promise<void> {
    const inserts = [...this.hostedEffectInserts(project)];
    const activeIds = new Set(inserts.map((insert) => insert.id));
    for (const [id, effect] of this.hostedEffects) {
      if (activeIds.has(id)) continue;
      effect.destroy();
      this.hostedEffects.delete(id);
      this.hostedEffectParameterSources.delete(id);
    }
    for (const id of this.hostedEffectFailures) {
      if (!activeIds.has(id)) this.hostedEffectFailures.delete(id);
    }
    const priorities = new Map(targets.map((target) => [target.id, target.priority]));
    const tasks: AudioPreparationTask[] = [];
    for (const channel of [...project.mixerChannels, project.masterChannel]) {
      const priority = priorities.get(channel.id);
      if (priority === undefined) continue;
      for (const insert of channel.inserts) {
        if (!insert.enabled || !isHostedPluginEffect(insert)) continue;
        tasks.push({
          key: `effect:${insert.id}`,
          priority,
          run: async () => {
            await this.hostedEffectFor(insert, project.bpm);
          },
        });
      }
    }
    await this.preparationQueue.run(tasks);
  }

  private syncHostedEffects(project: DawProject, prepareMissing = true): void {
    const tasks: AudioPreparationTask[] = [];
    const activeIds = new Set<string>();
    for (const insert of this.hostedEffectInserts(project)) {
      activeIds.add(insert.id);
      const effect = this.hostedEffects.get(insert.id);
      if (effect) {
        this.syncHostedEffectParameters(insert, project.bpm, effect);
        continue;
      }
      if (
        !prepareMissing ||
        !insert.enabled ||
        this.hostedEffectFailures.has(insert.id) ||
        this.queuedHostedEffectIds.has(insert.id)
      )
        continue;
      this.queuedHostedEffectIds.add(insert.id);
      const releaseQueueKey = () => this.queuedHostedEffectIds.delete(insert.id);
      tasks.push({
        key: `effect:${insert.id}`,
        priority: Number.MAX_SAFE_INTEGER,
        cancel: releaseQueueKey,
        run: async () => {
          try {
            await this.hostedEffectFor(insert, project.bpm);
          } catch (error) {
            console.error(`Unable to initialize ${insert.name}`, error);
          } finally {
            releaseQueueKey();
          }
        },
      });
    }
    if (tasks.length > 0) {
      void this.preparationQueue.run(tasks).then((completed) => {
        if (!completed) return;
        this.mixerSignature = "";
        this.syncMixer(project, false);
      });
    } else {
      for (const [id, effect] of this.hostedEffects) {
        if (activeIds.has(id)) continue;
        effect.destroy();
        this.hostedEffects.delete(id);
        this.hostedEffectParameterSources.delete(id);
        this.hostedEffectFailures.delete(id);
      }
      for (const id of this.hostedEffectFailures) {
        if (!activeIds.has(id)) this.hostedEffectFailures.delete(id);
      }
    }
  }

  private destroyHostedEffects(): void {
    for (const effect of this.hostedEffects.values()) effect.destroy();
    this.hostedEffects.clear();
    this.hostedEffectPromises.clear();
    this.hostedEffectParameterSources.clear();
    this.hostedEffectFailures.clear();
    this.queuedHostedEffectIds.clear();
  }

  private async sirenInstrumentFor(
    project: DawProject,
    track: Track,
    prepareMissingHostedEffects = true,
  ): Promise<SirenHostInstrument> {
    const existing = this.sirenInstruments.get(track.id);
    if (existing) {
      await this.syncSirenState(track, existing);
      return existing;
    }
    const pending = this.sirenInstrumentPromises.get(track.id);
    if (pending) return pending;
    if (!this.context) throw new Error("Audio context is unavailable");
    const context = this.context;
    const creation = Promise.resolve()
      .then(async () => {
        const [hostGroupId] = await wamHostGroupFor(context);
        return SirenHostInstrument.create(context, track.synth.siren, hostGroupId);
      })
      .then((instrument) => {
        this.syncMixer(project, prepareMissingHostedEffects);
        const output = this.trackOutput(track);
        if (!output) {
          instrument.destroy();
          throw new Error("Siren output is unavailable");
        }
        instrument.connect(output);
        this.sirenInstruments.set(track.id, instrument);
        this.sirenStateSignatures.set(track.id, JSON.stringify(track.synth.siren));
        return instrument;
      })
      .finally(() => this.sirenInstrumentPromises.delete(track.id));
    this.sirenInstrumentPromises.set(track.id, creation);
    return creation;
  }

  async createSirenGui(
    project: DawProject,
    track: Track,
    onStateChange?: (state: Awaited<ReturnType<SirenHostInstrument["getState"]>>) => void,
  ): Promise<HTMLElement> {
    await this.ensureContext();
    this.syncMixer(project);
    const instrument = await this.sirenInstrumentFor(project, track);
    return instrument.createGui(onStateChange);
  }

  async setSirenState(
    project: DawProject,
    track: Track,
    state: SirenInstrumentState,
  ): Promise<void> {
    if (track.synth.instrument !== "siren") throw new Error("Track is not a Siren instrument");
    await this.ensureContext();
    this.syncMixer(project);
    const instrument = await this.sirenInstrumentFor(project, track);
    this.sirenStateSignatures.set(track.id, JSON.stringify(state));
    await instrument.setState(state);
  }

  async setBasicSynthParameters(
    project: DawProject,
    track: Track,
    values: Record<string, number>,
  ): Promise<void> {
    if (!isBasicSynth(track)) throw new Error(`${track.synth.instrument} is not a basic WAM synth`);
    await this.ensureContext();
    this.syncMixer(project);
    const instrument = await this.basicSynthInstrumentFor(track);
    await instrument.setParameters(values);
  }

  async createBasicSynthGui(
    project: DawProject,
    track: Track,
    onParameterChange: (id: string, value: number) => void,
  ): Promise<HTMLElement> {
    if (!isBasicSynth(track)) throw new Error(`${track.synth.instrument} is not a basic WAM synth`);
    await this.ensureContext();
    this.syncMixer(project);
    const instrument = await this.basicSynthInstrumentFor(track);
    return instrument.createGui(onParameterChange);
  }

  async setBasicSynthParameter(
    project: DawProject,
    track: Track,
    id: string,
    value: number,
  ): Promise<void> {
    if (!isBasicSynth(track)) throw new Error(`${track.synth.instrument} is not a basic WAM synth`);
    await this.ensureContext();
    this.syncMixer(project);
    const instrument = await this.basicSynthInstrumentFor(track);
    await instrument.setParameters({ [id]: value });
  }

  private async createBasicSynthInstrument(track: Track): Promise<HostedBasicSynth> {
    if (!this.context || !isBasicSynth(track))
      throw new Error("Basic synth context is unavailable");
    const context = this.context;
    const parameters = basicSynthParameters(track);
    const [hostGroupId] = await wamHostGroupFor(context);
    if (track.synth.instrument === "monolite") {
      const instrument = await MonoLiteHostInstrument.create(
        context,
        parameters as Partial<MonoLiteParameterValues>,
        hostGroupId,
      );
      return {
        instanceId: instrument.module.audioNode.instanceId,
        kind: "monolite",
        output: instrument.output,
        connect: (destination) => instrument.connect(destination),
        setParameters: (values) =>
          instrument.setParameters(values as Partial<MonoLiteParameterValues>),
        scheduleParameter: (id, value, time) =>
          instrument.scheduleParameter(id as never, value, time),
        syncParameterDisplay: (id, value) => instrument.syncParameterDisplay(id as never, value),
        setPortamento: (fromPitch, seconds) => instrument.setPortamento(fromPitch, seconds),
        noteOn: (note, velocity, time) => instrument.noteOn(note, velocity, time),
        noteOff: (note, time) => instrument.noteOff(note, time),
        allNotesOff: (time) => instrument.allNotesOff(time),
        clearScheduledEvents: (time) => instrument.clearScheduledEvents(time),
        createGui: (onChange) => instrument.createGui((id, value) => onChange(id, value)),
        destroy: () => instrument.destroy(),
      };
    }
    const instrument = await SimpleSynthHostInstrument.create(
      context,
      parameters as Partial<SimpleSynthParameterValues>,
      hostGroupId,
    );
    return {
      instanceId: instrument.module.audioNode.instanceId,
      kind: "gridline-simple-synth",
      output: instrument.output,
      connect: (destination) => instrument.connect(destination),
      setParameters: (values) =>
        instrument.setParameters(values as Partial<SimpleSynthParameterValues>),
      scheduleParameter: (id, value, time) =>
        instrument.scheduleParameter(id as never, value, time),
      syncParameterDisplay: (id, value) => instrument.syncParameterDisplay(id as never, value),
      setPortamento: (fromPitch, seconds) => instrument.setPortamento(fromPitch, seconds),
      noteOn: (note, velocity, time) => instrument.noteOn(note, velocity, time),
      noteOff: (note, time) => instrument.noteOff(note, time),
      allNotesOff: (time) => instrument.allNotesOff(time),
      clearScheduledEvents: (time) => instrument.clearScheduledEvents(time),
      createGui: (onChange) => instrument.createGui((id, value) => onChange(id, value)),
      destroy: () => instrument.destroy(),
    };
  }

  private async basicSynthInstrumentFor(
    track: Track & { synth: Track["synth"] & { instrument: BasicSynthKind } },
  ): Promise<HostedBasicSynth> {
    const existing = this.basicSynthInstruments.get(track.id);
    if (existing?.kind === track.synth.instrument) {
      await this.syncBasicSynthParameters(track, existing);
      return existing;
    }
    if (existing) {
      existing.destroy();
      this.basicSynthInstruments.delete(track.id);
      this.basicSynthParameterSources.delete(track.id);
    }
    const pending = this.basicSynthInstrumentPromises.get(track.id);
    if (pending) {
      const instrument = await pending;
      await this.syncBasicSynthParameters(track, instrument);
      return instrument;
    }
    const creation = this.createBasicSynthInstrument(track)
      .then((instrument) => {
        const output = this.trackOutput(track);
        if (!output) {
          instrument.destroy();
          throw new Error("Basic synth output is unavailable");
        }
        instrument.connect(output);
        this.basicSynthInstruments.set(track.id, instrument);
        this.basicSynthParameterSources.set(track.id, track.synth);
        return instrument;
      })
      .finally(() => this.basicSynthInstrumentPromises.delete(track.id));
    this.basicSynthInstrumentPromises.set(track.id, creation);
    return creation;
  }

  private async syncBasicSynthParameters(
    track: Track & { synth: Track["synth"] & { instrument: BasicSynthKind } },
    instrument: HostedBasicSynth,
  ): Promise<void> {
    if (this.basicSynthParameterSources.get(track.id) === track.synth) return;
    await instrument.setParameters(basicSynthParameters(track));
    this.basicSynthParameterSources.set(track.id, track.synth);
  }

  async setWeblerParameter(
    project: DawProject,
    track: Track,
    id: WeblerParameterId,
    value: number,
  ): Promise<void> {
    const context = await this.ensureContext();
    this.syncMixer(project);
    const instrument = await this.weblerInstrumentFor(project, track);
    instrument.setParameter(id, value, context.currentTime);
  }

  async setWeblerParameters(
    project: DawProject,
    track: Track,
    values: Record<string, number>,
  ): Promise<void> {
    const context = await this.ensureContext();
    this.syncMixer(project);
    const instrument = await this.weblerInstrumentFor(project, track);
    for (const [id, value] of Object.entries(values)) {
      instrument.setParameter(id as WeblerParameterId, value, context.currentTime);
    }
  }

  async createPluginGui(
    project: DawProject,
    insert: PluginInstance,
    onParameterChange: (id: string, value: number) => void,
  ): Promise<HTMLElement> {
    await this.ensureContext();
    this.syncMixer(project);
    if (isHostedPluginEffect(insert)) {
      this.hostedEffectFailures.delete(insert.id);
      const effect = await this.hostedEffectFor(insert, project.bpm);
      return effect.createGui(onParameterChange);
    }
    throw new Error(`${insert.pluginType} does not provide a plugin-owned GUI`);
  }

  async setPluginParameter(
    project: DawProject,
    insert: PluginInstance,
    id: string,
    value: number,
  ): Promise<void> {
    if (!isHostedPluginEffect(insert)) {
      throw new Error(`${insert.pluginType} is not a hosted WAM2 effect`);
    }
    await this.ensureContext();
    this.syncMixer(project);
    const effect = await this.hostedEffectFor(insert, project.bpm);
    effect.setParameters({ [id]: value }, project.bpm);
  }

  async setPluginParameters(
    project: DawProject,
    insert: PluginInstance,
    values: Record<string, number>,
  ): Promise<void> {
    if (!isHostedPluginEffect(insert)) {
      throw new Error(`${insert.pluginType} is not a hosted WAM2 effect`);
    }
    await this.ensureContext();
    this.syncMixer(project);
    const effect = await this.hostedEffectFor(insert, project.bpm);
    effect.setParameters(values, project.bpm);
  }

  private async weblerInstrumentFor(
    project: DawProject,
    track: Track,
    prepareMissingHostedEffects = true,
  ): Promise<WeblerInstrument> {
    const existing = this.weblerInstruments.get(track.id);
    if (existing) return existing;
    const pending = this.weblerInstrumentPromises.get(track.id);
    if (pending) return pending;
    if (!this.context) throw new Error("Audio context is unavailable");
    const creation = createWeblerInstrument(this.context)
      .then(async (instrument) => {
        await instrument.ready;
        this.syncWeblerParameters(track, instrument, this.context?.currentTime ?? 0);
        this.syncMixer(project, prepareMissingHostedEffects);
        const output = this.trackOutput(track);
        if (!output) {
          instrument.destroy();
          throw new Error("Webler output is unavailable");
        }
        instrument.output.connect(output);
        this.weblerInstruments.set(track.id, instrument);
        return instrument;
      })
      .finally(() => this.weblerInstrumentPromises.delete(track.id));
    this.weblerInstrumentPromises.set(track.id, creation);
    return creation;
  }

  private syncWeblerParameters(track: Track, instrument: WeblerInstrument, when: number): void {
    const parameters = track.synth.webler?.parameters;
    if (
      this.weblerParameterSources.has(track.id) &&
      this.weblerParameterSources.get(track.id) === parameters
    ) {
      return;
    }
    for (const [id, value] of Object.entries(parameters ?? {})) {
      instrument.setParameter(id as WeblerParameterId, value, when);
    }
    this.weblerParameterSources.set(track.id, parameters);
  }

  private releaseHeldVoiceScope(scopeId: string, releaseAt: number): void {
    const prefix = `${scopeId}:`;
    for (const [key, note] of this.heldBasicSynthNotes) {
      if (!key.startsWith(prefix)) continue;
      note.instrument.noteOff(note.pitch, releaseAt);
      this.heldBasicSynthNotes.delete(key);
    }
    for (const [key, note] of this.heldWeblerNotes) {
      if (!key.startsWith(prefix)) continue;
      note.instrument.noteOff(note.noteId, releaseAt);
      this.heldWeblerNotes.delete(key);
    }
    for (const [key, note] of this.heldSirenNotes) {
      if (!key.startsWith(prefix)) continue;
      note.instrument.noteOff(note.pitch, releaseAt);
      this.heldSirenNotes.delete(key);
    }
  }

  private releaseAllHeldVoices(releaseAt: number): void {
    this.releaseAllWeblerNotes(releaseAt);
    this.releaseAllSirenNotes(releaseAt);
    this.releaseAllBasicSynthNotes(releaseAt);
  }

  private async clearScheduledInstrumentEvents(releaseAt: number): Promise<void> {
    this.previewSynthNotes.clear();
    this.previewWeblerNotes.clear();
    this.previewSirenNotes.clear();
    this.heldBasicSynthNotes.clear();
    this.heldWeblerNotes.clear();
    this.heldSirenNotes.clear();
    const pending: Promise<unknown>[] = [];
    for (const instrument of this.basicSynthInstruments.values()) {
      pending.push(instrument.clearScheduledEvents(releaseAt));
    }
    for (const instrument of this.sirenInstruments.values()) {
      pending.push(instrument.clearScheduledEvents(releaseAt));
    }
    for (const instrument of this.weblerInstruments.values()) {
      pending.push(instrument.clearScheduledEvents(releaseAt));
      instrument.setTransport(120, false, 0, releaseAt);
    }
    for (const player of this.renderSamplePlayers.values()) pending.push(player.clear());
    if (this.renderPlaylistPlayer) pending.push(this.renderPlaylistPlayer.clear());
    await Promise.allSettled(pending);
  }

  private releaseAllWeblerNotes(releaseAt: number): void {
    this.previewWeblerNotes.clear();
    for (const instrument of this.weblerInstruments.values()) instrument.allNotesOff(releaseAt);
    this.heldWeblerNotes.clear();
  }

  private destroyWeblerInstruments(): void {
    this.releaseAllWeblerNotes(this.context?.currentTime ?? 0);
    for (const instrument of this.weblerInstruments.values()) instrument.destroy();
    this.weblerInstruments.clear();
    this.weblerInstrumentPromises.clear();
    this.weblerParameterSources.clear();
  }

  private releaseAllSirenNotes(releaseAt: number): void {
    this.previewSirenNotes.clear();
    for (const instrument of this.sirenInstruments.values()) instrument.allNotesOff(releaseAt);
    this.heldSirenNotes.clear();
  }

  private destroySirenInstruments(): void {
    this.releaseAllSirenNotes(this.context?.currentTime ?? 0);
    for (const instrument of this.sirenInstruments.values()) instrument.destroy();
    this.sirenInstruments.clear();
    this.sirenInstrumentPromises.clear();
    this.sirenStateSignatures.clear();
  }

  private releaseAllBasicSynthNotes(releaseAt: number): void {
    this.previewSynthNotes.clear();
    for (const instrument of this.basicSynthInstruments.values()) instrument.allNotesOff(releaseAt);
    this.heldBasicSynthNotes.clear();
  }

  private destroyBasicSynthInstruments(): void {
    this.releaseAllBasicSynthNotes(this.context?.currentTime ?? 0);
    for (const instrument of this.basicSynthInstruments.values()) instrument.destroy();
    this.basicSynthInstruments.clear();
    this.basicSynthInstrumentPromises.clear();
    this.basicSynthParameterSources.clear();
  }

  private destroyRenderSamplePlayers(): void {
    for (const player of this.renderSamplePlayers.values()) player.destroy();
    this.renderSamplePlayers.clear();
    this.renderSamplePlayerPromises.clear();
    this.renderSampleConfigurationSignatures.clear();
  }

  private destroyRenderPlaylistPlayer(): void {
    this.renderPlaylistPlayerGeneration += 1;
    this.renderPlaylistPlayer?.destroy();
    this.renderPlaylistPlayer = null;
    this.renderPlaylistPlayerPromise = null;
    this.renderPlaylistResourceSignature = "";
    this.renderPlaylistItemSignature = "";
  }

  private async prepareRenderPlaylistPlayer(
    project: DawProject,
    arrangement: CompiledArrangementEvents,
  ): Promise<RenderPlaylistPlayer | null> {
    const context = this.context;
    if (!context || arrangement.audioEventIndices.length === 0) return null;
    let player = this.renderPlaylistPlayer;
    if (!player) {
      if (!this.renderPlaylistPlayerPromise) {
        const generation = this.renderPlaylistPlayerGeneration;
        const pending = RenderPlaylistPlayer.create(context)
          .then((created) => {
            if (generation !== this.renderPlaylistPlayerGeneration) {
              created.destroy();
              return null;
            }
            this.renderPlaylistPlayer = created;
            return created;
          })
          .catch((error) => {
            console.warn("Unable to create render-thread playlist player", error);
            return null;
          });
        this.renderPlaylistPlayerPromise = pending;
        void pending.then(() => {
          if (this.renderPlaylistPlayerPromise === pending) {
            this.renderPlaylistPlayerPromise = null;
          }
        });
      }
      player = await this.renderPlaylistPlayerPromise;
    }
    if (!player || this.context !== context) return null;

    const activeItemIndices: number[] = [];
    const seenItems = new Set<number>();
    for (const eventIndex of arrangement.audioEventIndices) {
      const itemIndex = arrangement.payloadIndices[eventIndex];
      if (seenItems.has(itemIndex) || !project.playlistAudioItems[itemIndex]) continue;
      seenItems.add(itemIndex);
      activeItemIndices.push(itemIndex);
    }
    const sampleIds: string[] = [];
    const resourceIndexBySampleId = new Map<string, number>();
    for (const itemIndex of activeItemIndices) {
      const sampleId = project.playlistAudioItems[itemIndex].sampleId;
      if (resourceIndexBySampleId.has(sampleId)) continue;
      resourceIndexBySampleId.set(sampleId, sampleIds.length);
      sampleIds.push(sampleId);
    }
    const resourceSignature = JSON.stringify(sampleIds);
    try {
      if (resourceSignature !== this.renderPlaylistResourceSignature) {
        const buffers: Array<AudioBuffer | null> = [];
        for (const sampleId of sampleIds) buffers.push(await this.loadBuffer(sampleId));
        if (this.context !== context) return null;
        await player.configureResources(buffers);
        this.renderPlaylistResourceSignature = resourceSignature;
        this.renderPlaylistItemSignature = "";
      }

      const activeItems = activeItemIndices.map((itemIndex) => {
        const item = project.playlistAudioItems[itemIndex];
        return {
          gain: item.gain,
          itemIndex,
          lengthBars: item.lengthBars,
          resourceIndex: resourceIndexBySampleId.get(item.sampleId) ?? 0xffff_ffff,
          startBar: item.startBar,
          stretch: item.stretch ?? false,
        };
      });
      const itemSignature = JSON.stringify({
        activeItems,
        transportAutomation: transportAutomationTimingSignature(project),
      });
      if (itemSignature !== this.renderPlaylistItemSignature) {
        const items: RenderPlaylistItem[] = project.playlistAudioItems.map((item) => {
          const startStep = item.startBar * STEPS_PER_BAR;
          const endStep = startStep + item.lengthBars * STEPS_PER_BAR;
          return {
            gain: item.gain,
            resourceIndex: resourceIndexBySampleId.get(item.sampleId) ?? 0xffff_ffff,
            stretch: item.stretch ?? false,
            timelineDurationFrames:
              projectStepRangeDurationSeconds(project, startStep, endStep) * context.sampleRate,
          };
        });
        await player.configureItems(items);
        this.renderPlaylistItemSignature = itemSignature;
      }
    } catch (error) {
      this.destroyRenderPlaylistPlayer();
      console.warn("Unable to configure render-thread playlist player", error);
      return null;
    }
    if (this.masterInput) {
      player.disconnect();
      player.connect(this.masterInput);
    }
    return player;
  }

  private renderSampleConfigurationSignature(track: Track): string {
    if (track.kind === "drum") {
      return JSON.stringify(
        track.pads.map((pad) => ({ sampleId: pad.sampleId ?? null, volume: pad.volume })),
      );
    }
    const sampler = { ...DEFAULT_SAMPLER_SETTINGS, ...track.synth.sampler };
    return JSON.stringify({
      multiplier: sampler.multiplier,
      pitch: sampler.pitch,
      processing: samplerProcessingSignature(sampler),
      sampleId: track.sampleId,
      stretchMode: sampler.stretchMode,
      time: sampler.time,
    });
  }

  private async renderSamplePlayerFor(track: Track): Promise<RenderSamplePlayer | null> {
    if (!this.context) return null;
    const kind = track.kind === "drum" ? "drum" : "sampler";
    if (kind === "sampler" && (track.synth.instrument !== "sampler" || !track.sampleId)) {
      return null;
    }
    let player = this.renderSamplePlayers.get(track.id);
    if (player && player.kind !== kind) {
      player.destroy();
      this.renderSamplePlayers.delete(track.id);
      this.renderSampleConfigurationSignatures.delete(track.id);
      player = undefined;
    }
    if (!player) {
      let pending = this.renderSamplePlayerPromises.get(track.id);
      if (!pending) {
        pending = RenderSamplePlayer.create(this.context, kind)
          .then((created) => {
            this.renderSamplePlayers.set(track.id, created);
            return created;
          })
          .catch((error) => {
            console.warn(`Unable to create render-thread ${kind} player`, error);
            return null;
          })
          .finally(() => this.renderSamplePlayerPromises.delete(track.id));
        this.renderSamplePlayerPromises.set(track.id, pending);
      }
      player = (await pending) ?? undefined;
    }
    if (!player) return null;
    const signature = this.renderSampleConfigurationSignature(track);
    if (this.renderSampleConfigurationSignatures.get(track.id) !== signature) {
      try {
        if (kind === "drum") {
          const pads = await Promise.all(
            track.pads.map(async (pad) => ({
              buffer: pad.sampleId ? await this.loadBuffer(pad.sampleId) : null,
              volume: pad.volume,
            })),
          );
          await player.configureDrums(pads);
        } else {
          const sampler = { ...DEFAULT_SAMPLER_SETTINGS, ...track.synth.sampler };
          const sampleId = track.sampleId;
          if (!sampleId) return null;
          const buffer = await this.loadSamplerBuffer(sampleId, sampler);
          if (!buffer) {
            player.destroy();
            this.renderSamplePlayers.delete(track.id);
            return null;
          }
          await player.configureSampler(buffer, sampler);
        }
      } catch (error) {
        player.destroy();
        this.renderSamplePlayers.delete(track.id);
        this.renderSampleConfigurationSignatures.delete(track.id);
        console.warn(`Unable to configure render-thread ${kind} player`, error);
        return null;
      }
      this.renderSampleConfigurationSignatures.set(track.id, signature);
    }
    const output = this.trackOutput(track);
    if (output) {
      player.disconnect();
      player.connect(output);
    }
    return player;
  }

  private async loadBuffer(sampleId: string): Promise<AudioBuffer | null> {
    if (!this.context) return null;
    const cached = this.buffers.get(sampleId);
    if (cached) return cached;
    const blob = await getSample(sampleId);
    if (!blob) return null;
    const buffer = await this.context.decodeAudioData(await blob.arrayBuffer());
    this.buffers.set(sampleId, buffer);
    return buffer;
  }

  private async loadSamplerBuffer(
    sampleId: string,
    sampler: typeof DEFAULT_SAMPLER_SETTINGS,
  ): Promise<AudioBuffer | null> {
    if (!this.context) return null;
    const source = await this.loadBuffer(sampleId);
    if (!source || !hasSamplerProcessing(sampler)) return source;
    const key = `${sampleId}:${samplerProcessingSignature(sampler)}`;
    const cached = this.processedSamplerBuffers.get(key);
    if (cached) return cached;
    const pending = this.processedSamplerBufferPromises.get(key);
    if (pending) return pending;

    const context = this.context;
    const processing = this.processSamplerBuffer(source, sampler, context)
      .then((buffer) => {
        if (buffer && buffer !== source) {
          if (this.processedSamplerBuffers.size >= MAX_PROCESSED_SAMPLER_BUFFERS) {
            const oldestKey = this.processedSamplerBuffers.keys().next().value;
            if (oldestKey !== undefined) this.processedSamplerBuffers.delete(oldestKey);
          }
          this.processedSamplerBuffers.set(key, buffer);
        }
        return buffer;
      })
      .catch(() => source)
      .finally(() => {
        if (this.processedSamplerBufferPromises.get(key) === processing) {
          this.processedSamplerBufferPromises.delete(key);
        }
      });
    this.processedSamplerBufferPromises.set(key, processing);
    return processing;
  }

  private async processSamplerBuffer(
    source: AudioBuffer,
    sampler: typeof DEFAULT_SAMPLER_SETTINGS,
    context: AudioContext,
  ): Promise<AudioBuffer | null> {
    this.samplerProcessingWorker ??= new SamplerProcessingWorker();
    const processed = await this.samplerProcessingWorker.process(
      {
        channels: Array.from({ length: source.numberOfChannels }, (_, channel) =>
          source.getChannelData(channel),
        ),
        sampleRate: source.sampleRate,
      },
      sampler,
    );
    if (this.context !== context) return null;
    const outputLength = processed.channels[0]?.length ?? 0;
    if (outputLength === 0) return source;
    const buffer = context.createBuffer(
      processed.channels.length,
      outputLength,
      processed.sampleRate,
    );
    processed.channels.forEach((channel, channelIndex) => {
      buffer.getChannelData(channelIndex).set(channel);
    });
    return buffer;
  }

  private async triggerPlaylistAudio(
    sampleId: string,
    time: number,
    maximumDuration: number,
    gainValue: number,
    offsetBars: number,
    elapsedBars: number,
    sourceLengthBars: number,
    timelineLengthBars: number,
    secondsPerStep: number,
    stretch: boolean,
    playbackGeneration?: number,
    lane = 0,
  ): Promise<void> {
    if (!this.context || !this.masterInput || !this.isPlaybackCurrent(playbackGeneration)) return;
    const buffer = await this.loadBuffer(sampleId);
    if (!buffer || !this.isPlaybackCurrent(playbackGeneration)) return;
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    const timelineDuration = Math.max(0.001, timelineLengthBars * STEPS_PER_BAR * secondsPerStep);
    if (stretch) source.playbackRate.value = buffer.duration / timelineDuration;
    gain.gain.value = Math.max(0.001, gainValue);
    source.connect(gain).connect(this.playlistLaneOutput(lane));
    this.sources.add(source);
    source.onended = () => this.sources.delete(source);
    const startAt = Math.max(time, this.context.currentTime);
    const sourceOffset = stretch
      ? (Math.max(0, elapsedBars) / Math.max(0.001, timelineLengthBars)) * buffer.duration
      : (Math.max(0, offsetBars + elapsedBars) / Math.max(0.001, sourceLengthBars)) *
        buffer.duration;
    const availableDuration = Math.max(0, buffer.duration - sourceOffset);
    source.start(startAt, Math.min(sourceOffset, Math.max(0, buffer.duration - 0.001)));
    source.stop(
      startAt + (stretch ? maximumDuration : Math.min(availableDuration, maximumDuration)),
    );
  }

  private playlistLaneOutput(lane: number): GainNode {
    const existing = this.playlistLaneGains.get(lane);
    if (existing) return existing;
    if (!this.context || !this.masterInput) throw new Error("Playlist output is unavailable");
    const output = this.context.createGain();
    output.connect(this.masterInput);
    this.playlistLaneGains.set(lane, output);
    this.mixerNodes.push(output);
    return output;
  }

  private async triggerSampler(
    project: DawProject,
    track: Track,
    pitch: number,
    time: number,
    duration: number,
    velocity: number,
    playbackGeneration?: number,
    audibilityGeneration?: number,
  ): Promise<void> {
    if (
      !this.context ||
      !track.sampleId ||
      !this.isAudioRequestCurrent(playbackGeneration, audibilityGeneration)
    ) {
      return;
    }
    const sampler = { ...DEFAULT_SAMPLER_SETTINGS, ...track.synth.sampler };
    const buffer = await this.loadSamplerBuffer(track.sampleId, sampler);
    if (!this.isAudioRequestCurrent(playbackGeneration, audibilityGeneration)) return;
    this.syncMixer(project);
    const output = this.trackOutput(track);
    if (!buffer || !output) return;
    const startAt = Math.max(time, this.context.currentTime);
    if (sampler.stretchMode !== "resample") {
      this.triggerGranularSampler(buffer, output, sampler, pitch, startAt, duration, velocity);
      return;
    }
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    // The rate combines keyboard pitch, fine multiplier, and the requested time ratio.
    // A ratio above 1 stretches the sample (plays it for longer); resample intentionally
    // couples the duration change to pitch, matching the selected default mode.
    source.playbackRate.value =
      (2 ** ((pitch - 60 + sampler.pitch) / 12) * sampler.multiplier) / sampler.time;
    gain.gain.value = Math.max(0.001, velocity);
    source.connect(gain).connect(output);
    this.sources.add(source);
    source.onended = () => this.sources.delete(source);
    source.start(startAt);
    source.stop(startAt + Math.min(duration, buffer.duration / source.playbackRate.value));
  }

  /**
   * A lightweight overlap-add stretcher. Unlike resampling, it advances through the
   * buffer at the requested time ratio while each grain plays at the target pitch.
   * This keeps pitch stable as the time control changes without needing a native codec.
   */
  private triggerGranularSampler(
    buffer: AudioBuffer,
    output: AudioNode,
    sampler: typeof DEFAULT_SAMPLER_SETTINGS,
    pitch: number,
    startAt: number,
    maximumDuration: number,
    velocity: number,
  ): void {
    if (!this.context) return;
    const pitchRate = 2 ** ((pitch - 60 + sampler.pitch) / 12) * sampler.multiplier;
    const grainHop =
      sampler.stretchMode === "stretch-pro"
        ? 0.07
        : sampler.stretchMode === "slice-stretch" || sampler.stretchMode === "slice-map"
          ? 0.022
          : 0.04;
    const outputHop = (grainHop * sampler.time) / pitchRate;
    const outputDuration = Math.min(maximumDuration, (buffer.duration * sampler.time) / pitchRate);

    for (let outputOffset = 0; outputOffset < outputDuration; outputOffset += outputHop) {
      const sourceOffset = (outputOffset * pitchRate) / sampler.time;
      if (sourceOffset >= buffer.duration) break;
      const sourceDuration = Math.min(grainHop * sampler.time * 2, buffer.duration - sourceOffset);
      const renderedDuration = sourceDuration / pitchRate;
      const source = this.context.createBufferSource();
      const gain = this.context.createGain();
      source.buffer = buffer;
      source.playbackRate.value = pitchRate;
      gain.gain.setValueAtTime(0.0001, startAt + outputOffset);
      gain.gain.linearRampToValueAtTime(
        Math.max(0.0001, velocity * 0.52),
        startAt + outputOffset + Math.min(0.008, renderedDuration / 2),
      );
      gain.gain.linearRampToValueAtTime(0.0001, startAt + outputOffset + renderedDuration);
      source.connect(gain).connect(output);
      this.sources.add(source);
      source.onended = () => this.sources.delete(source);
      source.start(startAt + outputOffset, sourceOffset, sourceDuration);
    }
  }

  private trackOutput(track: Track): AudioNode | null {
    if (!this.context) return null;
    const existing = this.trackOutputs.get(track.id);
    if (existing) return existing.gain;
    const destination = this.mixerInputs.get(track.mixerChannelId) ?? this.masterInput;
    if (!destination) return null;
    const gain = this.context.createGain();
    const pan = this.context.createStereoPanner();
    const analyser = this.createMeter(`track:${track.id}`);
    gain.gain.value = track.volume;
    pan.pan.value = track.pan;
    gain.connect(pan).connect(analyser).connect(destination);
    this.trackOutputs.set(track.id, { gain, pan, analyser });
    this.mixerNodes.push(gain, pan, analyser);
    return gain;
  }

  private insertGraph(insert: PluginInstance, bpm: number): PluginAudioGraph | null {
    if (!this.context) return null;
    if (!isHostedPluginEffect(insert)) return createPluginAudioGraph(this.context, insert);
    const effect = this.hostedEffects.get(insert.id);
    if (!effect) return null;
    this.syncHostedEffectParameters(insert, bpm, effect);
    return {
      input: effect.input,
      output: effect.output,
      // Hosted WAM parameters are synchronized once at the start of syncMixer so
      // this graph cannot replay a stale tempo captured during topology creation.
      update: () => {},
      sidechainInput: effect.sidechainInput,
      destroy: () => effect.disconnect(),
    };
  }

  private connectChannel(
    channel: MixerChannel,
    destination: AudioNode,
    soloActive: boolean,
    bpm: number,
  ): void {
    if (!this.context) return;
    const input = this.context.createGain();
    let tail: AudioNode = input;
    this.mixerInputs.set(channel.id, input);
    this.mixerNodes.push(input);
    for (const insert of channel.inserts) {
      if (!insert.enabled) continue;
      const graph = this.insertGraph(insert, bpm);
      if (!graph) continue;
      tail.connect(graph.input);
      tail = graph.output;
      if (graph.sidechainInput) {
        const inputs = this.compressorSidechainInputs.get(channel.id) ?? [];
        inputs.push(graph.sidechainInput);
        this.compressorSidechainInputs.set(channel.id, inputs);
      }
      this.pluginGraphs.push(graph);
      this.pluginControls.set(insert.id, graph);
    }
    const gain = this.context.createGain();
    const splitter = this.context.createChannelSplitter(2);
    const merger = this.context.createChannelMerger(2);
    const leftDirect = this.context.createGain();
    const rightDirect = this.context.createGain();
    const leftCross = this.context.createGain();
    const rightCross = this.context.createGain();
    const pan = this.context.createStereoPanner();
    const analyser = this.createMeter(channel.id);
    gain.gain.value =
      channel.muted || (soloActive && !channel.solo) ? 0 : mixerLevelToGain(channel.volume);
    const separation = Math.max(-1, Math.min(1, channel.stereoSeparation ?? 0));
    leftDirect.gain.value = 1 + separation / 2;
    rightDirect.gain.value = 1 + separation / 2;
    leftCross.gain.value = -separation / 2;
    rightCross.gain.value = -separation / 2;
    pan.pan.value = channel.pan;
    this.mixerControls.set(channel.id, {
      gain,
      leftCross,
      leftDirect,
      pan,
      rightCross,
      rightDirect,
    });
    tail.connect(gain).connect(splitter);
    splitter.connect(leftDirect, 0).connect(merger, 0, 0);
    splitter.connect(rightDirect, 1).connect(merger, 0, 1);
    splitter.connect(leftCross, 0).connect(merger, 0, 1);
    splitter.connect(rightCross, 1).connect(merger, 0, 0);
    merger.connect(pan).connect(analyser);
    if (channel.masterSendEnabled !== false) analyser.connect(destination);
    this.mixerNodes.push(
      gain,
      splitter,
      merger,
      leftDirect,
      rightDirect,
      leftCross,
      rightCross,
      pan,
      analyser,
    );
  }

  private createMeter(channelId: string): AnalyserNode {
    if (!this.context) throw new Error("Audio context is unavailable");
    const analyser = this.context.createAnalyser();
    analyser.fftSize = 256;
    this.meterAnalysers.set(channelId, analyser);
    this.meterBuffers.set(channelId, new Float32Array(analyser.fftSize));
    this.meterLevels.set(channelId, 0);
    return analyser;
  }

  private createStereoMeter(channelId: string): { left: AnalyserNode; right: AnalyserNode } {
    if (!this.context) throw new Error("Audio context is unavailable");
    const left = this.context.createAnalyser();
    const right = this.context.createAnalyser();
    left.fftSize = 256;
    right.fftSize = 256;
    this.stereoMeterAnalysers.set(channelId, { left, right });
    this.stereoMeterBuffers.set(channelId, {
      left: new Float32Array(left.fftSize),
      right: new Float32Array(right.fftSize),
    });
    this.stereoMeterLevels.set(channelId, { left: 0, right: 0 });
    return { left, right };
  }

  private syncMixer(project: DawProject, prepareMissingHostedEffects = true): void {
    if (!this.context) return;
    this.syncHostedEffects(project, prepareMissingHostedEffects);
    const signature = JSON.stringify({
      channels: project.mixerChannels.map((channel) => ({
        id: channel.id,
        inserts: channel.inserts.map((insert) => ({
          enabled: insert.enabled,
          id: insert.id,
          pluginType: insert.pluginType,
        })),
        masterSendEnabled: channel.masterSendEnabled,
        sends: channel.sends.map((send) => ({
          active: send.level > 0,
          destinationId: send.destinationId,
          sidechain: send.sidechain,
        })),
      })),
      master: {
        id: project.masterChannel.id,
        inserts: project.masterChannel.inserts.map((insert) => ({
          enabled: insert.enabled,
          id: insert.id,
          pluginType: insert.pluginType,
        })),
      },
      tracks: project.tracks.map((track) => ({
        id: track.id,
        instrument: track.synth.instrument,
        mixerChannelId: track.mixerChannelId,
      })),
    });
    if (signature === this.mixerSignature && this.masterInput) {
      this.applyMixerParameters(project);
      return;
    }
    this.mixerSignature = signature;
    for (const instrument of this.weblerInstruments.values()) instrument.output.disconnect();
    for (const instrument of this.sirenInstruments.values()) instrument.output.disconnect();
    for (const instrument of this.basicSynthInstruments.values()) instrument.output.disconnect();
    for (const player of this.renderSamplePlayers.values()) player.disconnect();
    this.renderPlaylistPlayer?.disconnect();
    for (const graph of this.pluginGraphs) graph.destroy();
    for (const node of this.mixerNodes) node.disconnect();
    this.pluginGraphs = [];
    this.pluginControls.clear();
    this.mixerNodes = [];
    this.mixerInputs.clear();
    this.trackOutputs.clear();
    this.playlistLaneGains.clear();
    this.masterControls = null;
    this.outputGate = null;
    this.outputGateTarget = null;
    this.outputGateConnected = false;
    this.mixerControls.clear();
    this.mixerSendControls.clear();
    this.compressorSidechainInputs.clear();
    this.meterAnalysers.clear();
    this.meterBuffers.clear();
    this.meterLevels.clear();
    this.stereoMeterAnalysers.clear();
    this.stereoMeterBuffers.clear();
    this.stereoMeterLevels.clear();

    const destination = this.context.destination;
    const masterInput = this.context.createGain();
    this.masterInput = masterInput;
    let masterTail: AudioNode = masterInput;
    for (const insert of project.masterChannel.inserts) {
      if (!insert.enabled) continue;
      const graph = this.insertGraph(insert, project.bpm);
      if (!graph) continue;
      masterTail.connect(graph.input);
      masterTail = graph.output;
      if (graph.sidechainInput) {
        const inputs = this.compressorSidechainInputs.get("master") ?? [];
        inputs.push(graph.sidechainInput);
        this.compressorSidechainInputs.set("master", inputs);
      }
      this.pluginGraphs.push(graph);
      this.pluginControls.set(insert.id, graph);
    }
    const masterGain = this.context.createGain();
    const masterPan = this.context.createStereoPanner();
    const outputGate = this.context.createGain();
    const masterSplitter = this.context.createChannelSplitter(2);
    const masterMerger = this.context.createChannelMerger(2);
    const masterAnalyser = this.createMeter(project.masterChannel.id);
    const masterStereoAnalysers = this.createStereoMeter(project.masterChannel.id);
    masterGain.gain.value = project.masterChannel.muted
      ? 0
      : mixerLevelToGain(project.masterChannel.volume);
    masterPan.pan.value = project.masterChannel.pan;
    outputGate.gain.value = this.outputMuted ? 0 : 1;
    this.masterControls = { gain: masterGain, pan: masterPan };
    this.outputGate = outputGate;
    this.outputGateTarget = masterSplitter;
    masterTail.connect(masterGain).connect(masterPan).connect(outputGate);
    if (!this.outputMuted) {
      outputGate.connect(masterSplitter);
      this.outputGateConnected = true;
    }
    masterSplitter.connect(masterStereoAnalysers.left, 0).connect(masterMerger, 0, 0);
    masterSplitter.connect(masterStereoAnalysers.right, 1).connect(masterMerger, 0, 1);
    masterMerger.connect(masterAnalyser).connect(destination);
    this.mixerNodes.push(
      masterInput,
      masterGain,
      masterPan,
      outputGate,
      masterSplitter,
      masterMerger,
      masterStereoAnalysers.left,
      masterStereoAnalysers.right,
      masterAnalyser,
    );

    const soloActive = project.mixerChannels.some((channel) => channel.solo);
    for (const channel of project.mixerChannels) {
      this.connectChannel(channel, masterInput, soloActive, project.bpm);
    }

    for (const channel of project.mixerChannels) {
      const source = this.meterAnalysers.get(channel.id);
      if (!source) continue;
      for (const send of channel.sends ?? []) {
        if (send.destinationId === channel.id) continue;
        if (send.sidechain) {
          for (const sidechainInput of this.compressorSidechainInputs.get(send.destinationId) ?? [])
            source.connect(sidechainInput);
        }
        if (send.level <= 0) continue;
        const target = this.mixerInputs.get(send.destinationId);
        if (!target) continue;
        const sendGain = this.context.createGain();
        sendGain.gain.value = mixerLevelToGain(send.level);
        source.connect(sendGain).connect(target);
        this.mixerSendControls.set(`${channel.id}:${send.destinationId}`, sendGain);
        this.mixerNodes.push(sendGain);
      }
    }
    this.applyMixerParameters(project);
    this.reconnectWeblerInstruments(project);
    this.reconnectSirenInstruments(project);
    this.reconnectBasicSynthInstruments(project);
    this.reconnectRenderSamplePlayers(project);
    if (this.renderPlaylistPlayer && this.masterInput) {
      this.renderPlaylistPlayer.connect(this.masterInput);
    }
  }

  private reconnectRenderSamplePlayers(project: DawProject): void {
    const tracks = new Map(project.tracks.map((track) => [track.id, track]));
    for (const [trackId, player] of this.renderSamplePlayers) {
      const track = tracks.get(trackId);
      const expectedKind = track?.kind === "drum" ? "drum" : "sampler";
      if (
        !track ||
        player.kind !== expectedKind ||
        (expectedKind === "sampler" && track.synth.instrument !== "sampler")
      ) {
        player.destroy();
        this.renderSamplePlayers.delete(trackId);
        this.renderSampleConfigurationSignatures.delete(trackId);
        continue;
      }
      const output = this.trackOutput(track);
      if (output) player.connect(output);
    }
  }

  private reconnectBasicSynthInstruments(project: DawProject): void {
    const tracks = new Map(project.tracks.filter(isBasicSynth).map((track) => [track.id, track]));
    for (const [trackId, instrument] of this.basicSynthInstruments) {
      const track = tracks.get(trackId);
      if (!track || instrument.kind !== track.synth.instrument) {
        instrument.destroy();
        this.basicSynthInstruments.delete(trackId);
        this.basicSynthParameterSources.delete(trackId);
        continue;
      }
      void this.syncBasicSynthParameters(track, instrument);
      const output = this.trackOutput(track);
      if (output) instrument.connect(output);
    }
  }

  private applyMixerParameters(project: DawProject): void {
    if (this.masterControls) {
      this.masterControls.gain.gain.value = project.masterChannel.muted
        ? 0
        : mixerLevelToGain(project.masterChannel.volume);
      this.masterControls.pan.pan.value = project.masterChannel.pan;
    }

    const soloActive = project.mixerChannels.some((channel) => channel.solo);
    for (const channel of project.mixerChannels) {
      const controls = this.mixerControls.get(channel.id);
      if (!controls) continue;
      controls.gain.gain.value =
        channel.muted || (soloActive && !channel.solo) ? 0 : mixerLevelToGain(channel.volume);
      controls.pan.pan.value = channel.pan;
      const separation = Math.max(-1, Math.min(1, channel.stereoSeparation ?? 0));
      controls.leftDirect.gain.value = 1 + separation / 2;
      controls.rightDirect.gain.value = 1 + separation / 2;
      controls.leftCross.gain.value = -separation / 2;
      controls.rightCross.gain.value = -separation / 2;
      for (const send of channel.sends) {
        const sendGain = this.mixerSendControls.get(`${channel.id}:${send.destinationId}`);
        if (sendGain) sendGain.gain.value = mixerLevelToGain(send.level);
      }
    }

    const trackSoloActive = project.tracks.some((track) => track.solo);
    for (const track of project.tracks) {
      const output = this.trackOutputs.get(track.id);
      if (!output) continue;
      output.gain.gain.value = track.muted || (trackSoloActive && !track.solo) ? 0 : track.volume;
      output.pan.pan.value = track.pan;
    }

    const playlistTracks = project.playlistTracks ?? [];
    const playlistSoloActive = playlistTracks.some((track) => track.solo);
    for (const [lane, output] of this.playlistLaneGains) {
      const track = playlistTracks[lane];
      output.gain.value = track?.muted || (playlistSoloActive && !track?.solo) ? 0 : 1;
    }
    if (this.context) {
      const patterns = new Map(project.patterns.map((pattern) => [pattern.id, pattern]));
      for (const item of project.playlistItems) {
        if (!playlistTracks[item.lane]?.muted) continue;
        const pattern = patterns.get(item.patternId);
        if (!pattern) continue;
        for (const track of project.tracks) {
          const clipId = pattern.clipIds[track.id];
          if (clipId) this.releaseHeldVoiceScope(`${track.id}:${clipId}`, this.context.currentTime);
        }
      }
    }

    for (const channel of [...project.mixerChannels, project.masterChannel]) {
      for (const insert of channel.inserts) {
        if (insert.enabled) this.pluginControls.get(insert.id)?.update(insert);
      }
    }
  }

  private reconnectSirenInstruments(project: DawProject): void {
    const sirenTracks = new Map(
      project.tracks
        .filter((track) => track.kind === "synth" && track.synth.instrument === "siren")
        .map((track) => [track.id, track]),
    );
    for (const [trackId, instrument] of this.sirenInstruments) {
      const track = sirenTracks.get(trackId);
      if (!track) {
        instrument.destroy();
        this.sirenInstruments.delete(trackId);
        this.sirenStateSignatures.delete(trackId);
        continue;
      }
      void this.syncSirenState(track, instrument);
      const output = this.trackOutput(track);
      if (output) instrument.connect(output);
    }
  }

  private async syncSirenState(track: Track, instrument: SirenHostInstrument): Promise<void> {
    if (track.kind !== "synth" || track.synth.instrument !== "siren") return;
    const state = track.synth.siren;
    if (!state) return;
    const signature = JSON.stringify(state);
    if (this.sirenStateSignatures.get(track.id) === signature) return;
    this.sirenStateSignatures.set(track.id, signature);
    await instrument.setState(state);
  }

  private reconnectWeblerInstruments(project: DawProject): void {
    const weblerTracks = new Map(
      project.tracks
        .filter((track) => track.kind === "synth" && track.synth.instrument === "webler")
        .map((track) => [track.id, track]),
    );
    for (const [trackId, instrument] of this.weblerInstruments) {
      const track = weblerTracks.get(trackId);
      if (!track) {
        instrument.destroy();
        this.weblerInstruments.delete(trackId);
        this.weblerParameterSources.delete(trackId);
        continue;
      }
      const output = this.trackOutput(track);
      if (output) instrument.output.connect(output);
    }
  }

  private async triggerBasicSynth(
    track: Track & { synth: Track["synth"] & { instrument: BasicSynthKind } },
    pitch: number,
    time: number,
    duration: number,
    velocity: number,
    holdUntilRetrigger = false,
    voiceScope?: string,
    playbackGeneration?: number,
    audibilityGeneration?: number,
    portamentoFromPitch?: number,
  ): Promise<void> {
    if (!this.context || !this.isAudioRequestCurrent(playbackGeneration, audibilityGeneration)) {
      return;
    }
    const instrument = await this.basicSynthInstrumentFor(track);
    if (!this.isAudioRequestCurrent(playbackGeneration, audibilityGeneration)) return;
    const startAt = Math.max(time, this.context.currentTime);
    if (voiceScope) this.releaseBasicSynthVoice(voiceScope, pitch, startAt);
    if (portamentoFromPitch !== undefined) {
      instrument.setPortamento(portamentoFromPitch, track.synth.portamentoTime ?? 0.08);
    }
    instrument.noteOn(pitch, velocity, startAt);
    if (holdUntilRetrigger && voiceScope) {
      this.heldBasicSynthNotes.set(`${voiceScope}:${pitch}`, { instrument, pitch });
    } else {
      instrument.noteOff(pitch, startAt + duration);
    }
  }

  private async triggerWebler(
    project: DawProject,
    track: Track,
    pitch: number,
    time: number,
    duration: number,
    velocity: number,
    holdUntilRetrigger = false,
    voiceScope?: string,
    playbackGeneration?: number,
    audibilityGeneration?: number,
    portamentoFromPitch?: number,
  ): Promise<void> {
    if (!this.context || !this.isAudioRequestCurrent(playbackGeneration, audibilityGeneration)) {
      return;
    }
    const instrument = await this.weblerInstrumentFor(project, track);
    if (!this.isAudioRequestCurrent(playbackGeneration, audibilityGeneration)) return;
    const startAt = Math.max(time, this.context.currentTime);
    this.syncWeblerParameters(track, instrument, startAt);
    instrument.setTransport(project.bpm, true, (startAt * project.bpm) / 60, startAt);
    const noteId = `webler:${track.id}:${voiceScope ?? "preview"}:${pitch}:${startAt}`;
    if (voiceScope) this.releaseWeblerVoice(voiceScope, pitch, startAt);
    if (portamentoFromPitch !== undefined) {
      instrument.setPortamento(
        portamentoFromPitch,
        Math.max(0, track.synth.portamentoTime ?? 0.08),
        startAt,
      );
    }
    instrument.noteOn(noteId, pitch, velocity, startAt);
    if (holdUntilRetrigger && voiceScope) {
      this.heldWeblerNotes.set(`${voiceScope}:${pitch}`, { instrument, noteId });
    } else {
      instrument.noteOff(noteId, startAt + duration);
    }
  }

  private async triggerSiren(
    project: DawProject,
    track: Track,
    pitch: number,
    time: number,
    duration: number,
    velocity: number,
    holdUntilRetrigger = false,
    voiceScope?: string,
    playbackGeneration?: number,
    audibilityGeneration?: number,
    portamentoFromPitch?: number,
  ): Promise<void> {
    if (!this.context || !this.isAudioRequestCurrent(playbackGeneration, audibilityGeneration)) {
      return;
    }
    const instrument = await this.sirenInstrumentFor(project, track);
    if (!this.isAudioRequestCurrent(playbackGeneration, audibilityGeneration)) return;
    const startAt = Math.max(time, this.context.currentTime);
    if (voiceScope) this.releaseSirenVoice(voiceScope, pitch, startAt);
    if (portamentoFromPitch !== undefined) {
      const state = track.synth.siren;
      instrument.setPortamento(
        portamentoFromPitch,
        Math.max(0, state?.parameters.portamento_time ?? 0.08),
      );
    }
    instrument.noteOn(pitch, velocity, startAt);
    if (holdUntilRetrigger && voiceScope) {
      this.heldSirenNotes.set(`${voiceScope}:${pitch}`, { instrument, pitch });
    } else {
      instrument.noteOff(pitch, startAt + duration);
    }
  }

  private releaseWeblerVoice(scopeId: string, pitch: number, releaseAt: number): void {
    const key = `${scopeId}:${pitch}`;
    const note = this.heldWeblerNotes.get(key);
    if (!note) return;
    note.instrument.noteOff(note.noteId, releaseAt);
    this.heldWeblerNotes.delete(key);
  }

  private releaseSirenVoice(scopeId: string, pitch: number, releaseAt: number): void {
    const key = `${scopeId}:${pitch}`;
    const note = this.heldSirenNotes.get(key);
    if (!note) return;
    note.instrument.noteOff(note.pitch, releaseAt);
    this.heldSirenNotes.delete(key);
  }

  private releaseBasicSynthVoice(scopeId: string, pitch: number, releaseAt: number): void {
    const key = `${scopeId}:${pitch}`;
    const note = this.heldBasicSynthNotes.get(key);
    if (!note) return;
    note.instrument.noteOff(note.pitch, releaseAt);
    this.heldBasicSynthNotes.delete(key);
  }

  private async triggerPad(
    track: Track,
    pad: DrumPad,
    lane: number,
    time: number,
    playbackGeneration?: number,
    audibilityGeneration?: number,
    velocity = 1,
  ): Promise<void> {
    if (!this.context || !this.isAudioRequestCurrent(playbackGeneration, audibilityGeneration)) {
      return;
    }
    const output = this.trackOutput(track);
    if (!output) return;
    if (pad.sampleId) {
      const buffer = await this.loadBuffer(pad.sampleId);
      if (!this.isAudioRequestCurrent(playbackGeneration, audibilityGeneration)) return;
      if (buffer) {
        const source = this.context.createBufferSource();
        const gain = this.context.createGain();
        gain.gain.value = pad.volume * velocity;
        source.buffer = buffer;
        source.connect(gain).connect(output);
        this.sources.add(source);
        source.onended = () => this.sources.delete(source);
        source.start(Math.max(time, this.context.currentTime));
        return;
      }
    }
    if (!this.isAudioRequestCurrent(playbackGeneration, audibilityGeneration)) return;
    this.triggerFallbackDrum(output, lane, time, pad.volume * velocity);
  }

  private triggerFallbackDrum(output: AudioNode, lane: number, time: number, volume: number): void {
    if (!this.context) return;
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    const isKick = lane === 0;
    const isHat = lane === 3 || lane === 4 || lane === 7;
    oscillator.type = isHat ? "square" : lane === 1 || lane === 2 ? "triangle" : "sine";
    oscillator.frequency.setValueAtTime(isKick ? 140 : isHat ? 5200 : 220 + lane * 55, time);
    if (isKick) oscillator.frequency.exponentialRampToValueAtTime(48, time + 0.11);
    const duration = isKick ? 0.18 : isHat ? 0.035 : 0.1;
    envelope.gain.setValueAtTime(Math.max(0.001, volume * (isHat ? 0.08 : 0.32)), time);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    oscillator.connect(envelope).connect(output);
    this.sources.add(oscillator);
    oscillator.onended = () => this.sources.delete(oscillator);
    oscillator.start(time);
    oscillator.stop(time + duration + 0.02);
  }
}
