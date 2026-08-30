import type { HierarchicalMenuGroup } from "@tap-daw/ui";
import { parseSerumLfoShape } from "./lfoShapeImport";

interface LfoShapeDefinition {
  id: string;
  label: string;
  category: string;
  fileName: string;
}

function shape(category: string, fileName: string, label = fileName.replace(/\.shp$/i, "")) {
  return {
    id: `${category}/${fileName}`,
    label,
    category,
    fileName,
  } satisfies LfoShapeDefinition;
}

const shapes = [
  shape("Basic", "flat 0.shp", "Flat 0"),
  shape("Basic", "flat 25.shp", "Flat 25"),
  shape("Basic", "flat 50.shp", "Flat 50"),
  shape("Basic", "flat 75.shp", "Flat 75"),
  shape("Basic", "flat 100.shp", "Flat 100"),
  shape("Basic", "saw down curved.shp", "Saw Down Curved"),
  shape("Basic", "saw down.shp", "Saw Down"),
  shape("Basic", "saw up.shp", "Saw Up"),
  shape("Basic", "sine.shp", "Sine"),
  shape("Basic", "square.shp", "Square"),
  shape("Basic", "triangle.shp", "Triangle"),
  shape("Misc", "AbitCrazy.shp", "AbitCrazy"),
  shape("Misc", "Chalice.shp"),
  shape("Misc", "Dome.shp"),
  shape("Misc", "GunShot.shp"),
  shape("Misc", "GunShot2.shp"),
  shape("Misc", "RampUp.shp"),
  shape("Misc", "SlightMovement.shp"),
  shape("Sidechain", "SC1.shp"),
  shape("Sidechain", "SC2.shp"),
  shape("Sidechain", "SC3.shp"),
  shape("Sidechain", "SC4.shp"),
  shape("Sidechain", "SC5.shp"),
  shape("Sidechain", "SC6.shp"),
  shape("Sidechain", "SC7.shp"),
] as const;

const groups = ["Basic", "Misc", "Sidechain"].map((category) => ({
  id: category.toLowerCase(),
  label: category,
  items: shapes
    .filter((candidate) => candidate.category === category)
    .map(({ id, label }) => ({ id, label })),
}));

export const lfoShapeMenuGroups: readonly HierarchicalMenuGroup[] = [
  ...groups,
  {
    id: "user",
    label: "User",
    items: [{ id: "user/empty", label: "No saved shapes", disabled: true }],
  },
];

export async function loadLfoShape(shapeId: string) {
  const definition = shapes.find((candidate) => candidate.id === shapeId);
  if (!definition) throw new Error("Unknown LFO shape.");

  const path = [definition.category, definition.fileName].map(encodeURIComponent).join("/");
  const response = await fetch(`/reference-assets/lfo-shapes/${path}`);
  if (!response.ok) throw new Error(`Unable to load ${definition.label}.`);
  return parseSerumLfoShape(await response.arrayBuffer(), definition.label);
}
