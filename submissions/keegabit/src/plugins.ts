import type { PluginTopology } from "@tap-daw/audio-graph";
import { BUS_COMPRESSOR_EDITOR_SIZE } from "@tap-daw/vst-bus-compressor";
import busCompressorManifest from "@tap-daw/vst-bus-compressor/manifest" with { type: "json" };
import { BUS_COMPRESSOR_PARAMETERS } from "@tap-daw/vst-bus-compressor/parameters";
import busCompressorPreview from "@tap-daw/vst-bus-compressor/preview";
import { DELAY_EDITOR_SIZE } from "@tap-daw/vst-delay";
import delayManifest from "@tap-daw/vst-delay/manifest" with { type: "json" };
import { DELAY_PARAMETERS } from "@tap-daw/vst-delay/parameters";
import delayPreview from "@tap-daw/vst-delay/preview";
import { FRACTURE_EDITOR_SIZE } from "@tap-daw/vst-fracture";
import fractureManifest from "@tap-daw/vst-fracture/manifest" with { type: "json" };
import { FRACTURE_PARAMETERS } from "@tap-daw/vst-fracture/parameters";
import fracturePreview from "@tap-daw/vst-fracture/preview";
import { LP_EDITOR_SIZE } from "@tap-daw/vst-lp";
import lpManifest from "@tap-daw/vst-lp/manifest" with { type: "json" };
import { LP_PARAMETERS } from "@tap-daw/vst-lp/parameters";
import lpPreview from "@tap-daw/vst-lp/preview";
import { REVERB_PARAMETER_SPECS } from "@tap-daw/vst-reverb";
import reverbManifest from "@tap-daw/vst-reverb/manifest" with { type: "json" };
import reverbPreview from "@tap-daw/vst-reverb/preview";
import { TAPE_MACHINE_EDITOR_SIZE } from "@tap-daw/vst-tape-machine";
import tapeMachineManifest from "@tap-daw/vst-tape-machine/manifest" with { type: "json" };
import { TAPE_MACHINE_PARAMETERS } from "@tap-daw/vst-tape-machine/parameters";
import tapeMachinePreview from "@tap-daw/vst-tape-machine/preview";
import { type AudioPluginType, makeId, type PluginInstance } from "./model";

export interface PluginParameterDefinition {
  id: string;
  name: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  automatable: true;
  unit?: string;
  type: "continuous" | "integer" | "boolean" | "enum" | "trigger";
}

export interface PluginDefinition {
  type: AudioPluginType;
  pluginId: string;
  stateSchemaVersion: number;
  name: string;
  vendor: string;
  description: string;
  preview: string;
  parameters: PluginParameterDefinition[];
  /** Native editor dimensions when the plugin supplies and owns its GUI. */
  gui?: {
    width: number;
    height: number;
  };
  /** Versioned DSP routing contract shown in the Audio Graph inspector. */
  topology: PluginTopology;
}

export interface PluginAudioGraph {
  input: AudioNode;
  output: AudioNode;
  update(instance: PluginInstance): void;
  sidechainInput?: AudioNode;
  destroy(): void;
}

function manifestParameterType(
  manifest: { parameterTypes: { default: string; overrides: Record<string, string> } },
  id: string,
): PluginParameterDefinition["type"] {
  return (manifest.parameterTypes.overrides[id] ??
    manifest.parameterTypes.default) as PluginParameterDefinition["type"];
}

