export const SIREN_STATE_SCHEMA_VERSION = 9;

export interface SirenWamParameterDefinition {
  id: string;
  label: string;
  defaultValue: number;
  minValue: number;
  maxValue: number;
  units: string;
  discreteStep: number;
}

function parameter(
  id: string,
  label: string,
  defaultValue: number,
  minValue: number,
  maxValue: number,
  units = "",
  discreteStep = 0,
): SirenWamParameterDefinition {
  return { id, label, defaultValue, minValue, maxValue, units, discreteStep };
}

const sourceParameters = [
  parameter("osc_a_enabled", "Oscillator A enabled", 1, 0, 1, "", 1),
  parameter("osc_b_enabled", "Oscillator B enabled", 0, 0, 1, "", 1),
  parameter("osc_a_wavetable", "Oscillator A wavetable", 2, 0, 11, "", 1),
  parameter("osc_b_wavetable", "Oscillator B wavetable", 2, 0, 11, "", 1),
  parameter("osc_a_position", "Oscillator A position", 1, 0, 1),
  parameter("osc_b_position", "Oscillator B position", 1, 0, 1),
  parameter("osc_a_level", "Oscillator A level", 0.8, 0, 1),
  parameter("osc_b_level", "Oscillator B level", 0.48, 0, 1),
  parameter("osc_a_octave", "Oscillator A octave", 0, -4, 4, "oct", 1),
  parameter("osc_b_octave", "Oscillator B octave", 0, -4, 4, "oct", 1),
  parameter("osc_a_semitone", "Oscillator A semitone", 0, -12, 12, "st", 1),
  parameter("osc_b_semitone", "Oscillator B semitone", 0, -12, 12, "st", 1),
  parameter("osc_a_unison", "Oscillator A unison", 1, 1, 16, "voices", 1),
  parameter("osc_b_unison", "Oscillator B unison", 1, 1, 16, "voices", 1),
  parameter("osc_a_detune", "Oscillator A detune", 0.18, 0, 1),
  parameter("osc_b_detune", "Oscillator B detune", 0.27, 0, 1),
  parameter("osc_a_blend", "Oscillator A unison blend", 0.74, 0, 1),
  parameter("osc_b_blend", "Oscillator B unison blend", 0.58, 0, 1),
  parameter("osc_a_phase", "Oscillator A phase", 0.5, 0, 1),
  parameter("osc_b_phase", "Oscillator B phase", 0.35, 0, 1),
  parameter("osc_a_random", "Oscillator A random phase", 0.12, 0, 1),
  parameter("osc_b_random", "Oscillator B random phase", 0.34, 0, 1),
  parameter("osc_a_pan", "Oscillator A pan", 0, -1, 1),
  parameter("osc_b_pan", "Oscillator B pan", 0, -1, 1),
  parameter("sub_enabled", "Sub oscillator enabled", 0, 0, 1, "", 1),
  parameter("sub_waveform", "Sub oscillator waveform", 0, 0, 5, "wave", 1),
  parameter("sub_octave", "Sub oscillator octave", -1, -4, 2, "oct", 1),
  parameter("sub_pan", "Sub oscillator pan", 0, -1, 1),
  parameter("sub_level", "Sub oscillator level", 0.2, 0, 1),
  parameter("noise_enabled", "Noise oscillator enabled", 0, 0, 1, "", 1),
  parameter("noise_type", "Noise texture", 0, 0, 7, "texture", 1),
  parameter("noise_phase", "Noise start phase", 0.42, 0, 1),
  parameter("noise_random", "Noise random phase", 0.56, 0, 1),
  parameter("noise_pitch", "Noise pitch", 0, -24, 24, "st", 1),
  parameter("noise_pan", "Noise pan", 0, -1, 1),
  parameter("noise_level", "Noise level", 0.08, 0, 1),
  parameter("filter_enabled", "Filter enabled", 0, 0, 1, "", 1),
  parameter("filter_type", "Filter type", 0, 0, 5, "shape", 1),
  parameter("filter_cutoff", "Filter cutoff", 12400, 20, 20000, "Hz"),
  parameter("filter_resonance", "Filter resonance", 0.24, 0, 1),
  parameter("filter_pan", "Filter pan", 0, -1, 1),
  parameter("filter_drive", "Filter drive", 0.08, 0, 1),
  parameter("filter_fat", "Filter body", 0.12, 0, 1),
  parameter("filter_mix", "Filter mix", 1, 0, 1),
  parameter("filter_route_a", "Route oscillator A", 1, 0, 1, "", 1),
  parameter("filter_route_b", "Route oscillator B", 1, 0, 1, "", 1),
  parameter("filter_route_noise", "Route noise", 0, 0, 1, "", 1),
  parameter("filter_route_sub", "Route sub", 1, 0, 1, "", 1),
  parameter("amp_attack", "Envelope attack", 0.0005, 0.0005, 4, "s"),
  parameter("amp_hold", "Envelope hold", 0, 0, 2, "s"),
  parameter("amp_decay", "Envelope decay", 1, 0.001, 4, "s"),
  parameter("amp_sustain", "Envelope sustain", 1, 0, 1),
  parameter("amp_release", "Envelope release", 0.015, 0.001, 6, "s"),
  parameter("env_2_attack", "Envelope 2 attack", 0.08, 0.0005, 4, "s"),
  parameter("env_2_hold", "Envelope 2 hold", 0, 0, 2, "s"),
  parameter("env_2_decay", "Envelope 2 decay", 0.72, 0.001, 4, "s"),
  parameter("env_2_sustain", "Envelope 2 sustain", 0.35, 0, 1),
  parameter("env_2_release", "Envelope 2 release", 0.64, 0.001, 6, "s"),
  parameter("env_3_attack", "Envelope 3 attack", 0.24, 0.0005, 4, "s"),
  parameter("env_3_hold", "Envelope 3 hold", 0, 0, 2, "s"),
  parameter("env_3_decay", "Envelope 3 decay", 1.1, 0.001, 4, "s"),
  parameter("env_3_sustain", "Envelope 3 sustain", 0.16, 0, 1),
  parameter("env_3_release", "Envelope 3 release", 1.4, 0.001, 6, "s"),
  parameter("macro_1", "Macro 1", 0, 0, 1),
  parameter("macro_2", "Macro 2", 0, 0, 1),
  parameter("macro_3", "Macro 3", 0, 0, 1),
  parameter("macro_4", "Macro 4", 0, 0, 1),
  parameter("portamento_time", "Portamento time", 0.08, 0, 2, "s"),
  parameter("output_gain", "Master output", -6, -48, 6, "dB"),
];

