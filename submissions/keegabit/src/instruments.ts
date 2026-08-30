import monoliteManifest from "@tap-daw/vst-monolite/manifest";
import { MONOLITE_EDITOR_SIZE } from "@tap-daw/vst-monolite/metadata";
import monolitePreview from "@tap-daw/vst-monolite/preview";
import simpleSynthManifest from "@tap-daw/vst-simple-synth/manifest";
import { SIMPLE_SYNTH_EDITOR_SIZE } from "@tap-daw/vst-simple-synth/metadata";
import simpleSynthPreview from "@tap-daw/vst-simple-synth/preview";
import sirenManifest from "@tap-daw/vst-siren/manifest";
import { SIREN_EDITOR_SIZE } from "@tap-daw/vst-siren/metadata";
import sirenPreview from "@tap-daw/vst-siren/preview";
import weblerManifest from "@tap-daw/vst-webler/manifest";
import { WEBLER_EDITOR_SIZE } from "@tap-daw/vst-webler/metadata";
import weblerPreview from "@tap-daw/vst-webler/preview";
import type { SynthInstrumentType } from "./model";

export interface InstrumentDefinition {
  id: Exclude<SynthInstrumentType, "sampler">;
  pluginId: string;
  stateSchemaVersion: number;
  name: string;
  vendor: string;
  description: string;
  preview: string;
  gui: { width: number; height: number };
}

export const INSTRUMENT_CATALOG: readonly InstrumentDefinition[] = [
  {
    id: "siren",
    pluginId: sirenManifest.id,
    stateSchemaVersion: sirenManifest.state.schemaVersion,
    name: "Siren",
    vendor: "Gridline Audio",
    description: "WAM2 wavetable instrument with dual oscillators, modulation, and presets.",
    preview: sirenPreview,
    gui: SIREN_EDITOR_SIZE,
  },
  {
    id: "gridline-simple-synth",
    pluginId: simpleSynthManifest.id,
    stateSchemaVersion: simpleSynthManifest.state.schemaVersion,
    name: "Gridline Simple Synth",
    vendor: "Gridline Audio",
    description: "Fast polyphonic WAM2 subtractive synth and companion to the native VST3 build.",
    preview: simpleSynthPreview,
    gui: SIMPLE_SYNTH_EDITOR_SIZE,
  },
  {
    id: "webler",
    pluginId: weblerManifest.id,
    stateSchemaVersion: weblerManifest.state.schemaVersion,
    name: "Webler",
    vendor: "Webler",
    description: "Analog-style polyphonic synth powered by the bundled Web Audio/WASM instrument.",
    preview: weblerPreview,
    gui: WEBLER_EDITOR_SIZE,
  },
  {
    id: "monolite",
    pluginId: monoliteManifest.id,
    stateSchemaVersion: monoliteManifest.state.schemaVersion,
    name: "MonoLite",
    vendor: "Gridline Audio",
    description: "Monophonic WAM2 subtractive synth for basses, leads, and simple melodic parts.",
    preview: monolitePreview,
    gui: MONOLITE_EDITOR_SIZE,
  },
];

export function instrumentDefinition(
  id: Exclude<SynthInstrumentType, "sampler">,
): InstrumentDefinition {
  return INSTRUMENT_CATALOG.find((instrument) => instrument.id === id) ?? INSTRUMENT_CATALOG[0];
}
