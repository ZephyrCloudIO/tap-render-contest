import type { WamSequencerPlan } from "./wamSequencerPlan";

const PROCESSOR_NAME = "gridline-render-midi-sequencer";
const moduleLoads = new WeakMap<BaseAudioContext, Promise<void>>();
const hostGroups = new WeakMap<BaseAudioContext, Promise<readonly [string, string]>>();

type SequencerDiagnostic = "event-overflow" | "target-unavailable";

interface ConfigureMessage {
  readonly cycleDurationFrames: number;
  readonly data1: Uint32Array<ArrayBuffer>;
  readonly data2: Uint8Array<ArrayBuffer>;
  readonly eventCount: number;
  readonly eventEndFrames: Float64Array<ArrayBuffer>;
  readonly eventFrames: Float64Array<ArrayBuffer>;
  readonly eventSourceOffsets: Float64Array<ArrayBuffer>;
  readonly initialContinuationData1: Uint32Array<ArrayBuffer>;
  readonly initialContinuationData2: Uint8Array<ArrayBuffer>;
  readonly initialContinuationCount: number;
  readonly initialContinuationEndFrames: Float64Array<ArrayBuffer>;
  readonly initialContinuationSourceOffsets: Float64Array<ArrayBuffer>;
  readonly initialContinuationTargets: Uint32Array<ArrayBuffer>;
  readonly initialCycleOffsetFrames: number;
  readonly repeatCycle: boolean;
  readonly requestId: number;
  readonly startFrame: number;
  readonly targetIndices: Uint32Array<ArrayBuffer>;
  readonly targetKinds: Uint8Array<ArrayBuffer>;
  readonly targetInstanceIds: readonly string[];
  readonly type: "configure";
}

interface StopMessage {
  readonly requestId: number;
  readonly type: "stop";
}

interface PauseMessage {
  readonly requestId: number;
  readonly type: "pause";
}

interface DestroyMessage {
  readonly type: "destroy";
}

type SequencerMessage = ConfigureMessage | PauseMessage | StopMessage | DestroyMessage;

interface RenderMidiTarget {
  _clearGridlineMidi(): void;
  _releaseGridlineMidi?(frame: number): boolean;
  _scheduleGridlineMidi(
    frame: number,
    status: number,
    data1: number,
    data2: number,
    noteId: number,
  ): boolean;
}

interface RenderSampleTarget {
  _clearGridlineSample(): void;
  _scheduleGridlineSample(
    frame: number,
    endFrame: number,
    kind: number,
    data1: number,
    data2: number,
    noteId: number,
  ): boolean;
}

interface RenderPlaylistTarget {
  _clearGridlinePlaylist(): void;
  _scheduleGridlinePlaylist(
    frame: number,
    endFrame: number,
    itemIndex: number,
    sourceOffset: number,
    noteId: number,
  ): boolean;
  _scheduleGridlinePlaylistClear(frame: number): boolean;
}

type RenderTarget = RenderMidiTarget | RenderSampleTarget | RenderPlaylistTarget;

