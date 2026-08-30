import {
  createAssistantClip,
  createAssistantTrack,
  type GridlineEditOperation,
  type NoteInput,
} from "./assistantProtocol";
import {
  type AudioPluginType,
  type DawProject,
  MAX_BARS,
  type MidiNote,
  type SynthInstrumentType,
  type TrackKind,
} from "./model";

export const MUSICAL_KEYS = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
] as const;

export const MUSICAL_MODES = [
  "major",
  "minor",
  "dorian",
  "mixolydian",
  "major-pentatonic",
  "minor-pentatonic",
] as const;

export type MusicalKey = (typeof MUSICAL_KEYS)[number];
export type MusicalMode = (typeof MUSICAL_MODES)[number];

const SCALE_INTERVALS: Record<MusicalMode, readonly number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  "major-pentatonic": [0, 2, 4, 7, 9],
  "minor-pentatonic": [0, 3, 5, 7, 10],
};

export interface ChordProgressionInput {
  key: MusicalKey;
  mode: "major" | "minor" | "dorian" | "mixolydian";
  degrees: number[];
  octave?: number;
  barsPerChord?: number;
  repeats?: number;
  chordType?: "triad" | "seventh" | "power";
  inversion?: 0 | 1 | 2 | 3;
  voicing?: "close" | "open";
  velocity?: number;
}

export interface ArpeggioInput extends Omit<ChordProgressionInput, "voicing"> {
  rateSteps?: number;
  gate?: number;
  octaves?: number;
  pattern?: "up" | "down" | "up-down" | "outside-in" | "random";
  seed?: string;
}

export interface MelodyInput {
  key: MusicalKey;
  mode: MusicalMode;
  bars?: number;
  octave?: number;
  density?: number;
  rhythm?: "eighths" | "sixteenths" | "syncopated" | "sparse";
  contour?: "rising" | "falling" | "arch" | "wave" | "random";
  motifDegrees?: number[];
  velocity?: number;
  seed?: string;
}

export interface SongScaffoldInput {
  title: string;
  bpm: number;
  sections: Array<{ name: string; bars: number }>;
  tracks: Array<{
    name: string;
    kind: TrackKind;
    instrument?: SynthInstrumentType;
  }>;
  replaceExisting?: boolean;
}

export interface CompleteSongInput {
  title: string;
  bpm: number;
  key: MusicalKey;
  mode: "major" | "minor" | "dorian" | "mixolydian";
  degrees: number[];
  sections: Array<{ name: string; bars: number }>;
  style?: "pop" | "house" | "hip-hop" | "techno" | "ambient";
  replaceExisting?: boolean;
}

export interface EffectChainStage {
  pluginType: AudioPluginType;
  parameters: Record<string, number>;
  purpose: string;
}

export interface EffectChainRecipe {
  id: string;
  name: string;
  recommendedFor: string[];
  description: string;
  stages: EffectChainStage[];
}

