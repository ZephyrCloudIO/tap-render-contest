import type { DelayParameterId } from "../parameters";

export const DELAY_GUI_PARAMETER_EVENT = "gridline-delay-parameter-change";

export interface DelayGuiParameterDetail {
  id: DelayParameterId;
  value: number;
}