/** Serialized into the AudioWorkletGlobalScope by the WAM SDK helper. */
export function getWamRenderSequencerProcessor(
  processorName: string,
  groupId: string,
  groupKey: string,
): void {
  const scope = globalThis as unknown as {
    AudioWorkletProcessor: new () => { port: MessagePort };
    currentFrame: number;
    registerProcessor(
      name: string,
      processor: new (options: AudioWorkletNodeOptions) => unknown,
    ): void;
    sampleRate: number;
    __gridlineRenderMidiTargets?: ReadonlyMap<string, RenderMidiTarget>;
    __gridlineRenderPlaylistTargets?: ReadonlyMap<string, RenderPlaylistTarget>;
    __gridlineRenderSampleTargets?: ReadonlyMap<string, RenderSampleTarget>;
    webAudioModules: {
      getGroup(id: string, key: string): { processors: ReadonlyMap<string, RenderMidiTarget> };
    };
  };
  const MAX_EVENTS_PER_QUANTUM = 4096;

  class GridlineRenderMidiSequencer extends scope.AudioWorkletProcessor {
    private cycleBaseFrame = 0;
    private cycleDurationFrames = 0;
    private cursor = 0;
    private data1 = new Uint32Array(0);
    private data2 = new Uint8Array(0);
    private destroyed = false;
    private eventCount = 0;
    private eventEndFrames = new Float64Array(0);
    private eventFrames = new Float64Array(0);
    private eventSourceOffsets = new Float64Array(0);
    private initialContinuationData1 = new Uint32Array(0);
    private initialContinuationData2 = new Uint8Array(0);
    private initialContinuationCount = 0;
    private initialContinuationEndFrames = new Float64Array(0);
    private initialContinuationSourceOffsets = new Float64Array(0);
    private initialContinuationPending = false;
    private initialContinuationTargets = new Uint32Array(0);
    private playing = false;
    private repeatCycle = false;
    private reportedOverflow = false;
    private startFrame = 0;
    private targetIndices = new Uint32Array(0);
    private targetKinds = new Uint8Array(0);
    private targets: Array<RenderTarget | undefined> = [];
    private readonly telemetryEnabled: boolean;
    private nextTelemetryFrame = 0;
    private totalScheduledEvents = 0;

    constructor(options: AudioWorkletNodeOptions = {}) {
      super();
      this.telemetryEnabled = options.processorOptions?.telemetryEnabled === true;
      this.port.onmessage = (event: MessageEvent<SequencerMessage>) => {
        const message = event.data;
        if (message.type === "configure") this.configure(message);
        else if (message.type === "pause") {
          this.pauseTargets(scope.currentFrame);
          this.port.postMessage({ requestId: message.requestId, type: "paused" });
        } else if (message.type === "stop") {
          this.stopTargets(scope.currentFrame);
          this.port.postMessage({ requestId: message.requestId, type: "stopped" });
        } else if (message.type === "destroy") {
          this.stopTargets(scope.currentFrame);
          this.destroyed = true;
        }
      };
    }

    private configure(message: ConfigureMessage): void {
      this.stopTargets(scope.currentFrame);
      const group = scope.webAudioModules.getGroup(groupId, groupKey);
      this.targetKinds = message.targetKinds;
      this.targets = message.targetInstanceIds.map((id, index) =>
        message.targetKinds[index] === 0
          ? (group.processors.get(id) ?? scope.__gridlineRenderMidiTargets?.get(id))
          : message.targetKinds[index] === 3
            ? scope.__gridlineRenderPlaylistTargets?.get(id)
            : scope.__gridlineRenderSampleTargets?.get(id),
      );
      if (this.targets.some((target) => target === undefined)) {
        this.port.postMessage({ code: "target-unavailable", type: "diagnostic" });
      }
      this.cycleDurationFrames = message.cycleDurationFrames;
      this.data1 = message.data1;
      this.data2 = message.data2;
      this.eventCount = message.eventCount;
      this.eventEndFrames = message.eventEndFrames;
      this.eventFrames = message.eventFrames;
      this.eventSourceOffsets = message.eventSourceOffsets;
      this.initialContinuationData1 = message.initialContinuationData1;
      this.initialContinuationData2 = message.initialContinuationData2;
      this.initialContinuationCount = message.initialContinuationCount;
      this.initialContinuationEndFrames = message.initialContinuationEndFrames;
      this.initialContinuationSourceOffsets = message.initialContinuationSourceOffsets;
      this.initialContinuationTargets = message.initialContinuationTargets;
      this.startFrame = message.startFrame;
      this.targetIndices = message.targetIndices;
      this.cycleBaseFrame = message.startFrame - message.initialCycleOffsetFrames;
      this.cursor = this.lowerBound(message.initialCycleOffsetFrames);
      this.initialContinuationPending = this.initialContinuationCount > 0;
      this.reportedOverflow = false;
      this.repeatCycle = message.repeatCycle;
      this.totalScheduledEvents = 0;
      this.nextTelemetryFrame = scope.currentFrame + scope.sampleRate;
      this.playing = true;
      this.port.postMessage({
        availableTargetCount: this.targets.filter((target) => target !== undefined).length,
        requestId: message.requestId,
        type: "configured",
      });
    }

    private lowerBound(frame: number): number {
      let low = 0;
      let high = this.eventCount;
      while (low < high) {
        const middle = (low + high) >>> 1;
        if (this.eventFrames[middle] < frame) low = middle + 1;
        else high = middle;
      }
      return low;
    }

    private emitMidi(
      targetIndex: number,
      frame: number,
      status: number,
      data1: number,
      data2: number,
      noteId = 0,
    ): void {
      const target = this.targets[targetIndex];
      if (!target || !("_scheduleGridlineMidi" in target)) return;
      if (target._scheduleGridlineMidi(frame, status, data1, data2, noteId)) {
        this.totalScheduledEvents += 1;
        return;
      }
      if (!this.reportedOverflow) {
        this.reportedOverflow = true;
        this.port.postMessage({ code: "event-overflow", type: "diagnostic" });
      }
    }

    private emitSample(
      targetIndex: number,
      frame: number,
      endFrame: number,
      data1: number,
      data2: number,
      noteId: number,
    ): void {
      const target = this.targets[targetIndex];
      if (!target || !("_scheduleGridlineSample" in target)) return;
      if (
        target._scheduleGridlineSample(
          frame,
          endFrame,
          this.targetKinds[targetIndex],
          data1,
          data2,
          noteId,
        )
      ) {
        this.totalScheduledEvents += 1;
        return;
      }
      if (!this.reportedOverflow) {
        this.reportedOverflow = true;
        this.port.postMessage({ code: "event-overflow", type: "diagnostic" });
      }
    }

    private emitEvent(
      targetIndex: number,
      frame: number,
      endFrame: number,
      data1: number,
      data2: number,
      noteId: number,
      sourceOffset: number,
    ): void {
      if (this.targetKinds[targetIndex] === 0) {
        this.emitMidi(targetIndex, frame, 0x90, data1, data2, noteId);
        this.emitMidi(targetIndex, endFrame, 0x80, data1, 0, noteId);
      } else if (this.targetKinds[targetIndex] === 3) {
        const target = this.targets[targetIndex];
        if (!target || !("_scheduleGridlinePlaylist" in target)) return;
        if (target._scheduleGridlinePlaylist(frame, endFrame, data1, sourceOffset, noteId)) {
          this.totalScheduledEvents += 1;
        } else if (!this.reportedOverflow) {
          this.reportedOverflow = true;
          this.port.postMessage({ code: "event-overflow", type: "diagnostic" });
        }
      } else {
        this.emitSample(targetIndex, frame, endFrame, data1, data2, noteId);
      }
    }

    private clearTarget(targetIndex: number, frame: number): void {
      const target = this.targets[targetIndex];
      if (!target) return;
      if (this.targetKinds[targetIndex] === 0 && "_clearGridlineMidi" in target) {
        target._clearGridlineMidi();
        target._scheduleGridlineMidi(frame, 0xb0, 123, 0, 0);
      } else if ("_clearGridlineSample" in target) {
        target._clearGridlineSample();
      } else if ("_clearGridlinePlaylist" in target) {
        target._clearGridlinePlaylist();
      }
    }

    private releaseTarget(targetIndex: number, frame: number): void {
      const target = this.targets[targetIndex];
      if (!target) return;
      if (this.targetKinds[targetIndex] === 0 && "_scheduleGridlineMidi" in target) {
        if (target._releaseGridlineMidi) target._releaseGridlineMidi(frame);
        else {
          target._clearGridlineMidi();
          target._scheduleGridlineMidi(frame, 0xb0, 123, 0, 0);
        }
      } else if ("_clearGridlineSample" in target) {
        target._clearGridlineSample();
      } else if ("_clearGridlinePlaylist" in target) {
        target._clearGridlinePlaylist();
      }
    }

    private scheduleBoundaryClear(targetIndex: number, frame: number): void {
      const target = this.targets[targetIndex];
      if (!target) return;
      if (this.targetKinds[targetIndex] === 0 && "_scheduleGridlineMidi" in target) {
        target._scheduleGridlineMidi(frame, 0xb0, 123, 0, 0);
      } else if ("_scheduleGridlineSample" in target) {
        target._scheduleGridlineSample(frame, frame, 0, 0, 0, 0);
      } else if ("_scheduleGridlinePlaylistClear" in target) {
        target._scheduleGridlinePlaylistClear(frame);
      }
    }

    private stopTargets(frame: number): void {
      this.playing = false;
      for (let targetIndex = 0; targetIndex < this.targets.length; targetIndex += 1) {
        this.clearTarget(targetIndex, frame);
      }
      this.initialContinuationPending = false;
    }

    private pauseTargets(frame: number): void {
      this.playing = false;
      for (let targetIndex = 0; targetIndex < this.targets.length; targetIndex += 1) {
        this.releaseTarget(targetIndex, frame);
      }
      this.initialContinuationPending = false;
    }

    process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
      const output = outputs[0]?.[0];
      output?.fill(0);
      if (this.destroyed) return false;
      if (!this.playing || this.cycleDurationFrames <= 0) return true;
      const quantumFrames = output?.length ?? 128;
      const scheduleStart = scope.currentFrame + quantumFrames;
      const scheduleEnd = scheduleStart + quantumFrames;
      let emitted = 0;
      if (this.initialContinuationPending && this.startFrame < scheduleEnd) {
        const continuationFrame = Math.max(this.startFrame, scheduleStart);
        for (let index = 0; index < this.initialContinuationCount; index += 1) {
          const endFrame = this.cycleBaseFrame + this.initialContinuationEndFrames[index];
          if (endFrame <= continuationFrame) continue;
          const noteId = this.eventCount + index + 1;
          this.emitEvent(
            this.initialContinuationTargets[index],
            continuationFrame,
            endFrame,
            this.initialContinuationData1[index],
            this.initialContinuationData2[index],
            noteId,
            this.initialContinuationSourceOffsets[index],
          );
          emitted += 1;
        }
        this.initialContinuationPending = false;
      }
      while (emitted < MAX_EVENTS_PER_QUANTUM) {
        if (this.cursor >= this.eventCount) {
          const boundaryFrame = this.cycleBaseFrame + this.cycleDurationFrames;
          if (boundaryFrame >= scheduleEnd) break;
          for (let targetIndex = 0; targetIndex < this.targets.length; targetIndex += 1) {
            this.scheduleBoundaryClear(targetIndex, Math.max(boundaryFrame, scheduleStart));
            emitted += 1;
          }
          if (!this.repeatCycle) {
            this.playing = false;
            break;
          }
          this.cursor = 0;
          this.cycleBaseFrame += this.cycleDurationFrames;
          if (emitted >= MAX_EVENTS_PER_QUANTUM) break;
        }
        const eventFrame = this.cycleBaseFrame + this.eventFrames[this.cursor];
        if (eventFrame >= scheduleEnd) break;
        if (eventFrame >= this.startFrame) {
          const noteId = this.cursor + 1;
          this.emitEvent(
            this.targetIndices[this.cursor],
            Math.max(eventFrame, scheduleStart),
            this.cycleBaseFrame + this.eventEndFrames[this.cursor],
            this.data1[this.cursor],
            this.data2[this.cursor],
            noteId,
            this.eventSourceOffsets[this.cursor],
          );
          emitted += 1;
        }
        this.cursor += 1;
      }
      if (emitted >= MAX_EVENTS_PER_QUANTUM) {
        this.stopTargets(scheduleStart);
        if (!this.reportedOverflow) {
          this.reportedOverflow = true;
          this.port.postMessage({ code: "event-overflow", type: "diagnostic" });
        }
      }
      if (this.telemetryEnabled && scope.currentFrame >= this.nextTelemetryFrame) {
        this.nextTelemetryFrame = scope.currentFrame + scope.sampleRate;
        this.port.postMessage({
          scheduledEvents: this.totalScheduledEvents,
          type: "telemetry",
        });
      }
      return true;
    }
  }

  scope.registerProcessor(processorName, GridlineRenderMidiSequencer);
}

