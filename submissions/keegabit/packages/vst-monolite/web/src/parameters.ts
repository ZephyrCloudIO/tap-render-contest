export const MONOLITE_STATE_SCHEMA_VERSION = 1;
export const MONOLITE_PARAMETERS = {
  waveform: {
    id: "waveform",
    name: "Waveform",
    min: 0,
    max: 3,
    step: 1,
    defaultValue: 1,
    unit: "",
    curve: "linear",
  },
  attack: {
    id: "attack",
    name: "Attack",
    min: 0.002,
    max: 2,
    step: 0.001,
    defaultValue: 0.02,
    unit: "s",
    curve: "logarithmic",
  },
  decay: {
    id: "decay",
    name: "Decay",
    min: 0.01,
    max: 2,
    step: 0.001,
    defaultValue: 0.18,
    unit: "s",
    curve: "logarithmic",
  },
  sustain: {
    id: "sustain",
    name: "Sustain",
    min: 0,
    max: 1,
    step: 0.001,
    defaultValue: 0.72,
    unit: "",
    curve: "linear",
  },
  release: {
    id: "release",
    name: "Release",
    min: 0.01,
    max: 5,
    step: 0.001,
    defaultValue: 0.22,
    unit: "s",
    curve: "logarithmic",
  },
  portamento_time: {
    id: "portamento_time",
    name: "Portamento",
    min: 0,
    max: 2,
    step: 0.001,
    defaultValue: 0.08,
    unit: "s",
    curve: "logarithmic",
  },
  cutoff: {
    id: "cutoff",
    name: "Cutoff",
    min: 80,
    max: 20000,
    step: 1,
    defaultValue: 3400,
    unit: "Hz",
    curve: "logarithmic",
  },
  resonance: {
    id: "resonance",
    name: "Resonance",
    min: 0.5,
    max: 14,
    step: 0.01,
    defaultValue: 1.2,
    unit: "Q",
    curve: "logarithmic",
  },
  gain: {
    id: "gain",
    name: "Output",
    min: -24,
    max: 6,
    step: 0.1,
    defaultValue: -3,
    unit: "dB",
    curve: "linear",
  },
} as const;
export type MonoLiteParameterId = keyof typeof MONOLITE_PARAMETERS;
export type MonoLiteParameterValues = Record<MonoLiteParameterId, number>;
export const DEFAULT_MONOLITE_PARAMETERS = Object.fromEntries(
  Object.entries(MONOLITE_PARAMETERS).map(([id, definition]) => [id, definition.defaultValue]),
) as MonoLiteParameterValues;
export const MONOLITE_WAM_PARAMETERS = Object.values(MONOLITE_PARAMETERS).map((definition) => ({
  id: definition.id,
  label: definition.name,
  defaultValue: definition.defaultValue,
  minValue: definition.min,
  maxValue: definition.max,
  discreteStep: definition.id === "waveform" ? 1 : 0,
  units: definition.unit,
}));
export function clampMonoLiteParameter(id: MonoLiteParameterId, raw: unknown): number {
  const definition = MONOLITE_PARAMETERS[id];
  const value = typeof raw === "number" && Number.isFinite(raw) ? raw : definition.defaultValue;
  const clamped = Math.max(definition.min, Math.min(definition.max, value));
  return definition.step >= 1 ? Math.round(clamped) : clamped;
}
export function normalizeMonoLiteParameters(
  values: Partial<Record<MonoLiteParameterId, unknown>> = {},
): MonoLiteParameterValues {
  return Object.fromEntries(
    (Object.keys(MONOLITE_PARAMETERS) as MonoLiteParameterId[]).map((id) => [
      id,
      clampMonoLiteParameter(id, values[id]),
    ]),
  ) as MonoLiteParameterValues;
}