export const EFFECT_CHAIN_RECIPES: readonly EffectChainRecipe[] = [
  {
    id: "drum-bus-punch",
    name: "Drum Bus Punch",
    recommendedFor: ["drums", "percussion", "drum bus"],
    description: "Controlled transients, gentle glue, and subtle tape density.",
    stages: [
      {
        pluginType: "compressor",
        parameters: { threshold: -14, ratio: 4, attack: 25, release: 180, makeup: 1.5, type: 1 },
        purpose: "Preserve the attack while controlling peaks.",
      },
      {
        pluginType: "tape-machine",
        parameters: { drive: 3, saturation: 24, tone: 60, mix: 35, output: -1 },
        purpose: "Add density without flattening the groove.",
      },
    ],
  },
  {
    id: "bass-focus",
    name: "Bass Focus",
    recommendedFor: ["bass", "sub", "low synth"],
    description: "Tames high-frequency clutter and keeps low notes dynamically stable.",
    stages: [
      {
        pluginType: "filter",
        parameters: { cutoff: 4200, resonance: 0.65 },
        purpose: "Leave room for leads and percussion above the bass.",
      },
      {
        pluginType: "compressor",
        parameters: { threshold: -20, ratio: 3, attack: 30, release: 160, makeup: 1, type: 2 },
        purpose: "Even out the note envelope while retaining articulation.",
      },
      {
        pluginType: "tape-machine",
        parameters: { drive: 2, saturation: 18, tone: 58, mix: 25, output: -1 },
        purpose: "Add restrained harmonics so the bass translates on small speakers.",
      },
    ],
  },
  {
    id: "synth-space",
    name: "Synth Space",
    recommendedFor: ["lead", "pad", "pluck", "keys"],
    description: "A filtered ping-pong echo feeding a short, controlled stereo room.",
    stages: [
      {
        pluginType: "filter",
        parameters: { cutoff: 7800, resonance: 0.75 },
        purpose: "Soften the source before it reaches the ambience stages.",
      },
      {
        pluginType: "delay",
        parameters: {
          input_vol: 0.62,
          feedback_mode: 2,
          feedback_vol: 0.28,
          feedback_cut: 6500,
          time: 2,
          offset: 18,
          dry_vol: 1,
        },
        purpose: "Create rhythmic width without overwhelming the dry signal.",
      },
      {
        pluginType: "reverb",
        parameters: {
          high_cut: 11000,
          low_cut: 180,
          predelay_ms: 18,
          room_size: 0.58,
          decay_s: 2.8,
          dry_level: 1,
          early_level: 0.3,
          wet_level: 0.24,
          stereo_separation: 0.35,
        },
        purpose: "Place the echoes in a coherent room with a clear dry center.",
      },
    ],
  },
  {
    id: "lo-fi-motion",
    name: "Lo-Fi Motion",
    recommendedFor: ["keys", "samples", "pads", "creative bus"],
    description: "Tape movement and restrained multiband color followed by tonal cleanup.",
    stages: [
      {
        pluginType: "tape-machine",
        parameters: {
          drive: 4,
          saturation: 48,
          bias: 10,
          tone: 45,
          wow: 26,
          flutter: 17,
          noise: -50,
          mix: 65,
          output: -2,
          degradeBits: 16,
          degradePostFilter: 9800,
        },
        purpose: "Introduce pitch movement, grain, and softened transients.",
      },
      {
        pluginType: "fracture",
        parameters: {
          band_count: 3,
          input_gain: 0,
          engine_mix: 28,
          feedback_amount: 4,
          output_gain: -1,
        },
        purpose: "Add low-level multiband texture without dominating the source.",
      },
      {
        pluginType: "filter",
        parameters: { cutoff: 9200, resonance: 0.55 },
        purpose: "Round off distortion products and keep the result mixable.",
      },
    ],
  },
  {
    id: "master-glue",
    name: "Master Glue",
    recommendedFor: ["master", "mix bus"],
    description: "Conservative bus compression and tape color with headroom preserved.",
    stages: [
      {
        pluginType: "compressor",
        parameters: { threshold: -10, ratio: 2, attack: 30, release: 300, makeup: 0, type: 3 },
        purpose: "Gently stabilize the mix without audible pumping.",
      },
      {
        pluginType: "tape-machine",
        parameters: { drive: 1.5, saturation: 14, tone: 62, mix: 20, output: -1 },
        purpose: "Add a small amount of cohesion while retaining headroom.",
      },
    ],
  },
] as const;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function scalePitch(rootPitch: number, mode: MusicalMode, degree: number): number {
  const intervals = SCALE_INTERVALS[mode];
  const zeroBased = degree - 1;
  const octave = Math.floor(zeroBased / intervals.length);
  const index = ((zeroBased % intervals.length) + intervals.length) % intervals.length;
  return rootPitch + octave * 12 + intervals[index];
}

function rootPitch(key: MusicalKey, octave: number): number {
  return 12 * (clamp(Math.round(octave), 0, 8) + 1) + MUSICAL_KEYS.indexOf(key);
}

function seededRandom(seed: string): () => number {
  let state = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    state ^= seed.charCodeAt(index);
    state = Math.imul(state, 16777619);
  }
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

function chordPitches(input: ChordProgressionInput, degree: number): number[] {
  const mode = input.mode;
  const base = rootPitch(input.key, input.octave ?? 3);
  const offsets =
    input.chordType === "power"
      ? [0, 4, 7]
      : input.chordType === "seventh"
        ? [0, 2, 4, 6]
        : [0, 2, 4];
  const pitches = offsets.map((offset) => scalePitch(base, mode, degree + offset));
  const inversion = clamp(Math.round(input.inversion ?? 0), 0, pitches.length - 1);
  for (let index = 0; index < inversion; index += 1) {
    const pitch = pitches.shift();
    if (pitch !== undefined) pitches.push(pitch + 12);
  }
  if (input.voicing === "open" && pitches.length >= 3) pitches[1] += 12;
  return pitches.map((pitch) => clamp(Math.round(pitch), 0, 127)).sort((a, b) => a - b);
}

