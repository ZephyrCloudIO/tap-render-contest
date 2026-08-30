export const FRACTURE_STATE_SCHEMA_VERSION = 1;
export const FRACTURE_BAND_COUNT = 8;

export const FRACTURE_ALGORITHMS = [
  { name: "Bypass", controls: [] },
  { name: "Fuzz", controls: ["Amount"] },
  { name: "Saturate", controls: ["Amount"] },
  { name: "Distort", controls: ["Amount", "Gain"] },
  { name: "Clip", controls: ["Gain", "Low", "High"] },
  { name: "Warp", controls: ["Frequency"] },
  { name: "Degrade", controls: ["Rate", "Bits", "Error"] },
  { name: "Ring Mod", controls: ["Amount", "Frequency", "Shape"] },
  { name: "Cross Noise", controls: ["Amount", "Frequency", "Q"] },
  { name: "Octaver", controls: ["Dry", "Sub", "Upper"] },
  { name: "Wavy", controls: ["Amount", "Frequency"] },
  { name: "Rectify", controls: ["Slope", "Round"] },
  { name: "Tube Clip", controls: ["Drive", "Bite", "Mix"] },
  { name: "Reverse Rage", controls: ["Threshold", "Decay", "Gain"] },
  { name: "Tanh", controls: ["Drive"] },
  { name: "Asym Tanh", controls: ["Drive", "Offset"] },
  { name: "Overdrive", controls: ["Drive"] },
  { name: "Polynomial", controls: ["Drive", "Feedback"] },
  { name: "Linear Distort", controls: ["Drive", "Bias"] },
  { name: "Sine Drive", controls: ["Drive"] },
  { name: "Variable Clip", controls: ["Drive", "Hardness"] },
  { name: "Gloubi", controls: ["Drive"] },
  { name: "Pedal +", controls: ["Distortion"] },
  { name: "Soft Clip", controls: ["Amount"] },
  { name: "Cubic NLD", controls: ["Drive", "Offset"] },
  { name: "Wavefold", controls: ["Drive", "Symmetry"] },
  { name: "Chebyshev", controls: ["Order", "Drive"] },
  { name: "Bitwise", controls: ["Operation", "Mask", "Bits"] },
  { name: "Slew Limit", controls: ["Rise", "Fall"] },
  { name: "Comparator", controls: ["Frequency", "Threshold"] },
  { name: "Diode Clip", controls: ["Drive", "Asymmetry"] },
  { name: "Feedback FM", controls: ["Drive", "Feedback"] },
  { name: "Fractal", controls: ["Iterations", "Escape"] },
  { name: "Dropout", controls: ["Threshold", "Density"] },
  { name: "Shapeshift", controls: ["Positive", "Negative"] },
  { name: "Phase Distort", controls: ["Amount", "Resonance"] },
  { name: "Stutter", controls: ["Size", "Rate", "Decay"] },
  { name: "Erosion", controls: ["Frequency", "Amount"] },
] as const;

export const FRACTURE_FILTER_TYPES = [
  "Bypass",
  "Low Pass 12",
  "Low Pass 24",
  "High Pass 12",
  "High Pass 24",
  "Band Pass 12",
  "Band Pass 24",
  "Notch",
  "OTA Low",
  "OTA High",
  "Ladder Band",
  "Color Pod",
] as const;

export interface FractureParameterDefinition {
  id: string;
  name: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit: string;
  curve?: "linear" | "logarithmic";
  automatable: true;
  discrete?: true;
}

type GlobalParameterId =
  | "mode"
  | "band_count"
  | "input_gain"
  | "oversampling"
  | "engine_mix"
  | "filter_type"
  | "filter_cutoff"
  | "filter_resonance"
  | "compressor_enabled"
  | "compressor_threshold"
  | "compressor_ratio"
  | "compressor_attack"
  | "compressor_release"
  | "compressor_makeup"
  | "sidechain_hpf"
  | "feedback_amount"
  | "feedback_attack"
  | "feedback_decay"
  | "agc_enabled"
  | "dc_block"
  | "bypass"
  | "output_gain";
type BandIndex = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
type BandParameterSuffix =
  | "algorithm"
  | "control_a"
  | "control_b"
  | "control_c"
  | "gain"
  | "mute"
  | "solo";
