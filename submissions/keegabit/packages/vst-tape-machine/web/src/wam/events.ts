import type { TapeMachineParameterId } from "../parameters";
export const TAPE_MACHINE_GUI_PARAMETER_EVENT = "gridline-tape-machine-parameter-change";
export interface TapeMachineGuiParameterDetail {
  id: TapeMachineParameterId;
  value: number;
}
