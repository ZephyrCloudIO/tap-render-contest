import {
  WEBLER_PARAMETER_INDEX,
  WEBLER_PARAMETERS,
  type WeblerParameterId,
} from "../../contract/src/generated";
import { defaultWeblerState, normalizeWeblerState } from "./state";
import type {
  SerializedWeblerState,
  WeblerDiagnostic,
  WeblerInstrument,
  WeblerWorkletMessage,
} from "./types";

const workletLoads = new WeakMap<AudioContext, Promise<void>>();
const wasmLoads = new Map<string, Promise<ArrayBuffer>>();
let nextWeblerInstanceId = 1;

function createWeblerInstanceId(): string {
  const instanceId = `gridline-webler-${nextWeblerInstanceId}`;
  nextWeblerInstanceId += 1;
  return instanceId;
}

function loadWorklet(context: AudioContext): Promise<void> {
  const existing = workletLoads.get(context);
  if (existing) return existing;
  const loading = context.audioWorklet.addModule(
    new URL("./assets/webler-processor.js", import.meta.url),
  );
  workletLoads.set(context, loading);
  return loading;
}

function loadWasm(): Promise<ArrayBuffer> {
  const url = new URL("./assets/webler-core.wasm", import.meta.url).href;
  const existing = wasmLoads.get(url);
  if (existing) return existing;
  const loading = fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`Webler WASM request failed (${response.status}).`);
      return response.arrayBuffer();
    })
    .catch((error) => {
      wasmLoads.delete(url);
      throw error;
    });
  wasmLoads.set(url, loading);
  return loading;
}

class BrowserWeblerInstrument implements WeblerInstrument {
  readonly instanceId: string;
  readonly output: AudioNode;
  readonly ready: Promise<void>;
  onDiagnostic?: (diagnostic: WeblerDiagnostic) => void;
  private state = defaultWeblerState();
  private destroyed = false;
  private resolveReady!: () => void;
  private rejectReady!: (reason: Error) => void;
  private readonly noteIds = new Map<string, number>();
  private nextNoteId = 1;
  private nextClearRequestId = 1;
  private clearSequence = Promise.resolve();
  private readonly clearResolvers = new Map<number, () => void>();

  constructor(
    private readonly context: AudioContext,
    private readonly node: AudioWorkletNode,
    instanceId: string,
  ) {
    this.instanceId = instanceId;
    this.output = node;
    this.ready = new Promise<void>((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    node.port.onmessage = (event: MessageEvent) => {
      const message = event.data as {
        type?: string;
        requestId?: number;
        diagnostic?: WeblerDiagnostic;
        message?: string;
      };
      if (message.type === "ready") this.resolveReady();
      if (message.type === "eventsCleared" && message.requestId !== undefined) {
        const resolve = this.clearResolvers.get(message.requestId);
        this.clearResolvers.delete(message.requestId);
        resolve?.();
      }
      if (message.type === "diagnostic" && message.diagnostic)
        this.onDiagnostic?.(message.diagnostic);
      if (message.type === "initialization-failed") {
        const error = new Error(message.message ?? "Webler AudioWorklet initialization failed.");
        this.rejectReady(error);
        this.onDiagnostic?.({ code: "initialization-failed", message: error.message });
      }
    };
  }

  private post(message: WeblerWorkletMessage): void {
    if (!this.destroyed) this.node.port.postMessage(message);
  }

  noteOn(noteId: string, pitch: number, velocity: number, when: number): void {
    let numericNoteId = this.noteIds.get(noteId);
    if (numericNoteId === undefined) {
      numericNoteId = this.nextNoteId;
      this.nextNoteId = (this.nextNoteId + 1) >>> 0 || 1;
      this.noteIds.set(noteId, numericNoteId);
    }
    this.post({
      type: "noteOn",
      noteId: numericNoteId,
      pitch: Math.max(0, Math.min(127, Math.round(pitch))),
      velocity: Math.max(0, Math.min(1, velocity)),
      time: Math.max(0, when),
    });
  }

  noteOff(noteId: string, when: number): void {
    const numericNoteId = this.noteIds.get(noteId);
    if (numericNoteId === undefined) return;
    this.noteIds.delete(noteId);
    this.post({ type: "noteOff", noteId: numericNoteId, time: Math.max(0, when) });
  }

  setPortamento(startPitch: number, seconds: number, when: number): void {
    this.post({
      type: "portamento",
      startPitch: Math.max(0, Math.min(127, startPitch)),
      seconds: Math.max(0, Math.min(2, seconds)),
      time: Math.max(0, when),
    });
  }

  setParameter(id: WeblerParameterId, rawValue: number, when = this.context.currentTime): void {
    const index = WEBLER_PARAMETER_INDEX[id];
    const definition = WEBLER_PARAMETERS[index];
    if (!definition) return;
    const value = Number.isFinite(rawValue)
      ? Math.max(definition.min, Math.min(definition.max, rawValue))
      : definition.default;
    if (definition.persisted) this.state.parameters[id] = value;
    this.post({ type: "parameter", id, index, value, time: Math.max(0, when) });
  }

  setTransport(bpm: number, playing: boolean, beatPosition: number, when: number): void {
    this.post({
      type: "transport",
      bpm: Math.max(20, Math.min(400, Number.isFinite(bpm) ? bpm : 120)),
      playing,
      beatPosition: Number.isFinite(beatPosition) ? beatPosition : 0,
      time: Math.max(0, when),
    });
  }

  getState(): SerializedWeblerState {
    return structuredClone(this.state);
  }

  setState(input: SerializedWeblerState): void {
    this.state = normalizeWeblerState(input);
    const values: Array<[number, number]> = [];
    for (const [id, value] of Object.entries(this.state.parameters)) {
      const index = WEBLER_PARAMETER_INDEX[id as WeblerParameterId];
      if (index !== undefined) values.push([index, value]);
    }
    this.post({ type: "setState", values });
  }

  allNotesOff(when = this.context.currentTime): void {
    this.noteIds.clear();
    this.post({ type: "allNotesOff", time: Math.max(0, when) });
  }

  clearScheduledEvents(_when = this.context.currentTime): Promise<void> {
    this.noteIds.clear();
    if (this.destroyed) return Promise.resolve();
    const clear = this.clearSequence.then(() => {
      if (this.destroyed) return;
      return new Promise<void>((resolve) => {
        const requestId = this.nextClearRequestId;
        this.nextClearRequestId = (this.nextClearRequestId + 1) >>> 0 || 1;
        this.clearResolvers.set(requestId, resolve);
        this.post({ type: "clearEvents", requestId });
      });
    });
    this.clearSequence = clear.catch(() => undefined);
    return clear;
  }

  reset(): void {
    this.noteIds.clear();
    this.post({ type: "reset" });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.post({ type: "destroy" });
    this.destroyed = true;
    this.noteIds.clear();
    for (const resolve of this.clearResolvers.values()) resolve();
    this.clearResolvers.clear();
    this.node.port.close();
    this.node.disconnect();
  }
}

export async function createWeblerInstrument(context: AudioContext): Promise<WeblerInstrument> {
  const [, wasmBinary] = await Promise.all([loadWorklet(context), loadWasm()]);
  const instanceId = createWeblerInstanceId();
  const node = new AudioWorkletNode(context, "webler-processor", {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    channelCount: 2,
    channelCountMode: "explicit",
    processorOptions: { instanceId, wasmBinary },
  });
  return new BrowserWeblerInstrument(context, node, instanceId);
}
