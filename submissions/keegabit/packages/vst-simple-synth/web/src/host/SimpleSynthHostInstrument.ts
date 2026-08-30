import { createWamAutomationEvent, notifyParameterValueSync } from "@tap-daw/vst-ui-kit";
import { initializeWamHost } from "@webaudiomodules/sdk";
import {
  clampSimpleSynthParameter,
  DEFAULT_SIMPLE_SYNTH_PARAMETERS,
  normalizeSimpleSynthParameters,
  SIMPLE_SYNTH_STATE_SCHEMA_VERSION,
  type SimpleSynthParameterId,
  type SimpleSynthParameterValues,
} from "../parameters";
import {
  SIMPLE_SYNTH_GUI_PARAMETER_EVENT,
  type SimpleSynthGuiParameterDetail,
} from "../wam/events";
import SimpleSynthWebAudioModule from "../wam/SimpleSynthWebAudioModule";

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

export interface SimpleSynthState {
  format: "gridline-plugin-state";
  pluginId: "audio.gridline.simple-synth";
  schemaVersion: number;
  parameters: SimpleSynthParameterValues;
}

export class SimpleSynthHostInstrument {
  readonly module: SimpleSynthWebAudioModule;
  readonly output: AudioNode;
  readonly parameters: SimpleSynthParameterValues;
  private gui: HTMLElement | null = null;
  private guiHandler: EventListener | null = null;

  private constructor(module: SimpleSynthWebAudioModule, parameters: SimpleSynthParameterValues) {
    this.module = module;
    this.output = module.audioNode;
    this.parameters = parameters;
  }
  static async create(
    context: AudioContext,
    initial: Partial<SimpleSynthParameterValues> = {},
    hostGroupId?: string,
  ): Promise<SimpleSynthHostInstrument> {
    const parameters = normalizeSimpleSynthParameters({
      ...DEFAULT_SIMPLE_SYNTH_PARAMETERS,
      ...initial,
    });
    const module = new SimpleSynthWebAudioModule(
      hostGroupId ?? (await hostGroupFor(context)),
      context,
    );
    await module.initialize();
    const instrument = new SimpleSynthHostInstrument(module, parameters);
    await instrument.setParameters(parameters);
    return instrument;
  }
  connect(destination: AudioNode): void {
    this.output.disconnect();
    this.output.connect(destination);
  }
  setParameter(id: SimpleSynthParameterId, raw: number): Promise<void> {
    const value = clampSimpleSynthParameter(id, raw);
    this.parameters[id] = value;
    notifyParameterValueSync(this.gui, { [id]: value });
    return this.module.audioNode.setParameterValues({ [id]: { id, value, normalized: false } });
  }
  scheduleParameter(id: SimpleSynthParameterId, raw: number, time: number): void {
    this.module.audioNode.scheduleEvents(
      createWamAutomationEvent(id, clampSimpleSynthParameter(id, raw), time),
    );
  }
  syncParameterDisplay(id: SimpleSynthParameterId, raw: number): void {
    notifyParameterValueSync(this.gui, { [id]: clampSimpleSynthParameter(id, raw) });
  }
  async setParameters(values: Partial<SimpleSynthParameterValues>): Promise<void> {
    const normalized = normalizeSimpleSynthParameters({ ...this.parameters, ...values });
    Object.assign(this.parameters, normalized);
    notifyParameterValueSync(this.gui, normalized);
    await this.module.audioNode.setParameterValues(
      Object.fromEntries(
        Object.entries(normalized).map(([id, value]) => [id, { id, value, normalized: false }]),
      ),
    );
  }
  getState(): SimpleSynthState {
    return {
      format: "gridline-plugin-state",
      pluginId: "audio.gridline.simple-synth",
      schemaVersion: SIMPLE_SYNTH_STATE_SCHEMA_VERSION,
      parameters: { ...this.parameters },
    };
  }
  async setState(state: SimpleSynthState): Promise<void> {
    if (
      state.format === "gridline-plugin-state" &&
      state.pluginId === "audio.gridline.simple-synth" &&
      state.schemaVersion === SIMPLE_SYNTH_STATE_SCHEMA_VERSION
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
    onChange?: (id: SimpleSynthParameterId, value: number) => void,
  ): Promise<HTMLElement> {
    this.gui ??= await this.module.createGui();
    if (this.guiHandler)
      this.gui.removeEventListener(SIMPLE_SYNTH_GUI_PARAMETER_EVENT, this.guiHandler);
    this.guiHandler = onChange
      ? (event: Event) => {
          const { id, value } = (event as CustomEvent<SimpleSynthGuiParameterDetail>).detail;
          this.parameters[id] = value;
          onChange(id, value);
        }
      : null;
    if (this.guiHandler)
      this.gui.addEventListener(SIMPLE_SYNTH_GUI_PARAMETER_EVENT, this.guiHandler);
    return this.gui;
  }
  destroy(): void {
    this.allNotesOff(this.module.audioContext.currentTime);
    if (this.gui && this.guiHandler)
      this.gui.removeEventListener(SIMPLE_SYNTH_GUI_PARAMETER_EVENT, this.guiHandler);
    if (this.gui) this.module.destroyGui(this.gui);
    this.gui = null;
    this.guiHandler = null;
    this.module.audioNode.destroy();
  }
}
