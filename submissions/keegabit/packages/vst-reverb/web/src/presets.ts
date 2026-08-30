import type { PluginPresetDefinition } from "@tap-daw/vst-ui-kit";
import type { ReverbParameterId } from "./parameters";

export const REVERB_PRESETS = [
  { id: "init", name: "Init", parameters: {} },
  {
    id: "small-room",
    name: "Small Room",
    parameters: {
      room_size: 0.28,
      diffusion: 0.68,
      decay_s: 0.75,
      predelay_ms: 8,
      wet_level: 0.28,
      early_level: 0.65,
    },
  },
  {
    id: "bright-plate",
    name: "Bright Plate",
    parameters: {
      room_size: 0.7,
      diffusion: 0.94,
      decay_s: 2.4,
      predelay_ms: 24,
      high_cut: 17000,
      high_damping: 0.78,
      wet_level: 0.5,
    },
  },
  {
    id: "cathedral",
    name: "Cathedral",
    parameters: {
      room_size: 0.96,
      diffusion: 0.88,
      decay_s: 8.5,
      predelay_ms: 55,
      low_cut: 110,
      high_cut: 9800,
      wet_level: 0.62,
      early_level: 0.38,
    },
  },
  {
    id: "wide-side",
    name: "Wide Side",
    parameters: {
      mode: 1,
      room_size: 0.78,
      decay_s: 4.2,
      stereo_separation: 0.88,
      dry_level: 1,
      wet_level: 0.55,
    },
  },
] as const satisfies readonly PluginPresetDefinition<ReverbParameterId>[];
