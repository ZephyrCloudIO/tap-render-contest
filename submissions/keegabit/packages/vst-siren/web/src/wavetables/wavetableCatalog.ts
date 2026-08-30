import type { HierarchicalMenuGroup } from "@tap-daw/ui";

export const SIREN_WAVETABLE_GROUPS: readonly HierarchicalMenuGroup[] = [
  {
    id: "analog",
    label: "Analog",
    collections: [
      {
        id: "coastline",
        label: "Siren · Coastline",
        items: [
          { id: "0", label: "First Light", description: "Sine to saw" },
          { id: "1", label: "Pure Tide", description: "Clear harmonic swell" },
        ],
      },
      {
        id: "classic-currents",
        label: "Siren · Classic Currents",
        items: [
          { id: "2", label: "Sawbreak", description: "Soft to bright saw" },
          { id: "3", label: "Triangle Current", description: "Triangle to saw" },
          { id: "4", label: "Square Wake", description: "Variable pulse width" },
        ],
      },
    ],
  },
  {
    id: "digital",
    label: "Digital",
    collections: [
      {
        id: "prism-lab",
        label: "Siren · Prism Lab",
        items: [
          { id: "5", label: "Bitglass", description: "Stepped harmonic edge" },
          { id: "6", label: "Vector Fold", description: "Progressive wave folding" },
          { id: "7", label: "Pulse Grid", description: "Square harmonic lattice" },
        ],
      },
    ],
  },
  {
    id: "spectral",
    label: "Spectral",
    collections: [
      {
        id: "outer-reef",
        label: "Siren · Outer Reef",
        items: [
          { id: "8", label: "Hollow Choir", description: "Breathy odd harmonics" },
          { id: "9", label: "Bell Current", description: "Open metallic partials" },
          { id: "10", label: "Reef Formant", description: "Focused formant sweep" },
        ],
      },
    ],
  },
  {
    id: "motion",
    label: "Motion",
    collections: [
      {
        id: "tidal-motion",
        label: "Siren · Tidal Motion",
        items: [{ id: "11", label: "Undertow", description: "Phase-warped movement" }],
      },
    ],
  },
];

const SIREN_WAVETABLES = SIREN_WAVETABLE_GROUPS.flatMap(
  (group) => group.collections?.flatMap((collection) => collection.items) ?? group.items ?? [],
);

export const SIREN_WAVETABLE_COUNT = SIREN_WAVETABLES.length;

export function getSirenWavetable(index: number): { id: string; label: string } {
  const id = String(Math.max(0, Math.min(SIREN_WAVETABLE_COUNT - 1, Math.round(index))));
  return SIREN_WAVETABLES.find((item) => item.id === id) ?? SIREN_WAVETABLES[0];
}

function pulse(phase: number, width: number): number {
  return phase < width ? 2 * (1 - width) : -2 * width;
}

function sampleSirenWavetableEndpoint(index: number, phase: number, position: number): number {
  const table = Math.max(0, Math.min(SIREN_WAVETABLE_COUNT - 1, Math.round(index)));
  const morph = Math.max(0, Math.min(1, position));
  const wrapped = phase - Math.floor(phase);
  const twoPi = Math.PI * 2;
  const sine = Math.sin(twoPi * wrapped);
  const saw = ((wrapped + 0.5) % 1) * 2 - 1;
  const triangle = (2 / Math.PI) * Math.asin(sine);
  const square = wrapped < 0.5 ? 1 : -1;
  let value = sine;

  switch (table) {
    case 0:
      value = sine + (saw - sine) * morph;
      break;
    case 1:
      value = (sine + Math.sin(twoPi * wrapped * 2) * morph * 0.35) / (1 + morph * 0.35);
      break;
    case 2: {
      const softSaw = sine * 0.65 + saw * 0.35;
      value = softSaw + (saw - softSaw) * morph;
      break;
    }
    case 3:
      value = triangle + (saw - triangle) * morph;
      break;
    case 4:
      value = pulse(wrapped, 0.5 - morph * 0.4);
      break;
    case 5: {
      const steps = 4 + Math.round(morph * 20);
      value = Math.round(sine * steps) / steps;
      break;
    }
    case 6:
      value = (2 / Math.PI) * Math.asin(Math.sin(twoPi * wrapped * (1 + Math.round(morph * 3))));
      break;
    case 7:
      value =
        square * (0.72 - morph * 0.24) + Math.sin(twoPi * wrapped * 3) * (0.28 + morph * 0.24);
      break;
    case 8:
      value =
        (sine +
          Math.sin(twoPi * wrapped * 3) * (0.2 + morph * 0.22) +
          Math.sin(twoPi * wrapped * 5) * 0.14) /
        (1.34 + morph * 0.22);
      break;
    case 9:
      value =
        (sine +
          Math.sin(twoPi * wrapped * 4) * (0.2 + morph * 0.35) +
          Math.sin(twoPi * wrapped * 7) * 0.18) /
        (1.38 + morph * 0.35);
      break;
    case 10:
      value =
        (sine +
          Math.sin(twoPi * wrapped * 5) * (0.18 + morph * 0.42) +
          Math.sin(twoPi * wrapped * 8) * morph * 0.24) /
        (1.18 + morph * 0.66);
      break;
    case 11: {
      const warpedPhase = wrapped + Math.sin(twoPi * wrapped) * morph * 0.18;
      value = Math.sin(twoPi * warpedPhase);
      break;
    }
  }
  return Math.max(-1, Math.min(1, value));
}

export function sampleSirenWavetable(index: number, phase: number, position: number): number {
  const morph = Math.max(0, Math.min(1, position));
  const start = sampleSirenWavetableEndpoint(index, phase, 0);
  const end = sampleSirenWavetableEndpoint(index, phase, 1);
  return start + (end - start) * morph;
}