export function wamHostGroupFor(
  context: BaseAudioContext,
): Promise<readonly [groupId: string, groupKey: string]> {
  let group = hostGroups.get(context);
  if (!group) {
    group = import("@webaudiomodules/sdk").then(({ initializeWamHost }) =>
      initializeWamHost(context),
    );
    hostGroups.set(context, group);
  }
  return group;
}

async function loadSequencerModule(
  context: BaseAudioContext,
  groupId: string,
  groupKey: string,
): Promise<void> {
  let loading = moduleLoads.get(context);
  if (!loading) {
    loading = import("@webaudiomodules/sdk").then(({ addFunctionModule }) =>
      addFunctionModule(
        context.audioWorklet,
        getWamRenderSequencerProcessor,
        PROCESSOR_NAME,
        groupId,
        groupKey,
      ),
    );
    moduleLoads.set(context, loading);
  }
  return loading;
}

export class WamRenderSequencer {
  readonly diagnostics: SequencerDiagnostic[] = [];
  private destroyed = false;
  private nextRequestId = 1;
  private readonly pendingConfigurations = new Map<
    number,
    { resolve: (availableTargetCount: number) => void; timeout: ReturnType<typeof setTimeout> }
  >();
  private readonly pendingHalts = new Map<
    number,
    { resolve: () => void; timeout: ReturnType<typeof setTimeout> }
  >();

