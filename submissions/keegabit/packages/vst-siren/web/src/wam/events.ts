import type { SirenLfoShapes, SirenModulationRoute } from "../modulation/modulationTypes";

export const SIREN_GUI_PARAMETER_EVENT = "siren-gui-parameter";
export const SIREN_GUI_MODULATION_EVENT = "siren-gui-modulation";
export const SIREN_GUI_STATE_SYNC_EVENT = "siren-gui-state-sync";

export interface SirenGuiParameterDetail {
  id: string;
  value: number;
}

export interface SirenGuiModulationDetail {
  routes: readonly SirenModulationRoute[];
  lfoShapes: SirenLfoShapes;
}

export interface SirenGuiStateSyncDetail extends SirenGuiModulationDetail {
  parameters: Record<string, number>;
}
