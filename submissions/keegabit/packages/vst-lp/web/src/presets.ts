import type { PluginPresetDefinition } from "@tap-daw/vst-ui-kit";
import type { LpParameterId } from "./parameters";

export const LP_PRESETS = [
  { id: "init", name: "Init", parameters: {} },
  { id: "dark", name: "Dark", parameters: { cutoff: 1200, resonance: 0.9 } },
  {
    id: "resonant-sweep",
    name: "Resonant Sweep",
    parameters: { cutoff: 3200, resonance: 6 },
  },
  { id: "airy", name: "Airy", parameters: { cutoff: 14000, resonance: 0.5 } },
] as const satisfies readonly PluginPresetDefinition<LpParameterId>[];
