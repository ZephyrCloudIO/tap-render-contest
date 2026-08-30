import type { PluginPresetDefinition } from "@tap-daw/vst-ui-kit";
import type { DelayParameterId } from "./parameters";

export const DELAY_PRESETS = [
  { id: "init", name: "Init", parameters: {} },
  {
    id: "slap",
    name: "Slap",
    parameters: { time: 0.5, feedback_vol: 0.18, feedback_cut: 9000, offset: 45 },
  },
  {
    id: "ping-pong",
    name: "Ping Pong",
    parameters: { feedback_mode: 2, time: 2, feedback_vol: 0.48, offset: 32 },
  },
  {
    id: "dub-space",
    name: "Dub Space",
    parameters: { time: 3, feedback_vol: 0.68, feedback_cut: 2400, dry_vol: 0.82 },
  },
] as const satisfies readonly PluginPresetDefinition<DelayParameterId>[];
