import { addFunctionModule, WamNode } from "@webaudiomodules/sdk";
import { SIMPLE_SYNTH_WAM_PARAMETERS } from "../parameters";
import getSimpleSynthProcessor from "./getSimpleSynthProcessor";
import type SimpleSynthWebAudioModule from "./SimpleSynthWebAudioModule";

const moduleLoads = new WeakMap<BaseAudioContext, Map<string, Promise<void>>>();
export class SimpleSynthWamNode extends WamNode {
  static async addModules(context: BaseAudioContext, moduleId: string): Promise<void> {
    let loads = moduleLoads.get(context);
    if (!loads) {
      loads = new Map();
      moduleLoads.set(context, loads);
    }
    const existing = loads.get(moduleId);
    if (existing) return existing;
    const loading = WamNode.addModules(context, moduleId)
      .then(() =>
        addFunctionModule(
          context.audioWorklet,
          getSimpleSynthProcessor,
          moduleId,
          SIMPLE_SYNTH_WAM_PARAMETERS,
        ),
      )
      .then(() => undefined)
      .catch((error: unknown) => {
        loads?.delete(moduleId);
        throw error;
      });
    loads.set(moduleId, loading);
    return loading;
  }
  constructor(module: SimpleSynthWebAudioModule) {
    super(module, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
  }
}
