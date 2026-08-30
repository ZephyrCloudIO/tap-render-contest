export const BUS_COMPRESSOR_STATE_SCHEMA_VERSION = 2;

export const BUS_COMPRESSOR_KNEE_TYPES = [
  "Hard",
  "Medium",
  "Vintage",
  "Soft",
  "Hard / TCR",
  "Medium / TCR",
  "Vintage / TCR",
  "Soft / TCR",
] as const;

/**
 * Stable parameter contract. `makeup` retains the released ID while its host-facing
 * name follows the reference compressor's "Gain" terminology.
 */
export const BUS_COMPRESSOR_PARAMETERS = {
  threshold: {
    id: "threshold",
    name: "Threshold",
    min: -60,
    max: 0,
    step: 0.1,
    defaultValue: -18,
    unit: "dB",
    curve: "linear",
    automatable: true,
  },
  ratio: {
    id: "ratio",
    name: "Ratio",
    min: 0.4,
    max: 30,
    step: 0.1,
    defaultValue: 4,
    unit: ":1",
    curve: "logarithmic",
    automatable: true,
  },
  makeup: {
    id: "makeup",
    name: "Gain",
    min: -30,
    max: 30,
    step: 0.1,
    defaultValue: 0,
    unit: "dB",
    curve: "linear",
    automatable: true,
  },
  sidechain: {
    id: "sidechain",
    name: "Sidechain Input",
    min: 0,
    max: 1,
    step: 1,
    defaultValue: 0,
    unit: "",
    curve: "linear",
    automatable: false,
  },
  attack: {
    id: "attack",
    name: "Attack",
    min: 0,
    max: 400,
    step: 0.1,
    defaultValue: 10,
    unit: "ms",
    curve: "logarithmic",
    automatable: true,
  },
  release: {
    id: "release",
    name: "Release",
    min: 1,
    max: 4000,
    step: 1,
    defaultValue: 250,
    unit: "ms",
    curve: "logarithmic",
    automatable: true,
  },
  type: {
    id: "type",
    name: "Knee Type",
    min: 0,
    max: 7,
    step: 1,
    defaultValue: 1,
    unit: "",
    curve: "linear",
    automatable: true,
  },
  report_latency: {
    id: "report_latency",
    name: "Report Latency",
    min: 0,
    max: 1,
    step: 1,
    defaultValue: 1,
    unit: "",
    curve: "linear",
    automatable: false,
  },
} as const;

export type BusCompressorParameterId = keyof typeof BUS_COMPRESSOR_PARAMETERS;
export type BusCompressorParameterValues = Record<BusCompressorParameterId, number>;

export const DEFAULT_BUS_COMPRESSOR_PARAMETERS: BusCompressorParameterValues = Object.fromEntries(
  Object.entries(BUS_COMPRESSOR_PARAMETERS).map(([id, definition]) => [
    id,
    definition.defaultValue,
  ]),
) as BusCompressorParameterValues;

export function clampBusCompressorParameter(
  id: BusCompressorParameterId,
  rawValue: unknown,
): number {
  const definition = BUS_COMPRESSOR_PARAMETERS[id];
  const value =
    typeof rawValue === "number" && Number.isFinite(rawValue) ? rawValue : definition.defaultValue;
  const clamped = Math.max(definition.min, Math.min(definition.max, value));
  return definition.step >= 1 ? Math.round(clamped / definition.step) * definition.step : clamped;
}

export function normalizeBusCompressorParameters(
  values: Partial<Record<BusCompressorParameterId, unknown>> = {},
): BusCompressorParameterValues {
  return Object.fromEntries(
    (Object.keys(BUS_COMPRESSOR_PARAMETERS) as BusCompressorParameterId[]).map((id) => [
      id,
      clampBusCompressorParameter(id, values[id]),
    ]),
  ) as BusCompressorParameterValues;
}

/** Converts the released v1 seconds-based envelope to the v2 millisecond contract. */
export function migrateLegacyBusCompressorParameters(
  values: Partial<Record<string, unknown>> = {},
): BusCompressorParameterValues {
  const attack = typeof values.attack === "number" ? values.attack : undefined;
  const release = typeof values.release === "number" ? values.release : undefined;
  const looksLikeV1 =
    !("type" in values) &&
    !("sidechain" in values) &&
    attack !== undefined &&
    release !== undefined &&
    attack <= 1 &&
    release <= 2;
  return normalizeBusCompressorParameters({
    ...DEFAULT_BUS_COMPRESSOR_PARAMETERS,
    ...values,
    ...(looksLikeV1 ? { attack: attack * 1000, release: release * 1000 } : {}),
  });
}
