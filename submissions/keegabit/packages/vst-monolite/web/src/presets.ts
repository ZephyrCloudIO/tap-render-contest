import type { PluginPresetDefinition } from "@tap-daw/vst-ui-kit";
import type { MonoLiteParameterId } from "./parameters";

export const MONOLITE_PRESETS = [
  { id: "init", name: "Init", parameters: {} },
  {
    id: "deep-sub",
    name: "Deep Sub",
    parameters: {
      waveform: 0,
      attack: 0.005,
      decay: 0.12,
      sustain: 0.9,
      release: 0.12,
      cutoff: 780,
      resonance: 0.7,
      gain: -5,
    },
  },
  {
    id: "rubber-pluck",
    name: "Rubber Pluck",
    parameters: {
      waveform: 2,
      attack: 0.002,
      decay: 0.19,
      sustain: 0.04,
      release: 0.16,
      cutoff: 2600,
      resonance: 3.8,
      gain: -4,
    },
  },
  {
    id: "acid-line",
    name: "Acid Line",
    parameters: {
      waveform: 1,
      attack: 0.004,
      decay: 0.32,
      sustain: 0.24,
      release: 0.2,
      cutoff: 1450,
      resonance: 9,
      gain: -6,
    },
  },
] as const satisfies readonly PluginPresetDefinition<MonoLiteParameterId>[];
