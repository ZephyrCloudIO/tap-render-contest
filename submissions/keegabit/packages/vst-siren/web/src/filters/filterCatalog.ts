import type { FilterResponsePreviewProps, HierarchicalMenuGroup } from "@tap-daw/ui";

export type SirenFilterShape = NonNullable<FilterResponsePreviewProps["shape"]>;

export const SIREN_FILTER_TYPES = [
  { id: "0", label: "Reef LP · 12 dB", group: "lowpass", shape: "lowpass12" },
  { id: "1", label: "Reef LP · 24 dB", group: "lowpass", shape: "lowpass24" },
  { id: "2", label: "Tide HP · 12 dB", group: "highpass", shape: "highpass12" },
  { id: "3", label: "Tide HP · 24 dB", group: "highpass", shape: "highpass24" },
  { id: "4", label: "Channel BP · 12 dB", group: "band", shape: "bandpass12" },
  { id: "5", label: "Hollow Notch · 12 dB", group: "band", shape: "notch12" },
] as const satisfies readonly {
  id: string;
  label: string;
  group: string;
  shape: SirenFilterShape;
}[];

const filterItems = (group: string) =>
  SIREN_FILTER_TYPES.filter((filter) => filter.group === group).map((filter) => ({
    id: filter.id,
    label: filter.label,
  }));

export const SIREN_FILTER_GROUPS: readonly HierarchicalMenuGroup[] = [
  { id: "lowpass", label: "Low Pass", items: filterItems("lowpass") },
  { id: "highpass", label: "High Pass", items: filterItems("highpass") },
  { id: "band", label: "Band Shapes", items: filterItems("band") },
];

export function getSirenFilter(index: number): (typeof SIREN_FILTER_TYPES)[number] {
  return SIREN_FILTER_TYPES[
    Math.max(0, Math.min(SIREN_FILTER_TYPES.length - 1, Math.round(index)))
  ];
}
