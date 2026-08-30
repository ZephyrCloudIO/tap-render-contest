export const TAPE_MACHINE_STATE_SCHEMA_VERSION = 1;
export const TAPE_MACHINE_PARAMETERS = {
  drive: {
    id: "drive",
    name: "Drive",
    min: -12,
    max: 24,
    step: 0.1,
    defaultValue: 6,
    unit: "dB",
    automatable: true,
  },
  saturation: {
    id: "saturation",
    name: "Saturation",
    min: 0,
    max: 100,
    step: 1,
    defaultValue: 45,
    unit: "%",
    automatable: true,
  },
  bias: {
    id: "bias",
    name: "Bias",
    min: -100,
    max: 100,
    step: 1,
    defaultValue: 8,
    unit: "%",
    automatable: true,
  },
  tone: {
    id: "tone",
    name: "Tone",
    min: 0,
    max: 100,
    step: 1,
    defaultValue: 68,
    unit: "%",
    automatable: true,
  },
  wow: {
    id: "wow",
    name: "Wow",
    min: 0,
    max: 100,
    step: 1,
    defaultValue: 14,
    unit: "%",
    automatable: true,
  },
  flutter: {
    id: "flutter",
    name: "Flutter",
    min: 0,
    max: 100,
    step: 1,
    defaultValue: 11,
    unit: "%",
    automatable: true,
  },
  noise: {
    id: "noise",
    name: "Hiss",
    min: -80,
    max: -32,
    step: 1,
    defaultValue: -62,
    unit: "dB",
    automatable: true,
  },
  mix: {
    id: "mix",
    name: "Mix",
    min: 0,
    max: 100,
    step: 1,
    defaultValue: 100,
    unit: "%",
    automatable: true,
  },
  output: {
    id: "output",
    name: "Output",
    min: -18,
    max: 12,
    step: 0.1,
    defaultValue: -2,
    unit: "dB",
    automatable: true,
  },
  degradeBits: {
    id: "degradeBits",
    name: "Degrade",
    min: 4,
    max: 24,
    step: 1,
    defaultValue: 24,
    unit: "bit",
    automatable: true,
  },
  degradePostFilter: {
    id: "degradePostFilter",
    name: "Post filter",
    min: 1000,
    max: 20000,
    step: 100,
    defaultValue: 12600,
    unit: "Hz",
    curve: "logarithmic",
    automatable: true,
  },
} as const;
export type TapeMachineParameterId = keyof typeof TAPE_MACHINE_PARAMETERS;
export type TapeMachineParameterValues = Record<TapeMachineParameterId, number>;
export const DEFAULT_TAPE_MACHINE_PARAMETERS = Object.fromEntries(
  Object.entries(TAPE_MACHINE_PARAMETERS).map(([id, value]) => [id, value.defaultValue]),
) as TapeMachineParameterValues;
export function normalizeTapeMachineParameters(
  values: Partial<Record<TapeMachineParameterId, unknown>> = {},
): TapeMachineParameterValues {
  return Object.fromEntries(
    Object.entries(TAPE_MACHINE_PARAMETERS).map(([id, definition]) => {
      const candidate = values[id as TapeMachineParameterId];
      const value =
        typeof candidate === "number" && Number.isFinite(candidate)
          ? candidate
          : definition.defaultValue;
      return [id, Math.max(definition.min, Math.min(definition.max, value))];
    }),
  ) as TapeMachineParameterValues;
}
export function clampTapeMachineParameter(id: TapeMachineParameterId, value: unknown): number {
  return normalizeTapeMachineParameters({ [id]: value })[id];
}
