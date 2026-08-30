export type ReverbParameterId =
  | "mode"
  | "high_cut"
  | "low_cut"
  | "predelay_ms"
  | "tempo_sync"
  | "room_size"
  | "diffusion"
  | "mod_depth"
  | "mod_rate"
  | "bass_multiplier"
  | "bass_crossover"
  | "decay_s"
  | "high_damping"
  | "dry_level"
  | "early_level"
  | "wet_level"
  | "stereo_separation"
  | "tempo_bpm";

export interface ReverbParameterSpec {
  id: ReverbParameterId;
  label: string;
  minimum: number;
  maximum: number;
  defaultValue: number;
  step: number;
  units: string;
  curve: "linear" | "logarithmic";
  hidden?: boolean;
}

export const REVERB_STATE_VERSION = 1;

export const REVERB_PARAMETER_SPECS: readonly ReverbParameterSpec[] = [
  {
    id: "mode",
    label: "Mid / Side",
    minimum: 0,
    maximum: 1,
    defaultValue: 0,
    step: 1,
    units: "",
    curve: "linear",
  },
  {
    id: "high_cut",
    label: "High Cut",
    minimum: 1000,
    maximum: 20000,
    defaultValue: 12000,
    step: 1,
    units: "Hz",
    curve: "logarithmic",
  },
  {
    id: "low_cut",
    label: "Low Cut",
    minimum: 20,
    maximum: 2000,
    defaultValue: 150,
    step: 1,
    units: "Hz",
    curve: "logarithmic",
  },
  {
    id: "predelay_ms",
    label: "Predelay",
    minimum: 0,
    maximum: 500,
    defaultValue: 20,
    step: 1,
    units: "ms",
    curve: "linear",
  },
  {
    id: "tempo_sync",
    label: "Tempo Sync",
    minimum: 0,
    maximum: 1,
    defaultValue: 0,
    step: 1,
    units: "",
    curve: "linear",
  },
  {
    id: "room_size",
    label: "Room Size",
    minimum: 0,
    maximum: 1,
    defaultValue: 0.62,
    step: 0.01,
    units: "%",
    curve: "linear",
  },
  {
    id: "diffusion",
    label: "Diffusion",
    minimum: 0,
    maximum: 1,
    defaultValue: 0.78,
    step: 0.01,
    units: "%",
    curve: "linear",
  },
  {
    id: "mod_depth",
    label: "Modulation",
    minimum: 0,
    maximum: 1,
    defaultValue: 0.12,
    step: 0.01,
    units: "%",
    curve: "linear",
  },
  {
    id: "mod_rate",
    label: "Mod Speed",
    minimum: 0.05,
    maximum: 5,
    defaultValue: 0.45,
    step: 0.01,
    units: "Hz",
    curve: "logarithmic",
  },
  {
    id: "bass_multiplier",
    label: "Bass Multiplier",
    minimum: 0.25,
    maximum: 2,
    defaultValue: 1.15,
    step: 0.01,
    units: "x",
    curve: "linear",
  },
  {
    id: "bass_crossover",
    label: "Bass Crossover",
    minimum: 80,
    maximum: 1000,
    defaultValue: 250,
    step: 1,
    units: "Hz",
    curve: "logarithmic",
  },
  {
    id: "decay_s",
    label: "Decay",
    minimum: 0.2,
    maximum: 20,
    defaultValue: 3,
    step: 0.01,
    units: "s",
    curve: "logarithmic",
  },
  {
    id: "high_damping",
    label: "High Damping",
    minimum: 0,
    maximum: 1,
    defaultValue: 0.54,
    step: 0.01,
    units: "%",
    curve: "linear",
  },
  {
    id: "dry_level",
    label: "Dry Level",
    minimum: 0,
    maximum: 1,
    defaultValue: 1,
    step: 0.01,
    units: "%",
    curve: "linear",
  },
  {
    id: "early_level",
    label: "Early Reflections",
    minimum: 0,
    maximum: 1,
    defaultValue: 0.52,
    step: 0.01,
    units: "%",
    curve: "linear",
  },
  {
    id: "wet_level",
    label: "Wet Level",
    minimum: 0,
    maximum: 1,
    defaultValue: 0.48,
    step: 0.01,
    units: "%",
    curve: "linear",
  },
  {
    id: "stereo_separation",
    label: "Stereo Separation",
    minimum: -1,
    maximum: 1,
    defaultValue: 0.3,
    step: 0.01,
    units: "%",
    curve: "linear",
  },
  {
    id: "tempo_bpm",
    label: "Host Tempo",
    minimum: 30,
    maximum: 300,
    defaultValue: 120,
    step: 0.01,
    units: "BPM",
    curve: "linear",
    hidden: true,
  },
] as const;

export const REVERB_DEFAULTS: Readonly<Record<ReverbParameterId, number>> = Object.freeze(
  Object.fromEntries(
    REVERB_PARAMETER_SPECS.map((parameter) => [parameter.id, parameter.defaultValue]),
  ) as Record<ReverbParameterId, number>,
);

export function clampReverbParameter(id: ReverbParameterId, rawValue: unknown): number {
  const definition = REVERB_PARAMETER_SPECS.find((candidate) => candidate.id === id);
  if (!definition) return 0;
  const value =
    typeof rawValue === "number" && Number.isFinite(rawValue)
      ? rawValue
      : definition.defaultValue;
  const clamped = Math.max(definition.minimum, Math.min(definition.maximum, value));
  return definition.step >= 1 ? Math.round(clamped / definition.step) * definition.step : clamped;
}

export function normalizeReverbParameters(
  values: Partial<Record<ReverbParameterId, unknown>> = {},
): Record<ReverbParameterId, number> {
  return Object.fromEntries(
    REVERB_PARAMETER_SPECS.map(({ id }) => [id, clampReverbParameter(id, values[id])]),
  ) as Record<ReverbParameterId, number>;
}

export function reverbParameter(id: ReverbParameterId): ReverbParameterSpec {
  const parameter = REVERB_PARAMETER_SPECS.find((candidate) => candidate.id === id);
  if (!parameter) throw new Error(`Unknown Gridline Reverb parameter: ${id}`);
  return parameter;
}
