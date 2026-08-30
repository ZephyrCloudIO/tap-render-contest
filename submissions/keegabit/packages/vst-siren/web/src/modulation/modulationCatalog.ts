export interface ModulationOption {
  id: string;
  label: string;
}

export interface ModulationDestinationGroup {
  id: string;
  label: string;
  items: readonly ModulationOption[];
}

export const MODULATION_SOURCES = [
  { id: "none", label: "---" },
  { id: "mod_wheel", label: "Mod Wheel" },
  { id: "env_1", label: "Env 1" },
  { id: "env_2", label: "Env 2" },
  { id: "env_3", label: "Env 3" },
  { id: "lfo_1", label: "LFO 1" },
  { id: "lfo_2", label: "LFO 2" },
  { id: "lfo_3", label: "LFO 3" },
  { id: "lfo_4", label: "LFO 4" },
  { id: "lfo_5", label: "LFO 5" },
  { id: "lfo_6", label: "LFO 6" },
  { id: "lfo_7", label: "LFO 7" },
  { id: "lfo_8", label: "LFO 8" },
  { id: "velocity", label: "Velo" },
  { id: "note", label: "Note#" },
  { id: "aftertouch", label: "Aftertouch" },
  { id: "poly_aftertouch", label: "Poly Aftertouch" },
  { id: "chaos_1", label: "Chaos 1" },
  { id: "chaos_2", label: "Chaos 2" },
  { id: "noise_osc", label: "Noise OSC" },
  { id: "note_on_random_1", label: "NoteOn Rand 1" },
  { id: "note_on_random_2", label: "NoteOn Rand 2" },
  { id: "note_on_alternate_1", label: "NoteOn Alt." },
  { id: "note_on_alternate_2", label: "NoteOn Alt. 2" },
  { id: "macro_1", label: "Macro 1" },
  { id: "macro_2", label: "Macro 2" },
  { id: "macro_3", label: "Macro 3" },
  { id: "macro_4", label: "Macro 4" },
  { id: "pitch_bend", label: "Pitch Bend" },
  { id: "mpe_x", label: "MPE X (Pan)" },
  { id: "mpe_y", label: "MPE Y (Timbre)" },
  { id: "mpe_z", label: "MPE Z (Pressure)" },
  { id: "release_velocity", label: "Rel. Velo" },
  { id: "fixed", label: "Fixed" },
] as const satisfies readonly ModulationOption[];

const oscillatorDestinations = (oscillator: "a" | "b") => {
  const prefix = oscillator.toUpperCase();
  return [
    { id: `osc_${oscillator}_level`, label: `${prefix} Vol` },
    { id: `osc_${oscillator}_pan`, label: `${prefix} Pan` },
    { id: `osc_${oscillator}_octave`, label: `${prefix} Octave` },
    { id: `osc_${oscillator}_semitone`, label: `${prefix} Semi` },
    { id: `osc_${oscillator}_unison`, label: `${prefix} Unison` },
    { id: `osc_${oscillator}_detune`, label: `${prefix} Uni Detune` },
    { id: `osc_${oscillator}_blend`, label: `${prefix} Uni Blend` },
    { id: `osc_${oscillator}_position`, label: `${prefix} WT Pos` },
    { id: `osc_${oscillator}_random`, label: `${prefix} Rand Phase` },
    { id: `osc_${oscillator}_phase`, label: `${prefix} Phase` },
  ];
};

export const MODULATION_DESTINATIONS = [
  { id: "osc_a", label: "OSC A", items: oscillatorDestinations("a") },
  { id: "osc_b", label: "OSC B", items: oscillatorDestinations("b") },
  {
    id: "noise",
    label: "Noise OSC",
    items: [
      { id: "noise_type", label: "Noise Type" },
      { id: "noise_level", label: "Noise Level" },
      { id: "noise_pitch", label: "Noise Pitch" },
      { id: "noise_pan", label: "Noise Pan" },
      { id: "noise_random", label: "Noise Rand Phase" },
      { id: "noise_phase", label: "Noise Phase" },
    ],
  },
  {
    id: "sub",
    label: "Sub OSC",
    items: [
      { id: "sub_waveform", label: "Sub Osc Wave" },
      { id: "sub_level", label: "Sub Osc Level" },
      { id: "sub_pan", label: "Sub Osc Pan" },
      { id: "sub_octave", label: "Sub Osc Octave" },
    ],
  },
  {
    id: "envelopes",
    label: "Env",
    items: ["amp", "env_2", "env_3"].flatMap((prefix, index) => {
      const name = `Env${index + 1}`;
      return [
        { id: `${prefix}_attack`, label: `${name} Atk` },
        { id: `${prefix}_hold`, label: `${name} Hold` },
        { id: `${prefix}_decay`, label: `${name} Dec` },
        { id: `${prefix}_sustain`, label: `${name} Sus` },
        { id: `${prefix}_release`, label: `${name} Rel` },
      ];
    }),
  },
  {
    id: "filter",
    label: "Filter",
    items: [
      { id: "filter_type", label: "Fil Type" },
      { id: "filter_cutoff", label: "Fil Cutoff" },
      { id: "filter_resonance", label: "Fil Reso" },
      { id: "filter_drive", label: "Fil Drive" },
      { id: "filter_fat", label: "Fil Body" },
      { id: "filter_mix", label: "Fil Mix" },
      { id: "filter_pan", label: "Fil Stereo" },
    ],
  },
  {
    id: "lfos",
    label: "LFOs",
    items: [1, 2, 3, 4].flatMap((index) => [
      { id: `lfo_${index}_rate`, label: `LFO${index} Rate` },
      { id: `lfo_${index}_rise`, label: `LFO${index} Rise` },
      { id: `lfo_${index}_delay`, label: `LFO${index} Delay` },
      { id: `lfo_${index}_smooth`, label: `LFO${index} Smooth` },
    ]),
  },
  {
    id: "global",
    label: "Global",
    items: [{ id: "output_gain", label: "Master Level" }],
  },
] as const satisfies readonly ModulationDestinationGroup[];

export const ALL_MODULATION_DESTINATIONS = MODULATION_DESTINATIONS.flatMap((group) => group.items);

export function modulationSourceLabel(id: string): string {
  return MODULATION_SOURCES.find((source) => source.id === id)?.label ?? "---";
}

export function modulationDestinationLabel(id: string): string {
  return ALL_MODULATION_DESTINATIONS.find((destination) => destination.id === id)?.label ?? id;
}
