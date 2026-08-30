import { addFunctionModule, WamNode } from "@webaudiomodules/sdk";
import type DelayWebAudioModule from "./DelayWebAudioModule";
import getDelayProcessor from "./getDelayProcessor";

const moduleLoads = new WeakMap<BaseAudioContext, Map<string, Promise<void>>>();

export class DelayWamNode extends WamNode {
  private nextResetId = 0;
  private readonly resetResolvers = new Map<number, () => void>();
  static async addModules(audioContext: BaseAudioContext, moduleId: string): Promise<void> {
    let loads = moduleLoads.get(audioContext);
    if (!loads) {
      loads = new Map();
      moduleLoads.set(audioContext, loads);
    }
    const existing = loads.get(moduleId);
    if (existing) return existing;
    const loading = WamNode.addModules(audioContext, moduleId)
      .then(() => addFunctionModule(audioContext.audioWorklet, getDelayProcessor, moduleId))
      .then(() => undefined)
      .catch((error: unknown) => {
        loads.delete(moduleId);
        throw error;
      });
    loads.set(moduleId, loading);
    return loading;
  }

  constructor(module: DelayWebAudioModule) {
    super(module, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 2,
      channelCountMode: "explicit",
    });
    this.port.addEventListener("message", (event: MessageEvent) => {
      const message = event.data as { type?: string; id?: number };
      if (message.type !== "gridline-delay-reset-complete" || message.id === undefined) return;
      this.resetResolvers.get(message.id)?.();
      this.resetResolvers.delete(message.id);
    });
    this.port.start();
  }

  setTempo(bpm: number): void {
    this.port.postMessage({ type: "gridline-delay-tempo", bpm });
  }

  reset(): Promise<void> {
    const id = ++this.nextResetId;
    return new Promise((resolve) => {
      this.resetResolvers.set(id, resolve);
      this.port.postMessage({ type: "gridline-delay-reset", id });
    });
  }
}
