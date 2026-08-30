import type { LfoCurvePoint } from "@tap-daw/ui";
import type { SirenModulationRoute } from "../modulation/modulationTypes";

export type SirenPresetValue = number | boolean | string | readonly LfoCurvePoint[];

export interface SirenPreset {
  schemaVersion: 9;
  id: string;
  name: string;
  bank: string;
  description: string;
  values: Readonly<Record<string, SirenPresetValue>>;
  routes: readonly SirenModulationRoute[];
}
