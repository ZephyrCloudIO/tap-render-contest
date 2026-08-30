import { createWamAutomationEvent, notifyParameterValueSync } from "@tap-daw/vst-ui-kit";
import { initializeWamHost } from "@webaudiomodules/sdk";
import {
  clampLpParameter,
  DEFAULT_LP_PARAMETERS,
  LP_STATE_SCHEMA_VERSION,
  type LpParameterId,
  type LpParameterValues,
  normalizeLpParameters,
} from "../parameters";
import { LP_GUI_PARAMETER_EVENT, type LpGuiParameterDetail } from "../wam/events";
import LpWebAudioModule from "../wam/LpWebAudioModule";

const hostGroups = new WeakMap<BaseAudioContext, Promise<string>>();

async function hostGroupFor(context: BaseAudioContext): Promise<string> {
  let group = hostGroups.get(context);
  if (!group) {
    group = initializeWamHost(context).then(([groupId]) => groupId);
    hostGroups.set(context, group);
  }
  return group;
}

export interface LpWamState {
  format: "gridline-plugin-state";
  pluginId: "audio.gridline.lp";
  schemaVersion: number;
  parameters: LpParameterValues;
}

interface LegacyLpWamState {
  schemaVersion: number;
  parameters: Partial<LpParameterValues>;
}

/** Host-facing WAM2 low-pass effect used by Gridline and standalone WAM hosts. */
export class LpHostEffect {
  readonly module: LpWebAudioModule;
  readonly input: AudioNode;
  readonly output: AudioNode;
  readonly parameters: LpParameterValues;
  private gui: HTMLElement | null = null;
  private guiParameterHandler: EventListener | null = null;

  private constructor(module: LpWebAudioModule, parameters: LpParameterValues) {
    this.module = module;
    this.input = module.audioNode;
    this.output = module.audioNode;
    this.parameters = parameters;
  }

  static async create(
    context: AudioContext,
    initial: Partial<LpParameterValues> = {},
  ): Promise<LpHostEffect> {
    const parameters = normalizeLpParameters({ ...DEFAULT_LP_PARAMETERS, ...initial });
    const groupId = await hostGroupFor(context);
    const module = new LpWebAudioModule(groupId, context);
    await module.initialize();
    const effect = new LpHostEffect(module, parameters);
    await effect.setParameters(parameters);
    return effect;
  }

  setParameter(id: LpParameterId, value: number): Promise<void> {
    value = clampLpParameter(id, value);
    this.parameters[id] = value;
    notifyParameterValueSync(this.gui, { [id]: value });
    return this.module.audioNode.setParameterValues({
      [id]: { id, value, normalized: false },
    });
  }

  scheduleParameter(id: LpParameterId, value: number, time: number): void {
    this.module.audioNode.scheduleEvents(
      createWamAutomationEvent(id, clampLpParameter(id, value), time),
    );
  }
  syncParameterDisplay(id: LpParameterId, value: number): void {
    notifyParameterValueSync(this.gui, { [id]: clampLpParameter(id, value) });
  }

  async setParameters(values: Partial<LpParameterValues>): Promise<void> {
    const parameters = normalizeLpParameters({ ...this.parameters, ...values });
    const updates = Object.fromEntries(
      Object.entries(parameters).map(([id, value]) => [id, { id, value, normalized: false }]),
    );
    Object.assign(this.parameters, parameters);
    notifyParameterValueSync(this.gui, parameters);
    await this.module.audioNode.setParameterValues(updates);
  }

  reset(): Promise<void> {
    return this.module.audioNode.reset();
  }

  getState(): LpWamState {
    return {
      format: "gridline-plugin-state",
      pluginId: "audio.gridline.lp",
      schemaVersion: LP_STATE_SCHEMA_VERSION,
      parameters: { ...this.parameters },
    };
  }

  async setState(state: LpWamState | LegacyLpWamState): Promise<void> {
    if (state.schemaVersion !== LP_STATE_SCHEMA_VERSION) return;
    if (
      "format" in state &&
      (state.format !== "gridline-plugin-state" || state.pluginId !== "audio.gridline.lp")
    )
      return;
    await this.setParameters(normalizeLpParameters(state.parameters));
  }

  async createGui(
    onParameterChange?: (id: LpParameterId, value: number) => void,
  ): Promise<HTMLElement> {
    this.gui ??= await this.module.createGui();
    if (this.guiParameterHandler) {
      this.gui.removeEventListener(LP_GUI_PARAMETER_EVENT, this.guiParameterHandler);
    }
    this.guiParameterHandler = onParameterChange
      ? (event: Event) => {
          const { id, value } = (event as CustomEvent<LpGuiParameterDetail>).detail;
          onParameterChange(id, value);
        }
      : null;
    if (this.guiParameterHandler) {
      this.gui.addEventListener(LP_GUI_PARAMETER_EVENT, this.guiParameterHandler);
    }
    return this.gui;
  }

  destroy(): void {
    if (this.gui && this.guiParameterHandler) {
      this.gui.removeEventListener(LP_GUI_PARAMETER_EVENT, this.guiParameterHandler);
    }
    if (this.gui) this.module.destroyGui(this.gui);
    this.gui = null;
    this.guiParameterHandler = null;
    this.module.audioNode.destroy();
  }
}
