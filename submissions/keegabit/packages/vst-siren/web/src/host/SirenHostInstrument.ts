import { createWamAutomationEvent } from "@tap-daw/vst-ui-kit";
import { initializeWamHost } from "@webaudiomodules/sdk";
import type { SirenLfoShapes, SirenModulationRoute } from "../modulation/modulationTypes";
import { SIREN_STATE_SCHEMA_VERSION, SIREN_WAM_PARAMETERS } from "../parameters";
import {
  SIREN_GUI_MODULATION_EVENT,
  SIREN_GUI_PARAMETER_EVENT,
  SIREN_GUI_STATE_SYNC_EVENT,
  type SirenGuiModulationDetail,
  type SirenGuiParameterDetail,
  type SirenGuiStateSyncDetail,
} from "../wam/events";
import SirenWebAudioModule from "../wam/SirenWebAudioModule";

const hostGroups = new WeakMap<BaseAudioContext, Promise<string>>();

export { SIREN_STATE_SCHEMA_VERSION } from "../parameters";

export interface SirenInstrumentState {
  format: "gridline-plugin-state";
  pluginId: "audio.gridline.siren";
  schemaVersion: number;
  parameters: Record<string, number>;
  routes: readonly SirenModulationRoute[];
  lfoShapes: SirenLfoShapes;
}

async function hostGroupFor(context: BaseAudioContext): Promise<string> {
  let group = hostGroups.get(context);
  if (!group) {
    group = initializeWamHost(context).then(([groupId]) => groupId);
    hostGroups.set(context, group);
  }
  return group;
}

function midiVelocity(value: number): number {
  return Math.round(Math.max(0, Math.min(1, value)) * 127);
}

/** A host-facing Siren instance that keeps one WAM node and GUI per DAW channel. */
export class SirenHostInstrument {
  readonly instanceId: string;
  readonly module: SirenWebAudioModule;
  readonly output: AudioNode;
  private gui: HTMLElement | null = null;
  private parameters: Record<string, number> = {};
  private routes: readonly SirenModulationRoute[] = [];
  private lfoShapes: SirenLfoShapes = [];
  private stateChange?: (state: SirenInstrumentState) => void;
  private guiParameterHandler: EventListener | null = null;
  private guiModulationHandler: EventListener | null = null;

  private constructor(module: SirenWebAudioModule) {
    this.instanceId = module.audioNode.instanceId;
    this.module = module;
    this.output = module.audioNode;
  }

  static async create(
    context: AudioContext,
    initialState?: SirenInstrumentState,
    hostGroupId?: string,
  ): Promise<SirenHostInstrument> {
    const groupId = hostGroupId ?? (await hostGroupFor(context));
    const module = new SirenWebAudioModule(groupId, context);
    await module.initialize();
    const instrument = new SirenHostInstrument(module);
    const values = await module.audioNode.getParameterValues(false);
    instrument.parameters = Object.fromEntries(
      Object.entries(values).map(([id, update]) => [id, update.value]),
    );
    if (initialState) await instrument.setState(initialState);
    return instrument;
  }

  getState(): SirenInstrumentState {
    return {
      format: "gridline-plugin-state",
      pluginId: "audio.gridline.siren",
      schemaVersion: SIREN_STATE_SCHEMA_VERSION,
      parameters: { ...this.parameters },
      routes: this.routes.map((route) => ({ ...route })),
      lfoShapes: this.lfoShapes.map((points) => points.map((point) => ({ ...point }))),
    };
  }

  async setState(state: SirenInstrumentState): Promise<void> {
    if (
      state.format !== "gridline-plugin-state" ||
      state.pluginId !== "audio.gridline.siren" ||
      state.schemaVersion !== SIREN_STATE_SCHEMA_VERSION
    )
      return;
    this.parameters = { ...this.parameters, ...state.parameters };
    this.routes = (state.routes ?? []).map((route) => ({ ...route }));
    this.lfoShapes = (state.lfoShapes ?? []).map((points) => points.map((point) => ({ ...point })));
    const updates = Object.fromEntries(
      Object.entries(state.parameters).map(([id, value]) => [id, { id, value, normalized: false }]),
    );
    await this.module.audioNode.setParameterValues(updates);
    this.module.audioNode.setModulationState(this.routes, this.lfoShapes);
    this.gui?.dispatchEvent(
      new CustomEvent<SirenGuiStateSyncDetail>(SIREN_GUI_STATE_SYNC_EVENT, {
        detail: {
          parameters: { ...this.parameters },
          routes: this.routes.map((route) => ({ ...route })),
          lfoShapes: this.lfoShapes.map((points) => points.map((point) => ({ ...point }))),
        },
      }),
    );
  }