export function generateChordProgression(input: ChordProgressionInput): NoteInput[] {
  const degrees = input.degrees.length ? input.degrees : [1, 5, 6, 4];
  const duration = clamp(input.barsPerChord ?? 1, 0.25, 8) * 16;
  const repeats = clamp(Math.round(input.repeats ?? 1), 1, 32);
  const velocity = clamp(input.velocity ?? 0.72, 0.01, 1);
  const notes: NoteInput[] = [];
  for (let repeat = 0; repeat < repeats; repeat += 1) {
    for (const [index, degree] of degrees.entries()) {
      const step = (repeat * degrees.length + index) * duration;
      for (const pitch of chordPitches(input, degree)) {
        notes.push({ step, pitch, lengthSteps: duration, velocity });
      }
    }
  }
  return notes;
}

function orderedArpeggioPitches(
  pitches: number[],
  pattern: NonNullable<ArpeggioInput["pattern"]>,
  random: () => number,
): number[] {
  const ascending = [...pitches].sort((a, b) => a - b);
  if (pattern === "down") return [...ascending].reverse();
  if (pattern === "up-down") return [...ascending, ...ascending.slice(1, -1).reverse()];
  if (pattern === "outside-in") {
    const result: number[] = [];
    let low = 0;
    let high = ascending.length - 1;
    while (low <= high) {
      result.push(ascending[low]);
      if (low !== high) result.push(ascending[high]);
      low += 1;
      high -= 1;
    }
    return result;
  }
  if (pattern === "random") {
    const result = [...ascending];
    for (let index = result.length - 1; index > 0; index -= 1) {
      const target = Math.floor(random() * (index + 1));
      [result[index], result[target]] = [result[target], result[index]];
    }
    return result;
  }
  return ascending;
}

export function generateArpeggio(input: ArpeggioInput): NoteInput[] {
  const degrees = input.degrees.length ? input.degrees : [1, 5, 6, 4];
  const barsPerChord = clamp(input.barsPerChord ?? 1, 0.25, 8);
  const chordSteps = barsPerChord * 16;
  const rate = clamp(input.rateSteps ?? 1, 0.25, 8);
  const gate = clamp(input.gate ?? 0.82, 0.05, 1);
  const repeats = clamp(Math.round(input.repeats ?? 1), 1, 32);
  const octaveCount = clamp(Math.round(input.octaves ?? 1), 1, 4);
  const velocity = clamp(input.velocity ?? 0.7, 0.01, 1);
  const pattern = input.pattern ?? "up";
  const random = seededRandom(input.seed ?? `${input.key}-${input.mode}-${degrees.join("-")}`);
  const notes: NoteInput[] = [];
  for (let repeat = 0; repeat < repeats; repeat += 1) {
    for (const [degreeIndex, degree] of degrees.entries()) {
      const basePitches = chordPitches({ ...input, voicing: "close" }, degree);
      const pitches = Array.from({ length: octaveCount }, (_, octave) =>
        basePitches.map((pitch) => pitch + octave * 12),
      )
        .flat()
        .filter((pitch) => pitch <= 127);
      const ordered = orderedArpeggioPitches(pitches, pattern, random);
      const start = (repeat * degrees.length + degreeIndex) * chordSteps;
      const count = Math.max(1, Math.floor(chordSteps / rate));
      for (let index = 0; index < count; index += 1) {
        notes.push({
          step: start + index * rate,
          pitch: ordered[index % ordered.length],
          lengthSteps: rate * gate,
          velocity: clamp(velocity * (index % 4 === 0 ? 1.08 : 1), 0.01, 1),
        });
      }
    }
  }
  return notes;
}

