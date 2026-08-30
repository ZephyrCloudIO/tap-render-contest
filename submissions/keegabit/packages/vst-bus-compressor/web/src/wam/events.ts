import type { BusCompressorParameterId } from "../parameters";

export const BUS_COMPRESSOR_GUI_PARAMETER_EVENT = "gridline-bus-compressor-parameter-change";
export interface BusCompressorGuiParameterDetail {
  id: BusCompressorParameterId;
  value: number;
}
