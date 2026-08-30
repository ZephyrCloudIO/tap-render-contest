import { createWamAutomationEvent, notifyParameterValueSync } from "@tap-daw/vst-ui-kit";
import { initializeWamHost } from "@webaudiomodules/sdk";
import {
  BUS_COMPRESSOR_STATE_SCHEMA_VERSION,
  type BusCompressorParameterId,
  type BusCompressorParameterValues,
  clampBusCompressorParameter,
  migrateLegacyBusCompressorParameters,
  normalizeBusCompressorParameters,
} from "../parameters";
import BusCompressorWebAudioModule from "../wam/BusCompressorWebAudioModule";
import {
  BUS_COMPRESSOR_GUI_PARAMETER_EVENT,
  type BusCompressorGuiParameterDetail,
} from "../wam/events";

const hostGroups = new WeakMap<BaseAudioContext, Promise<string>>();
function hostGroupFor(context: BaseAudioContext): Promise<string> {
  let group = hostGroups.get(context);
  if (!group) {
    group = initializeWamHost(context).then(([id]) => id);
    hostGroups.set(context, group);
  }
  return group;
}
export interface BusCompressorWamState {
  format: "gridline-plugin-state";
  pluginId: "audio.gridline.bus-compressor";
  schemaVersion: number;
  parameters: BusCompressorParameterValues;
}
export class BusCompressorHostEffect {
  readonly input: AudioNode;
  readonly output: AudioNode;
  readonly sidechainInput: GainNode;
  readonly parameters: BusCompressorParameterValues;
  private gui: HTMLElement | null = null;
  private guiHandler: EventListener | null = null;
  private constructor(
    context: AudioContext,
    readonly module: BusCompressorWebAudioModule,
    parameters: BusCompressorParameterValues,
  ) {
    this.input = module.audioNode;
    this.output = module.audioNode;
    this.sidechainInput = context.createGain();
    this.sidechainInput.connect(module.audioNode, 0, 1);
    this.parameters = parameters;
  }
  static async create(
    context: AudioContext,
    initial: Partial<BusCompressorParameterValues> = {},
  ): Promise<BusCompressorHostEffect> {
    const parameters = migrateLegacyBusCompressorParameters(initial);
    const module = new BusCompressorWebAudioModule(await hostGroupFor(context), context);
    await module.initialize();
    const effect = new BusCompressorHostEffect(context, module, parameters);
    await effect.setParameters(parameters);
    return effect;
  }
  setParameter(id: BusCompressorParameterId, value: number): Promise<void> {
    value = clampBusCompressorParameter(id, value);
    this.parameters[id] = value;
    notifyParameterValueSync(this.gui, { [id]: value });
    return this.module.audioNode.setParameterValues({ [id]: { id, value, normalized: false } });
  }
  scheduleParameter(id: BusCompressorParameterId, value: number, time: number): void {
    this.module.audioNode.scheduleEvents(
      createWamAutomationEvent(id, clampBusCompressorParameter(id, value), time),
    );
  }
  syncParameterDisplay(id: BusCompressorParameterId, value: number): void {
    notifyParameterValueSync(this.gui, { [id]: clampBusCompressorParameter(id, value) });
  }
  async setParameters(values: Partial<BusCompressorParameterValues>): Promise<void> {
    const parameters = normalizeBusCompressorParameters({ ...this.parameters, ...values });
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
  getState(): BusCompressorWamState {
    return {
      format: "gridline-plugin-state",
      pluginId: "audio.gridline.bus-compressor",
      schemaVersion: BUS_COMPRESSOR_STATE_SCHEMA_VERSION,
      parameters: { ...this.parameters },
    };
  }
  async setState(state: BusCompressorWamState): Promise<void> {
    if (
      state.format !== "gridline-plugin-state" ||
      state.pluginId !== "audio.gridline.bus-compressor"
    )
      return;
    if (state.schemaVersion === BUS_COMPRESSOR_STATE_SCHEMA_VERSION)
      await this.setParameters(state.parameters);
    else if (state.schemaVersion === 1)
      await this.setParameters(migrateLegacyBusCompressorParameters(state.parameters));
  }
  async createGui(
    onChange?: (id: BusCompressorParameterId, value: number) => void,
  ): Promise<HTMLElement> {
    this.gui ??= await this.module.createGui();
    if (this.guiHandler)
      this.gui.removeEventListener(BUS_COMPRESSOR_GUI_PARAMETER_EVENT, this.guiHandler);
    this.guiHandler = onChange
      ? (event: Event) => {
          const { id, value } = (event as CustomEvent<BusCompressorGuiParameterDetail>).detail;
          onChange(id, value);
        }
      : null;
    if (this.guiHandler)
      this.gui.addEventListener(BUS_COMPRESSOR_GUI_PARAMETER_EVENT, this.guiHandler);
    return this.gui;
  }
  destroy(): void {
    if (this.gui && this.guiHandler)
      this.gui.removeEventListener(BUS_COMPRESSOR_GUI_PARAMETER_EVENT, this.guiHandler);
    if (this.gui) this.module.destroyGui(this.gui);
    this.gui = null;
    this.guiHandler = null;
    this.sidechainInput.disconnect();
    this.module.audioNode.destroy();
  }
}