const PLUGIN_TOPOLOGIES: Record<AudioPluginType, PluginTopology> = {
  fracture: {
    version: 1,
    processor: "WAM2 AudioWorklet",
    nodes: [
      { id: "input", label: "Stereo input", kind: "input", column: 0, row: 1 },
      { id: "input-gain", label: "Input gain", kind: "processor", column: 1, row: 1 },
      { id: "feedback-sum", label: "Feedback sum", kind: "mixer", column: 2, row: 1 },
      { id: "oversampling", label: "1x / 2x / 4x", kind: "processor", column: 3, row: 1 },
      { id: "router", label: "Band split / serial route", kind: "mixer", column: 4, row: 1 },
      { id: "engines", label: "Eight distortion engines", kind: "processor", column: 5, row: 1 },
      { id: "filter", label: "Output filter", kind: "processor", column: 6, row: 1 },
      { id: "detector", label: "Sidechain HPF + detector", kind: "processor", column: 6, row: 0 },
      { id: "vca", label: "Compressor VCA", kind: "processor", column: 7, row: 1 },
      { id: "agc", label: "Auto gain match", kind: "processor", column: 8, row: 1 },
      { id: "output-stage", label: "Output gain + DC block", kind: "processor", column: 9, row: 1 },
      { id: "output", label: "Stereo output", kind: "output", column: 10, row: 1 },
    ],
    edges: [
      { from: "input", to: "input-gain", kind: "audio" },
      { from: "input-gain", to: "feedback-sum", kind: "audio" },
      { from: "feedback-sum", to: "oversampling", kind: "audio" },
      { from: "oversampling", to: "router", kind: "audio" },
      { from: "router", to: "engines", kind: "audio" },
      { from: "engines", to: "filter", kind: "audio" },
      { from: "filter", to: "vca", kind: "audio" },
      { from: "filter", to: "detector", kind: "control" },
      { from: "detector", to: "vca", kind: "control" },
      { from: "vca", to: "agc", kind: "audio" },
      { from: "input", to: "agc", kind: "control", label: "dry reference" },
      { from: "agc", to: "output-stage", kind: "audio" },
      { from: "output-stage", to: "feedback-sum", kind: "audio", label: "feedback" },
      { from: "output-stage", to: "output", kind: "audio" },
    ],
  },
  reverb: {
    version: 1,
    processor: "WAM2 AudioWorklet",
    nodes: [
      { id: "input", label: "Stereo input", kind: "input", column: 0, row: 1 },
      { id: "mid-side", label: "Mid / side select", kind: "processor", column: 1, row: 1 },
      { id: "pre-filter", label: "Low / high cut", kind: "processor", column: 2, row: 1 },
      { id: "predelay", label: "Tempo predelay", kind: "processor", column: 3, row: 1 },
      { id: "early", label: "Early reflections", kind: "processor", column: 4, row: 0 },
      { id: "diffusion", label: "Allpass diffusion", kind: "processor", column: 4, row: 1 },
      { id: "late", label: "Modulated comb network", kind: "processor", column: 5, row: 1 },
      { id: "mix", label: "Dry / wet mix", kind: "mixer", column: 6, row: 1 },
      { id: "width", label: "Stereo width", kind: "processor", column: 7, row: 1 },
      { id: "output", label: "Stereo output", kind: "output", column: 8, row: 1 },
    ],
    edges: [
      { from: "input", to: "mid-side", kind: "audio" },
      { from: "mid-side", to: "pre-filter", kind: "audio" },
      { from: "pre-filter", to: "predelay", kind: "audio" },
      { from: "predelay", to: "early", kind: "audio" },
      { from: "predelay", to: "diffusion", kind: "audio" },
      { from: "diffusion", to: "late", kind: "audio" },
      { from: "late", to: "late", kind: "audio", label: "feedback" },
      { from: "early", to: "mix", kind: "audio" },
      { from: "late", to: "mix", kind: "audio" },
      { from: "input", to: "mix", kind: "audio", label: "dry" },
      { from: "mix", to: "width", kind: "audio" },
      { from: "width", to: "output", kind: "audio" },
    ],
  },
  "tape-machine": {
    version: 1,
    processor: "WAM2 AudioWorklet",
    nodes: [
      { id: "input", label: "Stereo input", kind: "input", column: 0, row: 1 },
      { id: "drive", label: "Drive", kind: "processor", column: 1, row: 2 },
      { id: "saturation", label: "Saturation + bias", kind: "processor", column: 2, row: 2 },
      { id: "tone", label: "Tone filter", kind: "processor", column: 3, row: 2 },
      { id: "wow", label: "Wow oscillator", kind: "modulator", column: 3, row: 0 },
      { id: "flutter", label: "Flutter oscillator", kind: "modulator", column: 4, row: 0 },
      { id: "transport", label: "Tape transport", kind: "processor", column: 4, row: 2 },
      { id: "noise", label: "Seeded hiss", kind: "modulator", column: 5, row: 0 },
      { id: "blend", label: "Dry / wet blend", kind: "mixer", column: 6, row: 1 },
      { id: "degrade", label: "Bit degrade", kind: "processor", column: 7, row: 1 },
      { id: "post-filter", label: "Post filter", kind: "processor", column: 8, row: 1 },
      { id: "output-gain", label: "Output gain", kind: "processor", column: 9, row: 1 },
      { id: "output", label: "Stereo output", kind: "output", column: 10, row: 1 },
    ],
    edges: [
      { from: "input", to: "drive", kind: "audio" },
      { from: "drive", to: "saturation", kind: "audio" },
      { from: "saturation", to: "tone", kind: "audio" },
      { from: "tone", to: "transport", kind: "audio" },
      { from: "wow", to: "transport", kind: "control" },
      { from: "flutter", to: "transport", kind: "control" },
      { from: "transport", to: "blend", kind: "audio", label: "wet" },
      { from: "input", to: "blend", kind: "audio", label: "dry" },
      { from: "noise", to: "blend", kind: "control" },
      { from: "blend", to: "degrade", kind: "audio" },
      { from: "degrade", to: "post-filter", kind: "audio" },
      { from: "post-filter", to: "output-gain", kind: "audio" },
      { from: "output-gain", to: "output", kind: "audio" },
    ],
  },
  filter: {
    version: 1,
    processor: "WAM2 AudioWorklet",
    nodes: [
      { id: "input", label: "Stereo input", kind: "input", column: 0, row: 0 },
      { id: "filter", label: "Two-integrator low pass", kind: "processor", column: 1, row: 0 },
      { id: "output", label: "Stereo output", kind: "output", column: 2, row: 0 },
    ],
    edges: [
      { from: "input", to: "filter", kind: "audio" },
      { from: "filter", to: "output", kind: "audio" },
    ],
  },
  compressor: {
    version: 1,
    processor: "WAM2 AudioWorklet",
    nodes: [
      { id: "input", label: "Stereo input", kind: "input", column: 0, row: 1 },
      { id: "detector", label: "Stereo peak detector", kind: "processor", column: 1, row: 0 },
      { id: "gain", label: "Gain computer", kind: "processor", column: 2, row: 0 },
      { id: "vca", label: "Envelope VCA", kind: "processor", column: 3, row: 1 },
      { id: "makeup", label: "Makeup gain", kind: "processor", column: 4, row: 1 },
      { id: "output", label: "Stereo output", kind: "output", column: 5, row: 1 },
    ],
    edges: [
      { from: "input", to: "detector", kind: "control" },
      { from: "detector", to: "gain", kind: "control" },
      { from: "gain", to: "vca", kind: "control" },
      { from: "input", to: "vca", kind: "audio" },
      { from: "vca", to: "makeup", kind: "audio" },
      { from: "makeup", to: "output", kind: "audio" },
    ],
  },
  delay: {
    version: 1,
    processor: "WAM2 AudioWorklet",
    nodes: [
      { id: "input", label: "Stereo input", kind: "input", column: 0, row: 1 },
      { id: "input-stage", label: "Input pan + level", kind: "processor", column: 1, row: 1 },
      { id: "split", label: "Dry / feedback split", kind: "mixer", column: 2, row: 1 },
      { id: "dry", label: "Dry level", kind: "processor", column: 3, row: 0 },
      { id: "delay", label: "Stereo delay line", kind: "processor", column: 3, row: 2 },
      { id: "filter", label: "Feedback low pass", kind: "processor", column: 4, row: 2 },
      { id: "wet", label: "Repeat level", kind: "processor", column: 5, row: 2 },
      { id: "mix", label: "Output mix", kind: "mixer", column: 6, row: 1 },
      { id: "output", label: "Stereo output", kind: "output", column: 7, row: 1 },
    ],
    edges: [
      { from: "input", to: "input-stage", kind: "audio" },
      { from: "input-stage", to: "split", kind: "audio" },
      { from: "split", to: "dry", kind: "audio" },
      { from: "dry", to: "mix", kind: "audio" },
      { from: "split", to: "delay", kind: "audio" },
      { from: "delay", to: "filter", kind: "audio" },
      { from: "filter", to: "delay", kind: "audio", label: "feedback" },
      { from: "filter", to: "wet", kind: "audio" },
      { from: "wet", to: "mix", kind: "audio" },
      { from: "mix", to: "output", kind: "audio" },
    ],
  },
};

