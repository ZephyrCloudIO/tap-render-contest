import type { ReverbParameterId } from "../parameters";

export const REVERB_GUI_PARAMETER_EVENT = "gridline-reverb-parameter-change";

export interface ReverbGuiParameterDetail {
  id: ReverbParameterId;
  value: number;
}