const lfoParameters = Array.from({ length: 4 }, (_, index) => {
  const lfo = index + 1;
  const prefix = `lfo_${lfo}`;
  return [
    parameter(`${prefix}_rate`, `LFO ${lfo} rate`, 2, 0.01, 20, "Hz"),
    parameter(`${prefix}_mode`, `LFO ${lfo} mode`, 2, 0, 2, "", 1),
    parameter(`${prefix}_bpm`, `LFO ${lfo} tempo sync`, 1, 0, 1, "", 1),
    parameter(`${prefix}_anchor`, `LFO ${lfo} anchor`, 1, 0, 1, "", 1),
    parameter(`${prefix}_triplet`, `LFO ${lfo} triplet`, 0, 0, 1, "", 1),
    parameter(`${prefix}_dotted`, `LFO ${lfo} dotted`, 0, 0, 1, "", 1),
    parameter(`${prefix}_rise`, `LFO ${lfo} rise`, 0, 0, 4, "s"),
    parameter(`${prefix}_delay`, `LFO ${lfo} delay`, 0, 0, 4, "s"),
    parameter(`${prefix}_smooth`, `LFO ${lfo} smoothing`, 0, 0, 1),
  ];
}).flat();

export const SIREN_WAM_PARAMETERS: readonly SirenWamParameterDefinition[] = [
  ...sourceParameters,
  ...lfoParameters,
];

export const SIREN_WAM_PARAMETER_IDS = SIREN_WAM_PARAMETERS.map(({ id }) => id);