  connect(destination: AudioNode): void {
    this.output.disconnect();
    this.output.connect(destination);
  }

  scheduleParameter(id: string, raw: number, time: number): void {
    const definition = SIREN_WAM_PARAMETERS.find((parameter) => parameter.id === id);
    if (!definition) return;
    const value = Math.max(definition.minValue, Math.min(definition.maxValue, raw));
    this.module.audioNode.scheduleEvents(createWamAutomationEvent(id, value, time));
  }

  syncParameterDisplay(id: string, raw: number): void {
    const definition = SIREN_WAM_PARAMETERS.find((parameter) => parameter.id === id);
    if (!definition) return;
    const value = Math.max(definition.minValue, Math.min(definition.maxValue, raw));
    this.gui?.dispatchEvent(
      new CustomEvent<SirenGuiStateSyncDetail>(SIREN_GUI_STATE_SYNC_EVENT, {
        detail: {
          parameters: { ...this.parameters, [id]: value },
          routes: this.routes.map((route) => ({ ...route })),
          lfoShapes: this.lfoShapes.map((points) => points.map((point) => ({ ...point }))),
        },
      }),
    );
  }

  noteOn(note: number, velocity: number, time: number): void {
    const pitch = Math.max(0, Math.min(127, Math.round(note)));
    this.module.audioNode.scheduleEvents({
      type: "wam-midi",
      time,
      data: { bytes: [0x90, pitch, midiVelocity(velocity)] },
    });
  }

  setPortamento(fromPitch: number, seconds: number): void {
    this.module.audioNode.port.postMessage({
      type: "siren-portamento",
      fromPitch: Math.max(0, Math.min(127, fromPitch)),
      seconds: Math.max(0, Math.min(2, seconds)),
    });
  }

  noteOff(note: number, time: number): void {
    const pitch = Math.max(0, Math.min(127, Math.round(note)));
    this.module.audioNode.scheduleEvents({
      type: "wam-midi",
      time,
      data: { bytes: [0x80, pitch, 0] },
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
    await this.module.audioNode.clearTransportEvents();
    this.allNotesOff(time);
  }

  async createGui(onStateChange?: (state: SirenInstrumentState) => void): Promise<HTMLElement> {
    this.gui ??= await this.module.createGui();
    this.stateChange = onStateChange;
    if (!this.guiParameterHandler) {
      this.guiParameterHandler = (event: Event) => {
        const { id, value } = (event as CustomEvent<SirenGuiParameterDetail>).detail;
        this.parameters[id] = value;
        this.stateChange?.(this.getState());
      };
      this.gui.addEventListener(SIREN_GUI_PARAMETER_EVENT, this.guiParameterHandler);
    }
    if (!this.guiModulationHandler) {
      this.guiModulationHandler = (event: Event) => {
        const { routes, lfoShapes } = (event as CustomEvent<SirenGuiModulationDetail>).detail;
        this.routes = routes.map((route) => ({ ...route }));
        this.lfoShapes = lfoShapes.map((points) => points.map((point) => ({ ...point })));
        this.stateChange?.(this.getState());
      };
      this.gui.addEventListener(SIREN_GUI_MODULATION_EVENT, this.guiModulationHandler);
    }
    return this.gui;
  }

  destroy(): void {
    this.allNotesOff(this.module.audioContext.currentTime);
    if (this.gui && this.guiParameterHandler)
      this.gui.removeEventListener(SIREN_GUI_PARAMETER_EVENT, this.guiParameterHandler);
    if (this.gui && this.guiModulationHandler)
      this.gui.removeEventListener(SIREN_GUI_MODULATION_EVENT, this.guiModulationHandler);
    if (this.gui) this.module.destroyGui(this.gui);
    this.gui = null;
    this.guiParameterHandler = null;
    this.guiModulationHandler = null;
    this.stateChange = undefined;
    this.module.audioNode.destroy();
  }
}