type BandParameterId = `band_${BandIndex}_${BandParameterSuffix}`;
type CrossoverParameterId = `crossover_${1 | 2 | 3 | 4 | 5 | 6 | 7}`;
export type FractureParameterId = GlobalParameterId | BandParameterId | CrossoverParameterId;
export type FractureParameterValues = Record<FractureParameterId, number>;

const definition = (
  id: FractureParameterId,
  name: string,
  min: number,
  max: number,
  step: number,
  defaultValue: number,
  unit = "",
  options: Pick<FractureParameterDefinition, "curve" | "discrete"> = {},
): FractureParameterDefinition => ({
  id,
  name,
  min,
  max,
  step,
  defaultValue,
  unit,
  automatable: true,
  ...options,
});

const globalDefinitions: FractureParameterDefinition[] = [
  definition("mode", "Engine mode", 0, 1, 1, 0, "", { discrete: true }),
  definition("band_count", "Band count", 1, 8, 1, 4, "bands", { discrete: true }),
  definition("input_gain", "Input", -40, 12, 0.1, 0, "dB"),
  definition("oversampling", "Oversampling", 0, 2, 1, 1, "", { discrete: true }),
  definition("engine_mix", "Engine mix", 0, 100, 1, 100, "%"),
  definition("filter_type", "Filter type", 0, 11, 1, 0, "", { discrete: true }),
  definition("filter_cutoff", "Filter cutoff", 20, 20000, 1, 12000, "Hz", { curve: "logarithmic" }),
  definition("filter_resonance", "Filter resonance", 0.1, 12, 0.01, 0.71, "Q", {
    curve: "logarithmic",
  }),
  definition("compressor_enabled", "Compressor", 0, 1, 1, 1, "", { discrete: true }),
  definition("compressor_threshold", "Compressor threshold", -60, 0, 0.1, -18, "dB"),
  definition("compressor_ratio", "Compressor ratio", 1, 20, 0.1, 4, ":1"),
  definition("compressor_attack", "Compressor attack", 0.1, 100, 0.1, 8, "ms", {
    curve: "logarithmic",
  }),
  definition("compressor_release", "Compressor release", 10, 1000, 1, 120, "ms", {
    curve: "logarithmic",
  }),
  definition("compressor_makeup", "Compressor makeup", 0, 30, 0.1, 3, "dB"),
  definition("sidechain_hpf", "Sidechain high-pass", 20, 1000, 1, 90, "Hz", {
    curve: "logarithmic",
  }),
  definition("feedback_amount", "Feedback amount", 0, 95, 0.1, 0, "%"),
  definition("feedback_attack", "Feedback attack", 0.1, 1000, 0.1, 20, "ms", {
    curve: "logarithmic",
  }),
  definition("feedback_decay", "Feedback decay", 10, 2000, 1, 350, "ms", { curve: "logarithmic" }),
  definition("agc_enabled", "Auto gain", 0, 1, 1, 0, "", { discrete: true }),
  definition("dc_block", "DC block", 0, 1, 1, 1, "", { discrete: true }),
  definition("bypass", "Bypass", 0, 1, 1, 0, "", { discrete: true }),
  definition("output_gain", "Output", -60, 12, 0.1, -3, "dB"),
];

const crossoverDefaults = [120, 350, 900, 2200, 5200, 10000, 16000];
const crossoverDefinitions = crossoverDefaults.map((defaultValue, index) =>
  definition(
    `crossover_${index + 1}` as CrossoverParameterId,
    `Crossover ${index + 1}`,
    60,
    20000,
    1,
    defaultValue,
    "Hz",
    { curve: "logarithmic" },
  ),
);

const bandAlgorithms = [2, 16, 25, 6, 14, 30, 37, 19];
const bandDefinitions = Array.from({ length: FRACTURE_BAND_COUNT }, (_, offset) => {
  const band = (offset + 1) as BandIndex;
  const makeId = (suffix: BandParameterSuffix) => `band_${band}_${suffix}` as BandParameterId;
  return [
    definition(
      makeId("algorithm"),
      `Band ${band} algorithm`,
      0,
      FRACTURE_ALGORITHMS.length - 1,
      1,
      bandAlgorithms[offset],
      "",
      { discrete: true },
    ),
    definition(makeId("control_a"), `Band ${band} control A`, 0, 100, 0.1, 42, "%"),
    definition(makeId("control_b"), `Band ${band} control B`, 0, 100, 0.1, 50, "%"),
    definition(makeId("control_c"), `Band ${band} control C`, 0, 100, 0.1, 50, "%"),
    definition(makeId("gain"), `Band ${band} gain`, -80, 12, 0.1, 0, "dB"),
    definition(makeId("mute"), `Band ${band} mute`, 0, 1, 1, 0, "", { discrete: true }),
    definition(makeId("solo"), `Band ${band} solo`, 0, 1, 1, 0, "", { discrete: true }),
  ];
}).flat();