export function generateMelody(input: MelodyInput): NoteInput[] {
  const bars = clamp(Math.round(input.bars ?? 4), 1, 32);
  const totalSteps = bars * 16;
  const density = clamp(input.density ?? 0.72, 0.05, 1);
  const velocity = clamp(input.velocity ?? 0.74, 0.01, 1);
  const rhythm = input.rhythm ?? "eighths";
  const rhythmSteps =
    rhythm === "sixteenths"
      ? [1, 1, 1, 1]
      : rhythm === "syncopated"
        ? [1, 2, 1, 3, 1, 2, 2, 4]
        : rhythm === "sparse"
          ? [2, 4, 2, 6, 2]
          : [2, 2, 2, 2];
  const random = seededRandom(input.seed ?? `${input.key}-${input.mode}-${bars}-${rhythm}`);
  const base = rootPitch(input.key, input.octave ?? 4);
  const contour = input.contour ?? "arch";
  const motif = input.motifDegrees?.length ? input.motifDegrees : undefined;
  const notes: NoteInput[] = [];
  let step = 0;
  let index = 0;
  while (step < totalSteps) {
    const rate = rhythmSteps[index % rhythmSteps.length];
    const progress = step / totalSteps;
    let contourDegree = 1;
    if (contour === "rising") contourDegree = 1 + Math.floor(progress * 7);
    else if (contour === "falling") contourDegree = 8 - Math.floor(progress * 7);
    else if (contour === "arch")
      contourDegree = 1 + Math.round((1 - Math.abs(progress * 2 - 1)) * 6);
    else if (contour === "wave")
      contourDegree = 4 + Math.round(Math.sin(progress * Math.PI * 4) * 3);
    else contourDegree = 1 + Math.floor(random() * 8);
    const motifDegree = motif?.[index % motif.length];
    const shouldRest = motifDegree === 0 || random() > density;
    if (!shouldRest) {
      const phraseShift = motif ? Math.floor(index / motif.length) % 2 : 0;
      const degree = motifDegree === undefined ? contourDegree : motifDegree + phraseShift;
      notes.push({
        step,
        pitch: clamp(Math.round(scalePitch(base, input.mode, degree)), 0, 127),
        lengthSteps: Math.max(0.25, rate * (rhythm === "sparse" ? 0.9 : 0.78)),
        velocity: clamp(velocity * (index % 4 === 0 ? 1.06 : 0.94 + random() * 0.1), 0.01, 1),
      });
    }
    step += rate;
    index += 1;
  }
  const finalNote = notes.at(-1);
  if (finalNote) finalNote.pitch = base;
  else notes.push({ step: 0, pitch: base, lengthSteps: 2, velocity });
  return notes;
}

function drumStepsForStyle(
  style: NonNullable<CompleteSongInput["style"]>,
): Array<{ lane: number; steps: number[] }> {
  if (style === "house") {
    return [
      { lane: 0, steps: [0, 4, 8, 12] },
      { lane: 1, steps: [4, 12] },
      { lane: 3, steps: [2, 6, 10, 14] },
    ];
  }
  if (style === "hip-hop") {
    return [
      { lane: 0, steps: [0, 7, 10, 14] },
      { lane: 1, steps: [4, 12] },
      { lane: 3, steps: [0, 2, 4, 6, 8, 10, 12, 14] },
    ];
  }
  if (style === "techno") {
    return [
      { lane: 0, steps: [0, 4, 8, 12] },
      { lane: 2, steps: [4, 12] },
      { lane: 3, steps: [2, 6, 10, 14] },
      { lane: 4, steps: [6, 14] },
    ];
  }
  if (style === "ambient") {
    return [
      { lane: 0, steps: [0, 10] },
      { lane: 2, steps: [12] },
      { lane: 4, steps: [6, 14] },
    ];
  }
  return [
    { lane: 0, steps: [0, 8, 10] },
    { lane: 1, steps: [4, 12] },
    { lane: 3, steps: [0, 2, 4, 6, 8, 10, 12, 14] },
  ];
}

function basslineNotes(
  input: Pick<CompleteSongInput, "key" | "mode" | "degrees">,
  bars: number,
): NoteInput[] {
  const base = rootPitch(input.key, 2);
  const degrees = input.degrees.length ? input.degrees : [1, 5, 6, 4];
  return Array.from({ length: bars }, (_, bar) => {
    const pitch = scalePitch(base, input.mode, degrees[bar % degrees.length]);
    return [
      { step: bar * 16, pitch, lengthSteps: 6, velocity: 0.82 },
      {
        step: bar * 16 + 8,
        pitch: bar % 2 === 0 ? pitch + 12 : pitch,
        lengthSteps: 4,
        velocity: 0.68,
      },
    ];
  }).flat();
}

function notesWithin(notes: NoteInput[], lengthSteps: number): NoteInput[] {
  return notes
    .filter((note) => note.step < lengthSteps)
    .map((note) => ({
      ...note,
      lengthSteps: Math.max(0.01, Math.min(note.lengthSteps ?? 1, lengthSteps - note.step)),
    }));
}

