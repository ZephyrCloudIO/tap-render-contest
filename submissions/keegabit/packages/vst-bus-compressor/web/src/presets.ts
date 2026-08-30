import type { PluginPresetDefinition } from "@tap-daw/vst-ui-kit";
import type { BusCompressorParameterId } from "./parameters";

export const BUS_COMPRESSOR_PRESETS = [
  { id: "init", name: "Init", parameters: {} },
  {
    id: "gentle-glue",
    name: "Gentle Glue",
    parameters: { threshold: -10, ratio: 2, attack: 30, release: 350, makeup: 1 },
  },
  {
    id: "punch-bus",
    name: "Punch Bus",
    parameters: { threshold: -16, ratio: 4, attack: 80, release: 120, makeup: 2 },
  },
  {
    id: "hard-clamp",
    name: "Hard Clamp",
    parameters: { threshold: -24, ratio: 10, attack: 3, release: 80, makeup: 4 },
  },
] as const satisfies readonly PluginPresetDefinition<BusCompressorParameterId>[];