export const PLUGIN_CATALOG: PluginDefinition[] = [
  {
    type: "fracture",
    pluginId: fractureManifest.id,
    stateSchemaVersion: fractureManifest.state.schemaVersion,
    name: fractureManifest.name,
    vendor: fractureManifest.vendor,
    description: fractureManifest.description,
    preview: fracturePreview,
    gui: FRACTURE_EDITOR_SIZE,
    topology: PLUGIN_TOPOLOGIES.fracture,
    parameters: Object.values(FRACTURE_PARAMETERS).map((parameter) => ({
      ...parameter,
      automatable: true as const,
      type: manifestParameterType(fractureManifest, parameter.id),
    })),
  },
  {
    type: "reverb",
    pluginId: reverbManifest.id,
    stateSchemaVersion: reverbManifest.state.schemaVersion,
    name: reverbManifest.name,
    vendor: reverbManifest.vendor,
    description: reverbManifest.description,
    preview: reverbPreview,
    gui: { width: 792, height: 244 },
    topology: PLUGIN_TOPOLOGIES.reverb,
    parameters: REVERB_PARAMETER_SPECS.filter((parameter) => !parameter.hidden).map(
      (parameter) => ({
        id: parameter.id,
        name: parameter.label,
        min: parameter.minimum,
        max: parameter.maximum,
        step: parameter.step,
        defaultValue: parameter.defaultValue,
        automatable: true as const,
        unit: parameter.units,
        type: parameter.id === "mode" || parameter.id === "tempo_sync" ? "boolean" : "continuous",
      }),
    ),
  },
  {
    type: "tape-machine",
    pluginId: tapeMachineManifest.id,
    stateSchemaVersion: tapeMachineManifest.state.schemaVersion,
    name: tapeMachineManifest.name,
    vendor: tapeMachineManifest.vendor,
    description: tapeMachineManifest.description,
    preview: tapeMachinePreview,
    gui: TAPE_MACHINE_EDITOR_SIZE,
    topology: PLUGIN_TOPOLOGIES["tape-machine"],
    parameters: Object.values(TAPE_MACHINE_PARAMETERS).map((parameter) => ({
      ...parameter,
      automatable: true as const,
      type: parameter.id === "degradeBits" ? "integer" : "continuous",
    })),
  },
  {
    type: "filter",
    pluginId: lpManifest.id,
    stateSchemaVersion: lpManifest.state.schemaVersion,
    name: lpManifest.name,
    vendor: lpManifest.vendor,
    description: lpManifest.description,
    preview: lpPreview,
    gui: LP_EDITOR_SIZE,
    topology: PLUGIN_TOPOLOGIES.filter,
    parameters: Object.values(LP_PARAMETERS).map((parameter) => ({
      ...parameter,
      automatable: true as const,
      type: "continuous",
    })),
  },
  {
    type: "compressor",
    pluginId: busCompressorManifest.id,
    stateSchemaVersion: busCompressorManifest.state.schemaVersion,
    name: busCompressorManifest.name,
    vendor: busCompressorManifest.vendor,
    description: busCompressorManifest.description,
    preview: busCompressorPreview,
    gui: BUS_COMPRESSOR_EDITOR_SIZE,
    topology: PLUGIN_TOPOLOGIES.compressor,
    parameters: Object.values(BUS_COMPRESSOR_PARAMETERS).map((parameter) => ({
      ...parameter,
      automatable: true as const,
      type: manifestParameterType(busCompressorManifest, parameter.id),
    })),
  },
  {
    type: "delay",
    pluginId: delayManifest.id,
    stateSchemaVersion: delayManifest.state.schemaVersion,
    name: delayManifest.name,
    vendor: delayManifest.vendor,
    description: delayManifest.description,
    preview: delayPreview,
    gui: DELAY_EDITOR_SIZE,
    topology: PLUGIN_TOPOLOGIES.delay,
    parameters: Object.values(DELAY_PARAMETERS).map((parameter) => ({
      ...parameter,
      automatable: true as const,
      type: manifestParameterType(delayManifest, parameter.id),
    })),
  },
];

