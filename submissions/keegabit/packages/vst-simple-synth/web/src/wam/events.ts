import type { SimpleSynthParameterId } from "../parameters";
export const SIMPLE_SYNTH_GUI_PARAMETER_EVENT = "gridline-simple-synth-parameter-change";
export interface SimpleSynthGuiParameterDetail {
  id: SimpleSynthParameterId;
  value: number;
}
