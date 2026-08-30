export type SamplerStretchMode =
  | "resample"
  | "stretch"
  | "stretch-pro"
  | "slice-stretch"
  | "slice-map";

export interface SamplerSettings {
  /** Semitone offset applied before playback. */
  pitch: number;
  /** Fine multiplier for rate-based performance changes. */
  multiplier: number;
  /** Playback duration multiplier. Values above 1 make the sample longer. */
  time: number;
  stretchMode: SamplerStretchMode;
  removeDcOffset: boolean;
  reversePolarity: boolean;
  normalize: boolean;
  fadeStereo: boolean;
  reverse: boolean;
  swapStereo: boolean;
  /** Start position as a normalized proportion of the source sample. */
  sampleStart: number;
  /** Length as a normalized proportion of the source remaining after sampleStart. */
  sampleLength: number;
  /** Fade length as a normalized proportion of the processed sample. */
  fadeIn: number;
  /** Fade length as a normalized proportion of the processed sample. */
  fadeOut: number;
  /** Tail-to-head crossfade length as a normalized proportion of the processed sample. */
  crossfade: number;
  /** Normalized silence threshold. Zero disables trimming; one corresponds to -6 dB. */
  trimThreshold: number;
}

export interface SamplerNumberParameterDefinition {
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit: "%" | "dB";
}

export const SAMPLER_PARAMETER_DEFINITIONS = {
  sampleStart: { min: 0, max: 0.99, step: 0.001, defaultValue: 0, unit: "%" },
  sampleLength: { min: 0.01, max: 1, step: 0.001, defaultValue: 1, unit: "%" },
  fadeIn: { min: 0, max: 0.5, step: 0.001, defaultValue: 0, unit: "%" },
  fadeOut: { min: 0, max: 0.5, step: 0.001, defaultValue: 0, unit: "%" },
  crossfade: { min: 0, max: 0.5, step: 0.001, defaultValue: 0, unit: "%" },
  trimThreshold: { min: 0, max: 1, step: 0.001, defaultValue: 0, unit: "dB" },
} as const satisfies Record<string, SamplerNumberParameterDefinition>;

export const DEFAULT_SAMPLER_SETTINGS: SamplerSettings = {
  pitch: 0,
  multiplier: 1,
  time: 1,
  stretchMode: "resample",
  removeDcOffset: false,
  reversePolarity: false,
  normalize: false,
  fadeStereo: false,
  reverse: false,
  swapStereo: false,
  sampleStart: SAMPLER_PARAMETER_DEFINITIONS.sampleStart.defaultValue,
  sampleLength: SAMPLER_PARAMETER_DEFINITIONS.sampleLength.defaultValue,
  fadeIn: SAMPLER_PARAMETER_DEFINITIONS.fadeIn.defaultValue,
  fadeOut: SAMPLER_PARAMETER_DEFINITIONS.fadeOut.defaultValue,
  crossfade: SAMPLER_PARAMETER_DEFINITIONS.crossfade.defaultValue,
  trimThreshold: SAMPLER_PARAMETER_DEFINITIONS.trimThreshold.defaultValue,
};