export function pluginDefinition(type: AudioPluginType): PluginDefinition {
  const definition = PLUGIN_CATALOG.find((candidate) => candidate.type === type);
  if (!definition) throw new Error(`Unknown plugin type: ${type}`);
  return definition;
}

export function createPluginInstance(type: AudioPluginType): PluginInstance {
  const definition = pluginDefinition(type);
  return {
    id: makeId("plugin"),
    pluginType: type,
    name: definition.name,
    enabled: true,
    parameters: Object.fromEntries(
      definition.parameters.map((parameter) => [parameter.id, parameter.defaultValue]),
    ),
  };
}

function parameter(instance: PluginInstance, id: string): number {
  const definition = pluginDefinition(instance.pluginType).parameters.find(
    (candidate) => candidate.id === id,
  );
  return instance.parameters[id] ?? definition?.defaultValue ?? 0;
}

function decibelsToGain(value: number): number {
  return 10 ** (value / 20);
}

function makeWaveShaperCurve(saturation: number, bias: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(2048);
  const amount = saturation / 100;
  const curveAmount = 1 + amount * 3;
  const offset = (bias / 100) * (0.018 + amount * 0.032);
  for (let index = 0; index < curve.length; index += 1) {
    const input = (index / (curve.length - 1)) * 2 - 1;
    const shaped =
      (Math.tanh(curveAmount * (input + offset)) - Math.tanh(curveAmount * offset)) / curveAmount;
    curve[index] = (input + amount * (shaped - input)) * (1 + amount * 0.22);
  }
  return curve;
}

