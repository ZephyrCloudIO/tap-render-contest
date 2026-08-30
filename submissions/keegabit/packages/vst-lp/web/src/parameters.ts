export const LP_STATE_SCHEMA_VERSION = 1;

export const LP_PARAMETERS = {
  cutoff: {
    id: "cutoff",
    name: "Cutoff",
    min: 20,
    max: 20_000,
    step: 1,
    defaultValue: 8_000,
    unit: "Hz",
    curve: "logarithmic",
    automatable: true,
  },
  resonance: {
    id: "resonance",
    name: "Resonance",
    min: 0.1,
    max: 20,
    step: 0.001,
    defaultValue: Math.SQRT1_2,
    unit: "Q",
    curve: "logarithmic",
    automatable: true,
  },
} as const;

export type LpParameterId = keyof typeof LP_PARAMETERS;
export type LpParameterValues = Record<LpParameterId, number>;

export const DEFAULT_LP_PARAMETERS: LpParameterValues = {
  cutoff: LP_PARAMETERS.cutoff.defaultValue,
  resonance: LP_PARAMETERS.resonance.defaultValue,
};

export function clampLpParameter(id: LpParameterId, rawValue: unknown): number {
  const definition = LP_PARAMETERS[id];
  const value = typeof rawValue === "number" && Number.isFinite(rawValue) ? rawValue : definition.defaultValue;
  return Math.max(definition.min, Math.min(definition.max, value));
}

export function normalizeLpParameters(
  values: Partial<Record<LpParameterId, unknown>> = {},
): LpParameterValues {
  return {
    cutoff: clampLpParameter("cutoff", values.cutoff),
    resonance: clampLpParameter("resonance", values.resonance),
  };
}