  private constructor(private readonly node: AudioWorkletNode) {
    node.port.onmessage = (event: MessageEvent) => {
      const message = event.data as {
        code?: SequencerDiagnostic;
        availableTargetCount?: number;
        requestId?: number;
        scheduledEvents?: number;
        type?: string;
      };
      if (message.type === "diagnostic" && message.code) this.diagnostics.push(message.code);
      if (message.type === "telemetry") {
        const metrics = (
          window as typeof window & {
            __gridlinePerformanceMetrics?: { renderSequencerScheduledEvents?: number };
          }
        ).__gridlinePerformanceMetrics;
        if (metrics && typeof message.scheduledEvents === "number") {
          metrics.renderSequencerScheduledEvents = message.scheduledEvents;
        }
      }
      if (message.type === "configured" && typeof message.availableTargetCount === "number") {
        const metrics = (
          window as typeof window & {
            __gridlinePerformanceMetrics?: { renderSequencerAvailableTargets?: number };
          }
        ).__gridlinePerformanceMetrics;
        if (metrics) metrics.renderSequencerAvailableTargets = message.availableTargetCount;
        if (message.requestId !== undefined) {
          const pending = this.pendingConfigurations.get(message.requestId);
          if (pending) {
            clearTimeout(pending.timeout);
            pending.resolve(message.availableTargetCount);
          }
          this.pendingConfigurations.delete(message.requestId);
        }
      }
      if (
        (message.type === "paused" || message.type === "stopped") &&
        message.requestId !== undefined
      ) {
        const metrics = (
          window as typeof window & {
            __gridlinePerformanceMetrics?: {
              renderSequencerPauses?: number;
              renderSequencerPlaying?: boolean;
              renderSequencerStops?: number;
            };
          }
        ).__gridlinePerformanceMetrics;
        if (metrics) {
          metrics.renderSequencerPlaying = false;
          if (message.type === "paused") {
            metrics.renderSequencerPauses = (metrics.renderSequencerPauses ?? 0) + 1;
          } else {
            metrics.renderSequencerStops = (metrics.renderSequencerStops ?? 0) + 1;
          }
        }
        const pending = this.pendingHalts.get(message.requestId);
        if (pending) {
          clearTimeout(pending.timeout);
          pending.resolve();
        }
        this.pendingHalts.delete(message.requestId);
      }
    };
  }