function identifiedNotes(notes: NoteInput[], id: (prefix: string) => string): MidiNote[] {
  return notes.map((note) => ({
    ...note,
    id: id("note"),
    lengthSteps: note.lengthSteps ?? 1,
    velocity: note.velocity ?? 0.8,
  }));
}

export function createSongScaffoldOperations(
  project: DawProject,
  input: SongScaffoldInput,
  id: (prefix: string) => string,
): GridlineEditOperation[] {
  const sections = input.sections.slice(0, 16).map((section, index) => ({
    name: section.name.trim().slice(0, 80) || `Section ${index + 1}`,
    bars: clamp(Math.round(section.bars), 1, MAX_BARS),
  }));
  if (!sections.length) throw new Error("create_song requires at least one section.");
  const totalBars = sections.reduce((sum, section) => sum + section.bars, 0);
  if (totalBars > MAX_BARS) throw new Error(`Song sections cannot exceed ${MAX_BARS} bars.`);
  const trackSpecs = input.tracks.slice(0, 16);
  if (!trackSpecs.length) throw new Error("create_song requires at least one track.");

  const newTracks = trackSpecs.map((spec, index) => {
    const track = createAssistantTrack(id("track"), id("clip"), spec.kind, index, spec.name);
    if (track.kind === "synth" && spec.instrument) track.synth.instrument = spec.instrument;
    return track;
  });
  const operations: GridlineEditOperation[] = [
    { type: "rename_project", name: input.title.trim().slice(0, 80) || "Untitled Song" },
    {
      type: "set_transport",
      bpm: clamp(Math.round(input.bpm), 40, 240),
      loopEnabled: true,
      loopStart: 0,
      loopEnd: totalBars,
    },
    ...newTracks.map((track) => ({ type: "add_track" as const, track })),
  ];

  let startBar = 0;
  for (const [sectionIndex, section] of sections.entries()) {
    const clips = newTracks.map((track) => {
      const clip =
        sectionIndex === 0
          ? track.clips[0]
          : createAssistantClip(id("clip"), track.kind, 0, section.name, section.bars);
      clip.name = section.name;
      clip.startBar = 0;
      clip.lengthBars = section.bars;
      return { trackId: track.id, clip };
    });
    const patternId = id("pattern");
    operations.push({
      type: "add_pattern",
      pattern: {
        id: patternId,
        name: section.name,
        color: newTracks[sectionIndex % newTracks.length].color,
        lengthBars: section.bars,
        clipIds: Object.fromEntries(clips.map(({ trackId, clip }) => [trackId, clip.id])),
      },
      clips: sectionIndex === 0 ? [] : clips,
    });
    operations.push({
      type: "add_playlist_item",
      item: {
        id: id("playlist-item"),
        patternId,
        startBar,
        lengthBars: section.bars,
        lane: 0,
      },
    });
    startBar += section.bars;
  }

  if (input.replaceExisting) {
    operations.push(
      ...project.playlistItems.map((item) => ({
        type: "remove_playlist_item" as const,
        itemId: item.id,
      })),
      ...project.playlistAudioItems.map((item) => ({
        type: "remove_playlist_audio_item" as const,
        itemId: item.id,
      })),
      ...project.patterns.map((pattern) => ({
        type: "remove_pattern" as const,
        patternId: pattern.id,
      })),
      ...project.tracks.map((track) => ({ type: "remove_track" as const, trackId: track.id })),
    );
  }
  return operations;
}

