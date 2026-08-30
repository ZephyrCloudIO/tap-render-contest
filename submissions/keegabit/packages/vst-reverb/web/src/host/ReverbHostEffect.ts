import { createWamAutomationEvent, notifyParameterValueSync } from "@tap-daw/vst-ui-kit";
import { initializeWamHost } from "@webaudiomodules/sdk";
import {
  clampReverbParameter,
  normalizeReverbParameters,
  REVERB_DEFAULTS,
  REVERB_PARAMETER_SPECS,
  REVERB_STATE_VERSION,
  type ReverbParameterId,
} from "../parameters";
import { REVERB_GUI_PARAMETER_EVENT, type ReverbGuiParameterDetail } from "../wam/events";
import ReverbWebAudioModule from "../wam/ReverbWebAudioModule";

export interface ReverbWamState {
  format: "gridline-plugin-state";
  pluginId: "audio.gridline.reverb";
  schemaVersion: number;
  parameters: Record<ReverbParameterId, number>;
}

interface LegacyReverbWamState {
  schemaVersion: number;
  parameters: Partial<Record<ReverbParameterId, number>>;
}

const hostGroups = new WeakMap<BaseAudioContext, Promise<string>>();

async function hostGroupFor(context: BaseAudioContext): Promise<string> {
  let group = hostGroups.get(context);
  if (!group) {
    group = initializeWamHost(context).then(([groupId]) => groupId);
    hostGroups.set(context, group);
  }
  return group;
}

/** Gridline-facing WAM2 effect instance. Its AudioWorkletNode is both insert input and output. */
export class ReverbHostEffect {
  readonly module: ReverbWebAudioModule;
  readonly input: AudioNode;
  readonly output: AudioNode;
  private gui: HTMLElement | null = null;
  private guiParameterHandler: EventListener | null = null;
  readonly parameters: Record<ReverbParameterId, number>;

  private constructor(module: ReverbWebAudioModule, parameters: Record<ReverbParameterId, number>) {
    this.module = module;
    this.input = module.audioNode;
    this.output = module.audioNode;
    this.parameters = parameters;
  }

  static async create(
    context: AudioContext,
    initial: Partial<Record<ReverbParameterId, number>> = {},
  ): Promise<ReverbHostEffect> {
    const parameters = normalizeReverbParameters({ ...REVERB_DEFAULTS, ...initial });
    const groupId = await hostGroupFor(context);
    const module = new ReverbWebAudioModule(groupId, context);
    await module.initialize();
    const effect = new ReverbHostEffect(module, parameters);
    effect.setParameters(parameters, parameters.tempo_bpm ?? 120);
    return effect;
  }

  setParameters(values: Record<string, number>, bpm: number): void {
    const parameters = normalizeReverbParameters({ ...this.parameters, ...values, tempo_bpm: bpm });
    const updates: Record<string, { id: string; value: number; normalized: false }> = {};
    for (const spec of REVERB_PARAMETER_SPECS) {
      const value = parameters[spec.id];
      this.parameters[spec.id] = value;
      updates[spec.id] = { id: spec.id, value, normalized: false };
    }
    notifyParameterValueSync(this.gui, parameters);
    void this.module.audioNode.setParameterValues(updates);
  }

  setParameter(id: ReverbParameterId, value: number): void {
    value = clampReverbParameter(id, value);
    this.parameters[id] = value;
    notifyParameterValueSync(this.gui, { [id]: value });
    void this.module.audioNode.setParameterValues({ [id]: { id, value, normalized: false } });
  }

  scheduleParameter(id: ReverbParameterId, value: number, time: number): void {
    this.module.audioNode.scheduleEvents(
      createWamAutomationEvent(id, clampReverbParameter(id, value), time),
    );
  }
  syncParameterDisplay(id: ReverbParameterId, value: number): void {
    notifyParameterValueSync(this.gui, { [id]: clampReverbParameter(id, value) });
  }

  getState(): ReverbWamState {
    return {
      format: "gridline-plugin-state",
      pluginId: "audio.gridline.reverb",
      schemaVersion: REVERB_STATE_VERSION,
      parameters: { ...this.parameters },
    };
  }

  async setState(state: ReverbWamState | LegacyReverbWamState): Promise<void> {
    if (state.schemaVersion !== REVERB_STATE_VERSION) return;
    if (
      "format" in state &&
      (state.format !== "gridline-plugin-state" || state.pluginId !== "audio.gridline.reverb")
    )
      return;
    const parameters = normalizeReverbParameters(state.parameters);
    this.setParameters(parameters, parameters.tempo_bpm);
  }

  disconnect(): void {
    this.output.disconnect();
  }

  reset(): Promise<void> {
    return this.module.audioNode.reset();
  }

  async createGui(
    onParameterChange?: (id: ReverbParameterId, value: number) => void,
  ): Promise<HTMLElement> {
    this.gui ??= await this.module.createGui();
    if (this.guiParameterHandler) {
      this.gui.removeEventListener(REVERB_GUI_PARAMETER_EVENT, this.guiParameterHandler);
    }
    this.guiParameterHandler = onParameterChange
      ? (event: Event) => {
          const { id, value } = (event as CustomEvent<ReverbGuiParameterDetail>).detail;
          onParameterChange(id, value);
        }
      : null;
    if (this.guiParameterHandler) {
      this.gui.addEventListener(REVERB_GUI_PARAMETER_EVENT, this.guiParameterHandler);
    }
    return this.gui;
  }

  destroy(): void {
    if (this.gui && this.guiParameterHandler) {
      this.gui.removeEventListener(REVERB_GUI_PARAMETER_EVENT, this.guiParameterHandler);
    }
    if (this.gui) this.module.destroyGui(this.gui);
    this.gui = null;
    this.guiParameterHandler = null;
    this.module.audioNode.destroy();
  }
}
