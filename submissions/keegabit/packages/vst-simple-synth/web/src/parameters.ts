export const SIMPLE_SYNTH_STATE_SCHEMA_VERSION = 1;

export const SIMPLE_SYNTH_PARAMETERS = {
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
    min: 0.005,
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
    defaultValue: 0.35,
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
    defaultValue: 7200,
    unit: "Hz",
    curve: "logarithmic",
  },
  resonance: {
    id: "resonance",
    name: "Resonance",
    min: 0.5,
    max: 10,
    step: 0.01,
    defaultValue: 0.72,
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

export type SimpleSynthParameterId = keyof typeof SIMPLE_SYNTH_PARAMETERS;
export type SimpleSynthParameterValues = Record<SimpleSynthParameterId, number>;

export const DEFAULT_SIMPLE_SYNTH_PARAMETERS: SimpleSynthParameterValues = Object.fromEntries(
  Object.entries(SIMPLE_SYNTH_PARAMETERS).map(([id, definition]) => [id, definition.defaultValue]),
) as SimpleSynthParameterValues;

export const SIMPLE_SYNTH_WAM_PARAMETERS = Object.values(SIMPLE_SYNTH_PARAMETERS).map(
  (definition) => ({
    id: definition.id,
    label: definition.name,
    defaultValue: definition.defaultValue,
    minValue: definition.min,
    maxValue: definition.max,
    discreteStep: definition.id === "waveform" ? 1 : 0,
    units: definition.unit,
  }),
);

export function clampSimpleSynthParameter(id: SimpleSynthParameterId, raw: unknown): number {
  const definition = SIMPLE_SYNTH_PARAMETERS[id];
  const value = typeof raw === "number" && Number.isFinite(raw) ? raw : definition.defaultValue;
  const clamped = Math.max(definition.min, Math.min(definition.max, value));
  return definition.step >= 1 ? Math.round(clamped) : clamped;
}

export function normalizeSimpleSynthParameters(
  values: Partial<Record<SimpleSynthParameterId, unknown>> = {},
): SimpleSynthParameterValues {
  return Object.fromEntries(
    (Object.keys(SIMPLE_SYNTH_PARAMETERS) as SimpleSynthParameterId[]).map((id) => [
      id,
      clampSimpleSynthParameter(id, values[id]),
    ]),
  ) as SimpleSynthParameterValues;
}
