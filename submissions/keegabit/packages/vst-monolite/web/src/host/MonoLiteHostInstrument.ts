import { createWamAutomationEvent, notifyParameterValueSync } from "@tap-daw/vst-ui-kit";
import { initializeWamHost } from "@webaudiomodules/sdk";
import {
  clampMonoLiteParameter,
  DEFAULT_MONOLITE_PARAMETERS,
  MONOLITE_STATE_SCHEMA_VERSION,
  type MonoLiteParameterId,
  type MonoLiteParameterValues,
  normalizeMonoLiteParameters,
} from "../parameters";
import { MONOLITE_GUI_PARAMETER_EVENT, type MonoLiteGuiParameterDetail } from "../wam/events";
import MonoLiteWebAudioModule from "../wam/MonoLiteWebAudioModule";

const hostGroups = new WeakMap<BaseAudioContext, Promise<string>>();
async function hostGroupFor(context: BaseAudioContext): Promise<string> {
  let group = hostGroups.get(context);
  if (!group) {
    group = initializeWamHost(context).then(([id]) => id);
    hostGroups.set(context, group);
  }
  return group;
}
function midiVelocity(value: number): number {
  return Math.max(1, Math.min(127, Math.round(value * 127)));
}
export interface MonoLiteState {
  format: "gridline-plugin-state";
  pluginId: "audio.gridline.monolite";
  schemaVersion: number;
  parameters: MonoLiteParameterValues;
}

export class MonoLiteHostInstrument {
  readonly module: MonoLiteWebAudioModule;
  readonly output: AudioNode;
  readonly parameters: MonoLiteParameterValues;
  private gui: HTMLElement | null = null;
  private guiHandler: EventListener | null = null;
  private constructor(module: MonoLiteWebAudioModule, parameters: MonoLiteParameterValues) {
    this.module = module;
    this.output = module.audioNode;
    this.parameters = parameters;
  }
  static async create(
    context: AudioContext,
    initial: Partial<MonoLiteParameterValues> = {},
    hostGroupId?: string,
  ): Promise<MonoLiteHostInstrument> {
    const parameters = normalizeMonoLiteParameters({ ...DEFAULT_MONOLITE_PARAMETERS, ...initial });
    const module = new MonoLiteWebAudioModule(
      hostGroupId ?? (await hostGroupFor(context)),
      context,
    );
    await module.initialize();
    const instrument = new MonoLiteHostInstrument(module, parameters);
    await instrument.setParameters(parameters);
    return instrument;
  }
  connect(destination: AudioNode): void {
    this.output.disconnect();
    this.output.connect(destination);
  }
  setParameter(id: MonoLiteParameterId, raw: number): Promise<void> {
    const value = clampMonoLiteParameter(id, raw);
    this.parameters[id] = value;
    notifyParameterValueSync(this.gui, { [id]: value });
    return this.module.audioNode.setParameterValues({ [id]: { id, value, normalized: false } });
  }
  scheduleParameter(id: MonoLiteParameterId, raw: number, time: number): void {
    this.module.audioNode.scheduleEvents(
      createWamAutomationEvent(id, clampMonoLiteParameter(id, raw), time),
    );
  }
  syncParameterDisplay(id: MonoLiteParameterId, raw: number): void {
    notifyParameterValueSync(this.gui, { [id]: clampMonoLiteParameter(id, raw) });
  }
  async setParameters(values: Partial<MonoLiteParameterValues>): Promise<void> {
    const normalized = normalizeMonoLiteParameters({ ...this.parameters, ...values });
    Object.assign(this.parameters, normalized);
    notifyParameterValueSync(this.gui, normalized);
    await this.module.audioNode.setParameterValues(
      Object.fromEntries(
        Object.entries(normalized).map(([id, value]) => [id, { id, value, normalized: false }]),
      ),
    );
  }
  getState(): MonoLiteState {
    return {
      format: "gridline-plugin-state",
      pluginId: "audio.gridline.monolite",
      schemaVersion: MONOLITE_STATE_SCHEMA_VERSION,
      parameters: { ...this.parameters },
    };
  }
  async setState(state: MonoLiteState): Promise<void> {
    if (
      state.format === "gridline-plugin-state" &&
      state.pluginId === "audio.gridline.monolite" &&
      state.schemaVersion === MONOLITE_STATE_SCHEMA_VERSION
    )
      await this.setParameters(state.parameters);
  }
  noteOn(note: number, velocity: number, time: number): void {
    this.module.audioNode.scheduleEvents({
      type: "wam-midi",
      time,
      data: { bytes: [0x90, Math.max(0, Math.min(127, Math.round(note))), midiVelocity(velocity)] },
    });
  }
  setPortamento(fromPitch: number, seconds: number): void {
    this.module.audioNode.port.postMessage({
      type: "generator-portamento",
      fromPitch: Math.max(0, Math.min(127, fromPitch)),
      seconds: Math.max(0, Math.min(2, seconds)),
    });
  }
  noteOff(note: number, time: number): void {
    this.module.audioNode.scheduleEvents({
      type: "wam-midi",
      time,
      data: { bytes: [0x80, Math.max(0, Math.min(127, Math.round(note))), 0] },
    });
  }
  allNotesOff(time: number): void {
    this.module.audioNode.scheduleEvents({
      type: "wam-midi",
      time,
      data: { bytes: [0xb0, 123, 0] },
    });
  }
  async clearScheduledEvents(time: number): Promise<void> {
    await this.module.audioNode.clearEvents();
    this.allNotesOff(time);
  }
  async createGui(
    onChange?: (id: MonoLiteParameterId, value: number) => void,
  ): Promise<HTMLElement> {
    this.gui ??= await this.module.createGui();
    if (this.guiHandler)
      this.gui.removeEventListener(MONOLITE_GUI_PARAMETER_EVENT, this.guiHandler);
    this.guiHandler = onChange
      ? (event: Event) => {
          const { id, value } = (event as CustomEvent<MonoLiteGuiParameterDetail>).detail;
          this.parameters[id] = value;
          onChange(id, value);
        }
      : null;
    if (this.guiHandler) this.gui.addEventListener(MONOLITE_GUI_PARAMETER_EVENT, this.guiHandler);
    return this.gui;
  }
  destroy(): void {
    this.allNotesOff(this.module.audioContext.currentTime);
    if (this.gui && this.guiHandler)
      this.gui.removeEventListener(MONOLITE_GUI_PARAMETER_EVENT, this.guiHandler);
    if (this.gui) this.module.destroyGui(this.gui);
    this.gui = null;
    this.guiHandler = null;
    this.module.audioNode.destroy();
  }
}