export const FRACTURE_PARAMETERS = Object.fromEntries(
  [...globalDefinitions, ...crossoverDefinitions, ...bandDefinitions].map((parameter) => [
    parameter.id,
    parameter,
  ]),
) as Record<FractureParameterId, FractureParameterDefinition>;

export const FRACTURE_PARAMETER_IDS = [
  "mode",
  "band_count",
  "input_gain",
  "oversampling",
  "engine_mix",
  "filter_type",
  "filter_cutoff",
  "filter_resonance",
  "compressor_enabled",
  "compressor_threshold",
  "compressor_ratio",
  "compressor_attack",
  "compressor_release",
  "compressor_makeup",
  "sidechain_hpf",
  "feedback_amount",
  "feedback_attack",
  "feedback_decay",
  "agc_enabled",
  "dc_block",
  "bypass",
  "output_gain",
  "crossover_1",
  "crossover_2",
  "crossover_3",
  "crossover_4",
  "crossover_5",
  "crossover_6",
  "crossover_7",
  "band_1_algorithm",
  "band_1_control_a",
  "band_1_control_b",
  "band_1_control_c",
  "band_1_gain",
  "band_1_mute",
  "band_1_solo",
  "band_2_algorithm",
  "band_2_control_a",
  "band_2_control_b",
  "band_2_control_c",
  "band_2_gain",
  "band_2_mute",
  "band_2_solo",
  "band_3_algorithm",
  "band_3_control_a",
  "band_3_control_b",
  "band_3_control_c",
  "band_3_gain",
  "band_3_mute",
  "band_3_solo",
  "band_4_algorithm",
  "band_4_control_a",
  "band_4_control_b",
  "band_4_control_c",
  "band_4_gain",
  "band_4_mute",
  "band_4_solo",
  "band_5_algorithm",
  "band_5_control_a",
  "band_5_control_b",
  "band_5_control_c",
  "band_5_gain",
  "band_5_mute",
  "band_5_solo",
  "band_6_algorithm",
  "band_6_control_a",
  "band_6_control_b",
  "band_6_control_c",
  "band_6_gain",
  "band_6_mute",
  "band_6_solo",
  "band_7_algorithm",
  "band_7_control_a",
  "band_7_control_b",
  "band_7_control_c",
  "band_7_gain",
  "band_7_mute",
  "band_7_solo",
  "band_8_algorithm",
  "band_8_control_a",
  "band_8_control_b",
  "band_8_control_c",
  "band_8_gain",
  "band_8_mute",
  "band_8_solo",
] as const satisfies readonly FractureParameterId[];
export const DEFAULT_FRACTURE_PARAMETERS = Object.fromEntries(
  Object.entries(FRACTURE_PARAMETERS).map(([id, value]) => [id, value.defaultValue]),
) as FractureParameterValues;

export function normalizeFractureParameters(
  values: Partial<Record<FractureParameterId, unknown>> = {},
): FractureParameterValues {
  return Object.fromEntries(
    FRACTURE_PARAMETER_IDS.map((id) => {
      const parameter = FRACTURE_PARAMETERS[id];
      const candidate = values[id];
      const finite =
        typeof candidate === "number" && Number.isFinite(candidate)
          ? candidate
          : parameter.defaultValue;
      const clamped = Math.max(parameter.min, Math.min(parameter.max, finite));
      return [id, parameter.discrete ? Math.round(clamped) : clamped];
    }),
  ) as FractureParameterValues;
}

export function clampFractureParameter(id: FractureParameterId, value: unknown): number {
  return normalizeFractureParameters({ [id]: value })[id];
}

export function fractureBandParameterId(
  band: BandIndex,
  suffix: BandParameterSuffix,
): BandParameterId {
  return `band_${band}_${suffix}`;
}
