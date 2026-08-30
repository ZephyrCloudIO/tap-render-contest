import type { FractureParameterId } from "../parameters";

export const FRACTURE_GUI_PARAMETER_EVENT = "gridline-fracture-parameter-change";
export interface FractureGuiParameterDetail {
  id: FractureParameterId;
  value: number;
}
