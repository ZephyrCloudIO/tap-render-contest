export const DELAY_STATE_SCHEMA_VERSION = 1;

export const FEEDBACK_MODES = ["Normal", "Inverted", "Ping Pong"] as const;
export type FeedbackMode = (typeof FEEDBACK_MODES)[number];

export const DELAY_TIME_TICKS_PER_STEP = 48;
export const DELAY_TIME_PRESETS = [
  { label: "1/2", value: 8 },
  { label: "1/4", value: 4 },
  { label: "1/8", value: 2 },
  { label: "1/16", value: 1 },
  { label: "1/2 dotted", value: 12 },
  { label: "1/4 dotted", value: 6 },
  { label: "1/8 dotted", value: 3 },
  { label: "1/16 dotted", value: 1.5 },
  { label: "1/2 triplet", value: 5 + 16 / DELAY_TIME_TICKS_PER_STEP },
  { label: "1/4 triplet", value: 2 + 32 / DELAY_TIME_TICKS_PER_STEP },
  { label: "1/8 triplet", value: 1 + 16 / DELAY_TIME_TICKS_PER_STEP },
  { label: "1/16 triplet", value: 32 / DELAY_TIME_TICKS_PER_STEP },
] as const;

export const DELAY_PARAMETERS = {
  input_pan: {
    id: "input_pan",
    name: "Input Pan",
    min: -1,
    max: 1,
    step: 0.01,
    defaultValue: 0,
    unit: "",
  },
  input_vol: {
    id: "input_vol",
    name: "Input Volume",
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 1,
    unit: "%",
  },
  feedback_mode: {
    id: "feedback_mode",
    name: "Feedback Mode",
    min: 0,
    max: 2,
    step: 1,
    defaultValue: 0,
    unit: "",
  },
  feedback_vol: {
    id: "feedback_vol",
    name: "Feedback Volume",
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.35,
    unit: "%",
  },
  feedback_cut: {
    id: "feedback_cut",
    name: "Feedback Cutoff",
    min: 20,
    max: 20_000,
    step: 1,
    defaultValue: 6_500,
    unit: "Hz",
  },
  time: {
    id: "time",
    name: "Time",
    min: 1 / DELAY_TIME_TICKS_PER_STEP,
    max: 16,
    step: 1 / DELAY_TIME_TICKS_PER_STEP,
    defaultValue: 4,
    unit: "steps",
  },
  offset: {
    id: "offset",
    name: "Stereo Offset",
    min: -500,
    max: 500,
    step: 1,
    defaultValue: 0,
    unit: "ms",
  },
  dry_vol: {
    id: "dry_vol",
    name: "Dry Volume",
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 1,
    unit: "%",
  },
} as const;

export type DelayParameterId = keyof typeof DELAY_PARAMETERS;
export type DelayParameterValues = Record<DelayParameterId, number>;

export const DEFAULT_DELAY_PARAMETERS: DelayParameterValues = {
  input_pan: DELAY_PARAMETERS.input_pan.defaultValue,
  input_vol: DELAY_PARAMETERS.input_vol.defaultValue,
  feedback_mode: DELAY_PARAMETERS.feedback_mode.defaultValue,
  feedback_vol: DELAY_PARAMETERS.feedback_vol.defaultValue,
  feedback_cut: DELAY_PARAMETERS.feedback_cut.defaultValue,
  time: DELAY_PARAMETERS.time.defaultValue,
  offset: DELAY_PARAMETERS.offset.defaultValue,
  dry_vol: DELAY_PARAMETERS.dry_vol.defaultValue,
};

export function clampDelayParameter(id: DelayParameterId, rawValue: unknown): number {
  const definition = DELAY_PARAMETERS[id];
  const value =
    typeof rawValue === "number" && Number.isFinite(rawValue) ? rawValue : definition.defaultValue;
  const clamped = Math.max(definition.min, Math.min(definition.max, value));
  if (id === "feedback_mode") return Math.round(clamped);
  if (id === "time")
    return Math.round(clamped * DELAY_TIME_TICKS_PER_STEP) / DELAY_TIME_TICKS_PER_STEP;
  return clamped;
}

export function normalizeDelayParameters(
  values: Partial<Record<DelayParameterId, unknown>> = {},
): DelayParameterValues {
  return Object.fromEntries(
    (Object.keys(DELAY_PARAMETERS) as DelayParameterId[]).map((id) => [
      id,
      clampDelayParameter(id, values[id]),
    ]),
  ) as DelayParameterValues;
}

export function normalizeDelayTempo(rawValue: unknown): number {
  const value = typeof rawValue === "number" && Number.isFinite(rawValue) ? rawValue : 120;
  return Math.max(30, Math.min(300, value));
}

export function formatDelayTime(value: number): string {
  const totalTicks = Math.round(
    Math.max(DELAY_PARAMETERS.time.min, Math.min(DELAY_PARAMETERS.time.max, value)) *
      DELAY_TIME_TICKS_PER_STEP,
  );
  const steps = Math.floor(totalTicks / DELAY_TIME_TICKS_PER_STEP);
  const ticks = totalTicks % DELAY_TIME_TICKS_PER_STEP;
  return `${steps}:${ticks.toString().padStart(2, "0")}`;
}

export function snapDelayTime(value: number): number {
  return clampDelayParameter("time", value);
}