  static async create(context: AudioContext): Promise<WamRenderSequencer> {
    const [groupId, groupKey] = await wamHostGroupFor(context);
    await loadSequencerModule(context, groupId, groupKey);
    const node = new AudioWorkletNode(context, PROCESSOR_NAME, {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      processorOptions: {
        telemetryEnabled: typeof window !== "undefined" && "__gridlinePerformanceMetrics" in window,
      },
    });
    node.connect(context.destination);
    return new WamRenderSequencer(node);
  }

  configure(plan: WamSequencerPlan, startTime: number, sampleRate: number): Promise<number> {
    if (this.destroyed) return Promise.resolve(-1);
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;
    const metrics = (
      window as typeof window & {
        __gridlinePerformanceMetrics?: {
          renderSequencerPlaying?: boolean;
          renderSequencerScheduledEvents?: number;
        };
      }
    ).__gridlinePerformanceMetrics;
    if (metrics) {
      metrics.renderSequencerPlaying = true;
      metrics.renderSequencerScheduledEvents = 0;
    }
    const message: ConfigureMessage = {
      ...plan,
      requestId,
      startFrame: Math.max(0, Math.round(startTime * sampleRate)),
      type: "configure",
    };
    return new Promise<number>((resolve) => {
      const timeout = setTimeout(() => {
        this.pendingConfigurations.delete(requestId);
        resolve(-1);
      }, 500);
      this.pendingConfigurations.set(requestId, { resolve, timeout });
      this.node.port.postMessage(message, [
        plan.data1.buffer,
        plan.data2.buffer,
        plan.eventEndFrames.buffer,
        plan.eventFrames.buffer,
        plan.eventSourceOffsets.buffer,
        plan.initialContinuationData1.buffer,
        plan.initialContinuationData2.buffer,
        plan.initialContinuationEndFrames.buffer,
        plan.initialContinuationSourceOffsets.buffer,
        plan.initialContinuationTargets.buffer,
        plan.targetIndices.buffer,
        plan.targetKinds.buffer,
      ]);
    });
  }

