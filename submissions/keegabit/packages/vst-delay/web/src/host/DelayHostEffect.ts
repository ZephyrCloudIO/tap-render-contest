import { createWamAutomationEvent, notifyParameterValueSync } from "@tap-daw/vst-ui-kit";
import { initializeWamHost } from "@webaudiomodules/sdk";
import {
  clampDelayParameter,
  DEFAULT_DELAY_PARAMETERS,
  DELAY_STATE_SCHEMA_VERSION,
  type DelayParameterId,
  type DelayParameterValues,
  normalizeDelayParameters,
  normalizeDelayTempo,
} from "../parameters";
import DelayWebAudioModule from "../wam/DelayWebAudioModule";
import { DELAY_GUI_PARAMETER_EVENT, type DelayGuiParameterDetail } from "../wam/events";

const hostGroups = new WeakMap<BaseAudioContext, Promise<string>>();

async function hostGroupFor(context: BaseAudioContext): Promise<string> {
  let group = hostGroups.get(context);
  if (!group) {
    group = initializeWamHost(context).then(([groupId]) => groupId);
    hostGroups.set(context, group);
  }
  return group;
}

export interface DelayWamState {
  format: "gridline-plugin-state";
  pluginId: "audio.gridline.delay";
  schemaVersion: number;
  parameters: DelayParameterValues;
  extension: { tempo: number };
}

interface LegacyDelayWamState {
  schemaVersion: number;
  parameters: Partial<DelayParameterValues>;
  tempo: number;
}

/** Host-facing WAM2 delay effect used by Gridline and standalone WAM hosts. */
export class DelayHostEffect {
  readonly module: DelayWebAudioModule;
  readonly input: AudioNode;
  readonly output: AudioNode;
  readonly parameters: DelayParameterValues;
  private gui: HTMLElement | null = null;
  private guiParameterHandler: EventListener | null = null;
  private tempo = 120;

  private constructor(module: DelayWebAudioModule, parameters: DelayParameterValues) {
    this.module = module;
    this.input = module.audioNode;
    this.output = module.audioNode;
    this.parameters = parameters;
  }

  static async create(
    context: AudioContext,
    initial: Partial<DelayParameterValues> = {},
  ): Promise<DelayHostEffect> {
    const parameters = normalizeDelayParameters({ ...DEFAULT_DELAY_PARAMETERS, ...initial });
    const groupId = await hostGroupFor(context);
    const module = new DelayWebAudioModule(groupId, context);
    await module.initialize();
    const effect = new DelayHostEffect(module, parameters);
    await effect.setParameters(parameters);
    return effect;
  }

  setTempo(bpm: number): void {
    this.tempo = normalizeDelayTempo(bpm);
    this.module.audioNode.setTempo(this.tempo);
  }

  reset(): Promise<void> {
    return this.module.audioNode.reset();
  }

  setParameter(id: DelayParameterId, value: number): Promise<void> {
    value = clampDelayParameter(id, value);
    this.parameters[id] = value;
    notifyParameterValueSync(this.gui, { [id]: value });
    return this.module.audioNode.setParameterValues({
      [id]: { id, value, normalized: false },
    });
  }

  scheduleParameter(id: DelayParameterId, value: number, time: number): void {
    this.module.audioNode.scheduleEvents(
      createWamAutomationEvent(id, clampDelayParameter(id, value), time),
    );
  }
  syncParameterDisplay(id: DelayParameterId, value: number): void {
    notifyParameterValueSync(this.gui, { [id]: clampDelayParameter(id, value) });
  }

  async setParameters(values: Partial<DelayParameterValues>): Promise<void> {
    const parameters = normalizeDelayParameters({ ...this.parameters, ...values });
    const updates = Object.fromEntries(
      Object.entries(parameters).map(([id, value]) => [id, { id, value, normalized: false }]),
    );
    Object.assign(this.parameters, parameters);
    notifyParameterValueSync(this.gui, parameters);
    await this.module.audioNode.setParameterValues(updates);
  }

  getState(): DelayWamState {
    return {
      format: "gridline-plugin-state",
      pluginId: "audio.gridline.delay",
      schemaVersion: DELAY_STATE_SCHEMA_VERSION,
      parameters: { ...this.parameters },
      extension: { tempo: this.tempo },
    };
  }

  async setState(state: DelayWamState | LegacyDelayWamState): Promise<void> {
    if (state.schemaVersion !== DELAY_STATE_SCHEMA_VERSION) return;
    if (
      "format" in state &&
      (state.format !== "gridline-plugin-state" || state.pluginId !== "audio.gridline.delay")
    )
      return;
    this.setTempo("extension" in state ? state.extension.tempo : state.tempo);
    await this.setParameters(normalizeDelayParameters(state.parameters));
  }

  async createGui(
    onParameterChange?: (id: DelayParameterId, value: number) => void,
  ): Promise<HTMLElement> {
    this.gui ??= await this.module.createGui();
    if (this.guiParameterHandler) {
      this.gui.removeEventListener(DELAY_GUI_PARAMETER_EVENT, this.guiParameterHandler);
    }
    this.guiParameterHandler = onParameterChange
      ? (event: Event) => {
          const { id, value } = (event as CustomEvent<DelayGuiParameterDetail>).detail;
          onParameterChange(id, value);
        }
      : null;
    if (this.guiParameterHandler) {
      this.gui.addEventListener(DELAY_GUI_PARAMETER_EVENT, this.guiParameterHandler);
    }
    return this.gui;
  }

  destroy(): void {
    if (this.gui && this.guiParameterHandler) {
      this.gui.removeEventListener(DELAY_GUI_PARAMETER_EVENT, this.guiParameterHandler);
    }
    if (this.gui) this.module.destroyGui(this.gui);
    this.gui = null;
    this.guiParameterHandler = null;
    this.module.audioNode.destroy();
  }
}
