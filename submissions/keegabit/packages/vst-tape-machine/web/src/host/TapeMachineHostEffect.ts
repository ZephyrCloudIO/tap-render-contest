import { createWamAutomationEvent, notifyParameterValueSync } from "@tap-daw/vst-ui-kit";
import { initializeWamHost } from "@webaudiomodules/sdk";
import {
  clampTapeMachineParameter,
  DEFAULT_TAPE_MACHINE_PARAMETERS,
  normalizeTapeMachineParameters,
  TAPE_MACHINE_STATE_SCHEMA_VERSION,
  type TapeMachineParameterId,
  type TapeMachineParameterValues,
} from "../parameters";
import {
  TAPE_MACHINE_GUI_PARAMETER_EVENT,
  type TapeMachineGuiParameterDetail,
} from "../wam/events";
import TapeMachineWebAudioModule from "../wam/TapeMachineWebAudioModule";

const hostGroups = new WeakMap<BaseAudioContext, Promise<string>>();
function hostGroupFor(context: BaseAudioContext): Promise<string> {
  let group = hostGroups.get(context);
  if (!group) {
    group = initializeWamHost(context).then(([id]) => id);
    hostGroups.set(context, group);
  }
  return group;
}
export interface TapeMachineWamState {
  format: "gridline-plugin-state";
  pluginId: "audio.gridline.tape-machine";
  schemaVersion: number;
  parameters: TapeMachineParameterValues;
}
export class TapeMachineHostEffect {
  readonly input: AudioNode;
  readonly output: AudioNode;
  readonly parameters: TapeMachineParameterValues;
  private gui: HTMLElement | null = null;
  private guiHandler: EventListener | null = null;
  private constructor(
    readonly module: TapeMachineWebAudioModule,
    parameters: TapeMachineParameterValues,
  ) {
    this.input = module.audioNode;
    this.output = module.audioNode;
    this.parameters = parameters;
  }
  static async create(
    context: AudioContext,
    initial: Partial<TapeMachineParameterValues> = {},
  ): Promise<TapeMachineHostEffect> {
    const parameters = normalizeTapeMachineParameters({
      ...DEFAULT_TAPE_MACHINE_PARAMETERS,
      ...initial,
    });
    const module = new TapeMachineWebAudioModule(await hostGroupFor(context), context);
    await module.initialize();
    const effect = new TapeMachineHostEffect(module, parameters);
    await effect.setParameters(parameters);
    return effect;
  }
  setParameter(id: TapeMachineParameterId, value: number): Promise<void> {
    value = clampTapeMachineParameter(id, value);
    this.parameters[id] = value;
    notifyParameterValueSync(this.gui, { [id]: value });
    return this.module.audioNode.setParameterValues({ [id]: { id, value, normalized: false } });
  }
  scheduleParameter(id: TapeMachineParameterId, value: number, time: number): void {
    this.module.audioNode.scheduleEvents(
      createWamAutomationEvent(id, clampTapeMachineParameter(id, value), time),
    );
  }
  syncParameterDisplay(id: TapeMachineParameterId, value: number): void {
    notifyParameterValueSync(this.gui, { [id]: clampTapeMachineParameter(id, value) });
  }
  async setParameters(values: Partial<TapeMachineParameterValues>): Promise<void> {
    const parameters = normalizeTapeMachineParameters({ ...this.parameters, ...values });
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
  getState(): TapeMachineWamState {
    return {
      format: "gridline-plugin-state",
      pluginId: "audio.gridline.tape-machine",
      schemaVersion: TAPE_MACHINE_STATE_SCHEMA_VERSION,
      parameters: { ...this.parameters },
    };
  }
  async setState(state: TapeMachineWamState): Promise<void> {
    if (
      state.schemaVersion === TAPE_MACHINE_STATE_SCHEMA_VERSION &&
      state.format === "gridline-plugin-state" &&
      state.pluginId === "audio.gridline.tape-machine"
    )
      await this.setParameters(state.parameters);
  }
  async createGui(
    onChange?: (id: TapeMachineParameterId, value: number) => void,
  ): Promise<HTMLElement> {
    this.gui ??= await this.module.createGui();
    if (this.guiHandler)
      this.gui.removeEventListener(TAPE_MACHINE_GUI_PARAMETER_EVENT, this.guiHandler);
    this.guiHandler = onChange
      ? (event: Event) => {
          const { id, value } = (event as CustomEvent<TapeMachineGuiParameterDetail>).detail;
          onChange(id, value);
        }
      : null;
    if (this.guiHandler)
      this.gui.addEventListener(TAPE_MACHINE_GUI_PARAMETER_EVENT, this.guiHandler);
    return this.gui;
  }
  destroy(): void {
    if (this.gui && this.guiHandler)
      this.gui.removeEventListener(TAPE_MACHINE_GUI_PARAMETER_EVENT, this.guiHandler);
    if (this.gui) this.module.destroyGui(this.gui);
    this.gui = null;
    this.guiHandler = null;
    this.module.audioNode.destroy();
  }
}
