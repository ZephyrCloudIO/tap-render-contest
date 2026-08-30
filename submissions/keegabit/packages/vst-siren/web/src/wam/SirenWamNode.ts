import { addFunctionModule, WamNode } from "@webaudiomodules/sdk";
import type { SirenLfoShapes, SirenModulationRoute } from "../modulation/modulationTypes";
import { SIREN_WAM_PARAMETERS } from "../parameters";
import getSirenProcessor from "./getSirenProcessor";
import type SirenWebAudioModule from "./SirenWebAudioModule";

const moduleLoads = new WeakMap<BaseAudioContext, Map<string, Promise<void>>>();

interface LfoFallbackClock {
  phase: number;
  rate: number;
  mode: number;
  time: number;
  triggered: boolean;
}

interface ScheduledFallbackMidiEvent {
  time: number;
  bytes: readonly number[];
}

export class SirenWamNode extends WamNode {
  private modulationRoutes: readonly SirenModulationRoute[] = [];
  private modulationLfoShapes: SirenLfoShapes = [];
  readonly lfoPhases: Float32Array;
  private readonly lfoTelemetry: Float32Array;
  private readonly audioClock: BaseAudioContext;
  private readonly sharedPhaseTelemetry: boolean;
  private readonly fallbackPhases = new Float32Array(4);
  private readonly fallbackClocks: LfoFallbackClock[];
  private readonly fallbackNotes = new Set<number>();
  private readonly fallbackMidiEvents: ScheduledFallbackMidiEvent[] = [];
  private fallbackAudioActive = false;
  private clearRequestId = 0;
  private readonly clearResolvers = new Map<number, () => void>();

  static async addModules(audioContext: BaseAudioContext, moduleId: string): Promise<void> {
    let loads = moduleLoads.get(audioContext);
    if (!loads) {
      loads = new Map();
      moduleLoads.set(audioContext, loads);
    }
    const existing = loads.get(moduleId);
    if (existing) return existing;
    const loading = WamNode.addModules(audioContext, moduleId)
      .then(() =>
        addFunctionModule(
          audioContext.audioWorklet,
          getSirenProcessor,
          moduleId,
          SIREN_WAM_PARAMETERS,
        ),
      )
      .then(() => undefined)
      .catch((error: unknown) => {
        loads.delete(moduleId);
        throw error;
      });
    loads.set(moduleId, loading);
    return loading;
  }

  constructor(module: SirenWebAudioModule) {
    const sharedPhaseTelemetry = typeof SharedArrayBuffer !== "undefined";
    const phaseBuffer = sharedPhaseTelemetry
      ? new SharedArrayBuffer(Float32Array.BYTES_PER_ELEMENT * 5)
      : new ArrayBuffer(Float32Array.BYTES_PER_ELEMENT * 5);
    super(module, {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      processorOptions: { useSab: true, lfoPhaseBuffer: phaseBuffer },
    });
    this.lfoTelemetry = new Float32Array(phaseBuffer);
    this.lfoPhases = new Float32Array(phaseBuffer, 0, 4);
    this.audioClock = module.audioContext;
    this.sharedPhaseTelemetry = sharedPhaseTelemetry;
    this.fallbackClocks = Array.from({ length: 4 }, () => ({
      phase: 0,
      rate: 2,
      mode: 2,
      time: this.audioClock.currentTime,
      triggered: true,
    }));
    this.port.addEventListener("message", (event: MessageEvent) => {
      const message = event.data as { type?: string; active?: boolean; id?: number };
      if (message?.type === "siren-audio-active") {
        this.fallbackAudioActive = message.active === true;
      }
      if (message?.type === "siren-events-cleared" && message.id !== undefined) {
        this.clearResolvers.get(message.id)?.();
        this.clearResolvers.delete(message.id);
      }
    });
    this.port.start();
  }

  private advanceFallback(index: number, time: number): void {
    const clock = this.fallbackClocks[index];
    if (time <= clock.time) return;
    if (clock.triggered) {
      const next = clock.phase + (time - clock.time) * clock.rate;
      clock.phase = clock.mode === 1 ? Math.min(1, next) : next % 1;
    }
    clock.time = time;
    this.fallbackPhases[index] = clock.phase;
  }

  private applyFallbackMidiEvent(event: ScheduledFallbackMidiEvent): void {
    const command = event.bytes[0] & 0xf0;
    if (command === 0xb0 && event.bytes[1] >= 120) {
      this.fallbackNotes.clear();
      return;
    }
    const isNoteOn = command === 0x90 && event.bytes[2] > 0;
    const isNoteOff = command === 0x80 || (command === 0x90 && event.bytes[2] === 0);
    if (isNoteOn) {
      this.fallbackNotes.add(event.bytes[1]);
      for (let index = 0; index < this.fallbackClocks.length; index += 1) {
        const clock = this.fallbackClocks[index];
        if (clock.mode === 2) continue;
        this.advanceFallback(index, event.time);
        clock.phase = 0;
        clock.time = event.time;
        clock.triggered = true;
        this.fallbackPhases[index] = 0;
      }
      return;
    }

    if (!isNoteOff) return;
    this.fallbackNotes.delete(event.bytes[1]);
    if (this.fallbackNotes.size > 0) return;
    for (let index = 0; index < this.fallbackClocks.length; index += 1) {
      const clock = this.fallbackClocks[index];
      if (clock.mode === 2) continue;
      this.advanceFallback(index, event.time);
      clock.triggered = false;
    }
  }

