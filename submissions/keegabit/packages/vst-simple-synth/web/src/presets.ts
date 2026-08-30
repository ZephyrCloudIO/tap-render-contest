import type { PluginPresetDefinition } from "@tap-daw/vst-ui-kit";
import type { SimpleSynthParameterId } from "./parameters";

export const SIMPLE_SYNTH_PRESETS = [
  { id: "init", name: "Init", parameters: {} },
  {
    id: "soft-pad",
    name: "Soft Pad",
    parameters: {
      waveform: 1,
      attack: 0.65,
      decay: 1.1,
      sustain: 0.78,
      release: 2.8,
      cutoff: 4200,
      resonance: 0.8,
      gain: -7,
    },
  },
  {
    id: "bright-pluck",
    name: "Bright Pluck",
    parameters: {
      waveform: 3,
      attack: 0.005,
      decay: 0.22,
      sustain: 0.06,
      release: 0.28,
      cutoff: 11800,
      resonance: 1.5,
      gain: -4,
    },
  },
  {
    id: "square-lead",
    name: "Square Lead",
    parameters: {
      waveform: 2,
      attack: 0.012,
      decay: 0.16,
      sustain: 0.82,
      release: 0.45,
      cutoff: 6800,
      resonance: 2.2,
      gain: -5,
    },
  },
] as const satisfies readonly PluginPresetDefinition<SimpleSynthParameterId>[];
