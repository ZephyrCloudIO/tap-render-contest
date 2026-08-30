import type { MonoLiteParameterId } from "../parameters";
export const MONOLITE_GUI_PARAMETER_EVENT = "gridline-monolite-parameter-change";
export interface MonoLiteGuiParameterDetail {
  id: MonoLiteParameterId;
  value: number;
}