function makeDegradeCurve(bits: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(2048);
  const steps = 2 ** Math.max(4, Math.min(24, Math.round(bits)));
  for (let index = 0; index < curve.length; index += 1) {
    const input = (index / (curve.length - 1)) * 2 - 1;
    curve[index] = Math.round(input * steps) / steps;
  }
  return curve;
}

function createTapeGraph(context: AudioContext, instance: PluginInstance): PluginAudioGraph {
  const input = context.createGain();
  const drive = context.createGain();
  const shaper = context.createWaveShaper();
  const tone = context.createBiquadFilter();
  const transport = context.createDelay(0.03);
  const dry = context.createGain();
  const wet = context.createGain();
  const blend = context.createGain();
  const degrade = context.createWaveShaper();
  const postFilter = context.createBiquadFilter();
  const output = context.createGain();
  const wow = context.createOscillator();
  const wowDepth = context.createGain();
  const flutter = context.createOscillator();
  const flutterDepth = context.createGain();
  const hiss = context.createBufferSource();
  const hissGain = context.createGain();

  shaper.oversample = "2x";
  tone.type = "lowpass";
  transport.delayTime.value = 0.006;
  wow.frequency.value = 0.38;
  flutter.frequency.value = 6.15;
  degrade.oversample = "none";
  postFilter.type = "lowpass";

  const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const noiseData = noise.getChannelData(0);
  for (let index = 0; index < noiseData.length; index += 1)
    noiseData[index] = Math.random() * 2 - 1;
  hiss.buffer = noise;
  hiss.loop = true;

  const update = (next: PluginInstance) => {
    drive.gain.value = decibelsToGain(parameter(next, "drive"));
    shaper.curve = makeWaveShaperCurve(parameter(next, "saturation"), parameter(next, "bias"));
    const toneAmount = parameter(next, "tone") / 100;
    tone.frequency.value = 2400 + toneAmount ** 1.45 * 17600;
    wowDepth.gain.value = (parameter(next, "wow") / 100) * 0.0018;
    flutterDepth.gain.value = (parameter(next, "flutter") / 100) * 0.00022;
    const mix = parameter(next, "mix") / 100;
    dry.gain.value = 1 - mix;
    wet.gain.value = mix;
    degrade.curve = makeDegradeCurve(parameter(next, "degradeBits"));
    postFilter.frequency.value = parameter(next, "degradePostFilter");
    output.gain.value = decibelsToGain(parameter(next, "output"));
    hissGain.gain.value = decibelsToGain(parameter(next, "noise"));
  };
  update(instance);

  input.connect(dry).connect(blend);
  input.connect(drive).connect(shaper).connect(tone).connect(transport).connect(wet).connect(blend);
  wow.connect(wowDepth).connect(transport.delayTime);
  flutter.connect(flutterDepth).connect(transport.delayTime);
  blend.connect(degrade).connect(postFilter).connect(output);
  hiss.connect(hissGain).connect(output);
  wow.start();
  flutter.start();
  hiss.start();

  return {
    input,
    output,
    update,
    destroy() {
      wow.stop();
      flutter.stop();
      hiss.stop();
      input.disconnect();
      output.disconnect();
    },
  };
}

export function createPluginAudioGraph(
  context: AudioContext,
  instance: PluginInstance,
): PluginAudioGraph {
  switch (instance.pluginType) {
    case "tape-machine":
      return createTapeGraph(context, instance);
    case "fracture":
      throw new Error(
        "Gridline Fracture must be created through its asynchronous WAM2 host adapter.",
      );
    case "filter":
      throw new Error("Gridline LP must be created through its asynchronous WAM2 host adapter.");
    case "compressor":
      throw new Error(
        "Gridline Bus Compressor must be created through its asynchronous WAM2 host adapter.",
      );
    case "delay":
      throw new Error("Gridline Delay must be created through its asynchronous WAM2 host adapter.");
    case "reverb":
      throw new Error(
        "Gridline Reverb must be created through its asynchronous WAM2 host adapter.",
      );
  }
}
