import { addFunctionModule, WamNode } from "@webaudiomodules/sdk";
import { REVERB_PARAMETER_SPECS } from "../parameters";
import getReverbProcessor from "./getReverbProcessor";
import type ReverbWebAudioModule from "./ReverbWebAudioModule";

const moduleLoads = new WeakMap<BaseAudioContext, Map<string, Promise<void>>>();

export class ReverbWamNode extends WamNode {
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
      .then(() =>
        addFunctionModule(
          audioContext.audioWorklet,
          getReverbProcessor,
          moduleId,
          REVERB_PARAMETER_SPECS,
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

  constructor(module: ReverbWebAudioModule) {
    super(module, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 2,
      channelCountMode: "explicit",
      channelInterpretation: "speakers",
      processorOptions: { useSab: true },
    });
    this.port.addEventListener("message", (event: MessageEvent) => {
      const message = event.data as { type?: string; id?: number };
      if (message.type !== "gridline-reverb-reset-complete" || message.id === undefined) return;
      this.resetResolvers.get(message.id)?.();
      this.resetResolvers.delete(message.id);
    });
    this.port.start();
  }

  reset(): Promise<void> {
    const id = ++this.nextResetId;
    return new Promise((resolve) => {
      this.resetResolvers.set(id, resolve);
      this.port.postMessage({ type: "gridline-reverb-reset", id });
    });
  }
}