  private flushFallbackMidiEvents(time: number): void {
    while (this.fallbackMidiEvents[0]?.time <= time) {
      const event = this.fallbackMidiEvents.shift();
      if (event) this.applyFallbackMidiEvent(event);
    }
  }

  readLfoPhases(): ArrayLike<number> {
    const time = this.audioClock.currentTime;
    this.flushFallbackMidiEvents(time);
    for (let index = 0; index < this.fallbackClocks.length; index += 1) {
      this.advanceFallback(index, time);
    }
    const processorAudioActive = this.sharedPhaseTelemetry && this.lfoTelemetry[4] > 0.5;
    return processorAudioActive ? this.lfoPhases : this.fallbackPhases;
  }

  readAudioActive(): boolean {
    this.flushFallbackMidiEvents(this.audioClock.currentTime);
    return (
      this.fallbackNotes.size > 0 ||
      this.fallbackAudioActive ||
      (this.sharedPhaseTelemetry && this.lfoTelemetry[4] > 0.5)
    );
  }

  setModulationState(routes: readonly SirenModulationRoute[], lfoShapes: SirenLfoShapes): void {
    this.modulationRoutes = routes.map((route) => ({ ...route }));
    this.modulationLfoShapes = lfoShapes.map((points) => points.map((point) => ({ ...point })));
    this.port.postMessage({
      type: "siren-modulation-state",
      routes: routes
        .filter(
          (route) => !route.bypassed && route.sourceId !== "none" && route.destinationId !== "none",
        )
        .slice(0, 16)
        .map((route) => ({
          sourceId: route.sourceId,
          destinationId: route.destinationId,
          bypassed: false,
          amount: route.amount,
          sourceCurve: route.sourceCurve,
          polarity: route.polarity,
          auxiliarySourceId: route.auxiliarySourceId,
          auxiliaryAmount: route.auxiliaryAmount,
          outputCurve: route.outputCurve,
        })),
      lfoShapes: lfoShapes.slice(0, 4).map((points) =>
        points.slice(0, 16).map((point) => ({
          x: point.x,
          y: point.y,
          curve: point.curve,
        })),
      ),
    });
  }

  getModulationState(): {
    routes: readonly SirenModulationRoute[];
    lfoShapes: SirenLfoShapes;
  } {
    return {
      routes: this.modulationRoutes.map((route) => ({ ...route })),
      lfoShapes: this.modulationLfoShapes.map((points) => points.map((point) => ({ ...point }))),
    };
  }

  override setParameterValues(
    ...args: Parameters<WamNode["setParameterValues"]>
  ): ReturnType<WamNode["setParameterValues"]> {
    const values = args[0] as Record<string, { value: number }>;
    const time = this.audioClock.currentTime;
    for (const [id, update] of Object.entries(values)) {
      const match = /^lfo_(\d+)_(rate|mode)$/.exec(id);
      if (!match) continue;
      const index = Number(match[1]) - 1;
      const clock = this.fallbackClocks[index];
      if (!clock) continue;
      this.advanceFallback(index, time);
      if (match[2] === "rate") clock.rate = Math.max(0.01, Math.min(20, update.value));
      else {
        clock.mode = Math.max(0, Math.min(2, Math.round(update.value)));
        if (clock.mode === 2) clock.triggered = true;
      }
    }
    return super.setParameterValues(...args);
  }

  override scheduleEvents(
    ...events: Parameters<WamNode["scheduleEvents"]>
  ): ReturnType<WamNode["scheduleEvents"]> {
    this.flushFallbackMidiEvents(this.audioClock.currentTime);
    for (const event of events as Array<{
      type: string;
      time: number;
      data?: { bytes?: readonly number[] };
    }>) {
      const bytes = event.data?.bytes;
      if (event.type !== "wam-midi" || !bytes) continue;
      this.fallbackMidiEvents.push({ time: event.time, bytes: [...bytes] });
    }
    this.fallbackMidiEvents.sort((a, b) => a.time - b.time);
    this.flushFallbackMidiEvents(this.audioClock.currentTime);
    return super.scheduleEvents(...events);
  }

  clearTransportEvents(): Promise<void> {
    this.fallbackMidiEvents.length = 0;
    super.clearEvents();
    const id = ++this.clearRequestId;
    const workletClear = new Promise<void>((resolve) => {
      this.clearResolvers.set(id, resolve);
      this.port.postMessage({ type: "siren-clear-events", id });
    });
    return workletClear;
  }
}