export function createCompleteSongOperations(
  project: DawProject,
  input: CompleteSongInput,
  id: (prefix: string) => string,
): GridlineEditOperation[] {
  const totalBars = input.sections.reduce((sum, section) => sum + Math.round(section.bars), 0);
  if (totalBars > 64) {
    throw new Error("generate_song is limited to 64 bars; use create_song for longer structures.");
  }
  const style = input.style ?? "pop";
  const operations = createSongScaffoldOperations(
    project,
    {
      title: input.title,
      bpm: input.bpm,
      sections: input.sections,
      tracks: [
        { name: "Drums", kind: "drum" },
        { name: "Bass", kind: "synth", instrument: "monolite" },
        { name: "Chords", kind: "synth", instrument: "gridline-simple-synth" },
        { name: "Lead", kind: "synth", instrument: "webler" },
        { name: "Arp", kind: "synth", instrument: "gridline-simple-synth" },
      ],
      replaceExisting: input.replaceExisting,
    },
    id,
  );
  const addedTracks = operations
    .filter(
      (operation): operation is Extract<GridlineEditOperation, { type: "add_track" }> =>
        operation.type === "add_track",
    )
    .map((operation) => operation.track);
  const patterns = operations.filter(
    (operation): operation is Extract<GridlineEditOperation, { type: "add_pattern" }> =>
      operation.type === "add_pattern",
  );
  const drums = addedTracks.find((track) => track.name === "Drums");
  const bass = addedTracks.find((track) => track.name === "Bass");
  const chords = addedTracks.find((track) => track.name === "Chords");
  const lead = addedTracks.find((track) => track.name === "Lead");
  const arp = addedTracks.find((track) => track.name === "Arp");
  if (!drums || !bass || !chords || !lead || !arp) {
    throw new Error("Complete-song track generation failed.");
  }

  for (const [sectionIndex, patternOperation] of patterns.entries()) {
    const section = input.sections[sectionIndex];
    const bars = clamp(Math.round(section?.bars ?? 1), 1, MAX_BARS);
    const lengthSteps = bars * 16;
    const clipFor = (trackId: string): string => {
      const clipId = patternOperation.pattern.clipIds[trackId];
      if (!clipId) throw new Error(`Generated pattern is missing a clip for ${trackId}.`);
      return clipId;
    };
    for (const lane of drumStepsForStyle(style)) {
      operations.push({
        type: "set_drum_steps",
        trackId: drums.id,
        clipId: clipFor(drums.id),
        lane: lane.lane,
        steps: lane.steps,
        replace: true,
      });
    }
    operations.push({
      type: "add_notes",
      trackId: bass.id,
      clipId: clipFor(bass.id),
      notes: identifiedNotes(basslineNotes(input, bars), id),
    });
    const chordNotes = generateChordProgression({
      key: input.key,
      mode: input.mode,
      degrees: input.degrees,
      octave: 3,
      barsPerChord: 1,
      repeats: Math.ceil(bars / Math.max(1, input.degrees.length)),
      chordType: style === "ambient" ? "seventh" : "triad",
      voicing: style === "ambient" ? "open" : "close",
      inversion: (sectionIndex % 3) as 0 | 1 | 2,
      velocity: style === "ambient" ? 0.58 : 0.68,
    });
    operations.push({
      type: "add_notes",
      trackId: chords.id,
      clipId: clipFor(chords.id),
      notes: identifiedNotes(notesWithin(chordNotes, lengthSteps), id),
    });
    const melodyNotes = generateMelody({
      key: input.key,
      mode: input.mode,
      bars,
      octave: 4,
      density: style === "ambient" ? 0.38 : style === "techno" ? 0.58 : 0.7,
      rhythm: style === "ambient" ? "sparse" : style === "hip-hop" ? "syncopated" : "eighths",
      contour: sectionIndex % 2 === 0 ? "arch" : "wave",
      motifDegrees: [1, 2, 3, 5, 3, 2, 0, 5],
      seed: `${input.title}-${section?.name}-lead`,
      velocity: 0.72,
    });
    operations.push({
      type: "add_notes",
      trackId: lead.id,
      clipId: clipFor(lead.id),
      notes: identifiedNotes(notesWithin(melodyNotes, lengthSteps), id),
    });
    const arpNotes = generateArpeggio({
      key: input.key,
      mode: input.mode,
      degrees: input.degrees,
      octave: style === "ambient" ? 4 : 3,
      barsPerChord: 1,
      repeats: Math.ceil(bars / Math.max(1, input.degrees.length)),
      chordType: style === "ambient" ? "seventh" : "triad",
      rateSteps: style === "ambient" ? 2 : 1,
      gate: style === "ambient" ? 0.9 : 0.72,
      octaves: style === "ambient" ? 2 : 1,
      pattern: sectionIndex % 2 === 0 ? "up-down" : "outside-in",
      seed: `${input.title}-${section?.name}-arp`,
      velocity: 0.58,
    });
    operations.push({
      type: "add_notes",
      trackId: arp.id,
      clipId: clipFor(arp.id),
      notes: identifiedNotes(notesWithin(arpNotes, lengthSteps), id),
    });
  }
  return operations;
}

export function effectChainRecipe(id: string): EffectChainRecipe {
  const recipe = EFFECT_CHAIN_RECIPES.find((candidate) => candidate.id === id);
  if (!recipe) throw new Error(`Unknown effect-chain recipe: ${id}`);
  return recipe;
}
