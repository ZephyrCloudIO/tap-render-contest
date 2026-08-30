import { createWamAutomationEvent, notifyParameterValueSync } from "@tap-daw/vst-ui-kit";
import { initializeWamHost } from "@webaudiomodules/sdk";
import {
  clampFractureParameter,
  DEFAULT_FRACTURE_PARAMETERS,
  FRACTURE_STATE_SCHEMA_VERSION,
  type FractureParameterId,
  type FractureParameterValues,
  normalizeFractureParameters,
} from "../parameters";
import { FRACTURE_GUI_PARAMETER_EVENT, type FractureGuiParameterDetail } from "../wam/events";
import FractureWebAudioModule from "../wam/FractureWebAudioModule";

const hostGroups = new WeakMap<BaseAudioContext, Promise<string>>();

function hostGroupFor(context: BaseAudioContext): Promise<string> {
  let group = hostGroups.get(context);
  if (!group) {
    group = initializeWamHost(context).then(([id]) => id);
    hostGroups.set(context, group);
  }
  return group;
}

export interface FractureWamState {
  format: "gridline-plugin-state";
  pluginId: "audio.gridline.fracture";
  schemaVersion: number;
  parameters: FractureParameterValues;
}

export class FractureHostEffect {
  readonly input: AudioNode;
  readonly output: AudioNode;
  readonly parameters: FractureParameterValues;
  private gui: HTMLElement | null = null;
  private guiHandler: EventListener | null = null;
  private destroyed = false;

  private constructor(
    readonly module: FractureWebAudioModule,
    parameters: FractureParameterValues,
  ) {
    this.input = module.audioNode;
    this.output = module.audioNode;
    this.parameters = parameters;
  }

  static async create(
    context: AudioContext,
    initial: Partial<FractureParameterValues> = {},
  ): Promise<FractureHostEffect> {
    const parameters = normalizeFractureParameters({ ...DEFAULT_FRACTURE_PARAMETERS, ...initial });
    const module = new FractureWebAudioModule(await hostGroupFor(context), context);
    await module.initialize();
    const effect = new FractureHostEffect(module, parameters);
    await effect.setParameters(parameters);
    return effect;
  }

  setParameter(id: FractureParameterId, value: number): Promise<void> {
    if (this.destroyed) return Promise.resolve();
    const clamped = clampFractureParameter(id, value);
    this.parameters[id] = clamped;
    notifyParameterValueSync(this.gui, { [id]: clamped });
    return this.module.audioNode.setParameterValues({
      [id]: { id, value: clamped, normalized: false },
    });
  }

  scheduleParameter(id: FractureParameterId, value: number, time: number): void {
    this.module.audioNode.scheduleEvents(
      createWamAutomationEvent(id, clampFractureParameter(id, value), time),
    );
  }
  syncParameterDisplay(id: FractureParameterId, value: number): void {
    notifyParameterValueSync(this.gui, { [id]: clampFractureParameter(id, value) });
  }

  async setParameters(values: Partial<FractureParameterValues>): Promise<void> {
    if (this.destroyed) return;
    const parameters = normalizeFractureParameters({ ...this.parameters, ...values });
    Object.assign(this.parameters, parameters);
    notifyParameterValueSync(this.gui, parameters);
    await this.module.audioNode.setParameterValues(
      Object.fromEntries(
        Object.entries(parameters).map(([id, value]) => [id, { id, value, normalized: false }]),
      ),
    );
  }

  reset(): Promise<void> {
    return this.module.audioNode.reset();
  }

  getState(): FractureWamState {
    return {
      format: "gridline-plugin-state",
      pluginId: "audio.gridline.fracture",
      schemaVersion: FRACTURE_STATE_SCHEMA_VERSION,
      parameters: { ...this.parameters },
    };
  }

  async setState(state: FractureWamState): Promise<void> {
    if (
      state.schemaVersion === FRACTURE_STATE_SCHEMA_VERSION &&
      state.format === "gridline-plugin-state" &&
      state.pluginId === "audio.gridline.fracture"
    )
      await this.setParameters(state.parameters);
  }

  async createGui(
    onChange?: (id: FractureParameterId, value: number) => void,
  ): Promise<HTMLElement> {
    this.gui ??= await this.module.createGui();
    if (this.guiHandler)
      this.gui.removeEventListener(FRACTURE_GUI_PARAMETER_EVENT, this.guiHandler);
    this.guiHandler = onChange
      ? (event: Event) => {
          const { id, value } = (event as CustomEvent<FractureGuiParameterDetail>).detail;
          onChange(id, value);
        }
      : null;
    if (this.guiHandler) this.gui.addEventListener(FRACTURE_GUI_PARAMETER_EVENT, this.guiHandler);
    return this.gui;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.gui && this.guiHandler)
      this.gui.removeEventListener(FRACTURE_GUI_PARAMETER_EVENT, this.guiHandler);
    if (this.gui) this.module.destroyGui(this.gui);
    this.gui = null;
    this.guiHandler = null;
    this.module.audioNode.destroy();
  }
}