  stop(): Promise<void> {
    return this.halt("stop");
  }

  pause(): Promise<void> {
    return this.halt("pause");
  }

  private halt(type: "pause" | "stop"): Promise<void> {
    if (this.destroyed) return Promise.resolve();
    for (const [requestId, pending] of this.pendingConfigurations) {
      clearTimeout(pending.timeout);
      pending.resolve(-1);
      this.pendingConfigurations.delete(requestId);
    }
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;
    return new Promise<void>((resolve) => {
      const timeout = setTimeout(() => {
        this.pendingHalts.delete(requestId);
        resolve();
      }, 500);
      this.pendingHalts.set(requestId, { resolve, timeout });
      const message =
        type === "pause"
          ? ({ requestId, type } satisfies PauseMessage)
          : ({ requestId, type } satisfies StopMessage);
      this.node.port.postMessage(message);
    });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.node.port.postMessage({ type: "destroy" } satisfies DestroyMessage);
    this.node.port.close();
    this.node.disconnect();
    for (const pending of this.pendingConfigurations.values()) {
      clearTimeout(pending.timeout);
      pending.resolve(-1);
    }
    this.pendingConfigurations.clear();
    for (const pending of this.pendingHalts.values()) {
      clearTimeout(pending.timeout);
      pending.resolve();
    }
    this.pendingHalts.clear();
  }
}
