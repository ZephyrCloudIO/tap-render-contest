import type { HierarchicalMenuGroup } from "@tap-daw/ui";

export const SIREN_NOISE_TEXTURES = [
  { id: "0", label: "Foam / Air", group: "analog" },
  { id: "1", label: "Tape Veil", group: "analog" },
  { id: "2", label: "Vinyl Bed", group: "analog" },
  { id: "3", label: "Bright Dust", group: "spectral" },
  { id: "4", label: "Soft Cloud", group: "spectral" },
  { id: "5", label: "Metal Shiver", group: "spectral" },
  { id: "6", label: "Bit Snow", group: "digital" },
  { id: "7", label: "Organic Drift", group: "organic" },
] as const;

const textureItems = (group: string) =>
  SIREN_NOISE_TEXTURES.filter((texture) => texture.group === group).map((texture) => ({
    id: texture.id,
    label: texture.label,
  }));

export const SIREN_NOISE_GROUPS: readonly HierarchicalMenuGroup[] = [
  { id: "analog", label: "Analog", items: textureItems("analog") },
  { id: "spectral", label: "Spectral", items: textureItems("spectral") },
  { id: "digital", label: "Digital", items: textureItems("digital") },
  { id: "organic", label: "Organic", items: textureItems("organic") },
];

export function sampleNoisePreview(phase: number, texture: number): number {
  const base = Math.sin(Math.floor(phase * 65) * 12.9898) * 0.74;
  switch (Math.max(0, Math.min(7, Math.round(texture)))) {
    case 1:
      return base * 0.72 + Math.sin(phase * Math.PI * 9) * 0.16;
    case 2:
      return base * (0.55 + Math.sin(phase * Math.PI * 2) * 0.18);
    case 3:
      return Math.tanh(base * 2.5);
    case 4:
      return base * 0.48;
    case 5:
      return base * (Math.sin(phase * Math.PI * 28) >= 0 ? 1 : -1);
    case 6:
      return Math.round(base * 5) / 5;
    case 7:
      return base * (0.7 + 0.3 * Math.sin(phase * Math.PI * 11));
    default:
      return base;
  }
}
