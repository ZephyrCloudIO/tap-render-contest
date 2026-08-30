import type { LpParameterId } from "../parameters";

export const LP_GUI_PARAMETER_EVENT = "gridline-lp-parameter-change";

export interface LpGuiParameterDetail {
  id: LpParameterId;
  value: number;
}
