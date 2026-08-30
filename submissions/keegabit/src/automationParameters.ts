import { BUS_COMPRESSOR_PARAMETERS } from "@tap-daw/vst-bus-compressor/parameters";
import { DELAY_PARAMETERS } from "@tap-daw/vst-delay/parameters";
import { FRACTURE_PARAMETERS } from "@tap-daw/vst-fracture/parameters";
import { LP_PARAMETERS } from "@tap-daw/vst-lp/parameters";
import { MONOLITE_PARAMETERS } from "@tap-daw/vst-monolite/parameters";
import { REVERB_PARAMETER_SPECS } from "@tap-daw/vst-reverb/parameters";
import { SIMPLE_SYNTH_PARAMETERS } from "@tap-daw/vst-simple-synth/parameters";
import { SIREN_WAM_PARAMETERS } from "@tap-daw/vst-siren/parameters";
import { TAPE_MACHINE_PARAMETERS } from "@tap-daw/vst-tape-machine/parameters";
import { WEBLER_PARAMETERS } from "@tap-daw/vst-webler/parameters";
import type { AudioPluginType, AutomationTarget, DawProject, PluginInstance, Track } from "./model";

export interface AutomationParameterDefinition {
  id: string;
  label: string;
  minValue: number;
  maxValue: number;
  defaultValue: number;
  currentValue: number;
}

export type AutomationTargetInput =
  | { kind: "instrument"; trackId: string; parameterId: string }
  | { kind: "insert"; mixerChannelId: string; pluginId: string; parameterId: string };

interface ParameterShape {
  id: string;
  name: string;
  min: number;
  max: number;
  defaultValue: number;
}

interface ParameterDefinition {
  id: string;
  label: string;
  minValue: number;
  maxValue: number;
  defaultValue: number;
}

const BASIC_SYNTH_WAVEFORMS = ["sine", "sawtooth", "square", "triangle"] as const;

function recordDefinitions(value: object): ParameterDefinition[] {
  return Object.values(value as Record<string, ParameterShape>).map((parameter) => ({
    id: parameter.id,
    label: parameter.name,
    minValue: parameter.min,
    maxValue: parameter.max,
    defaultValue: parameter.defaultValue,
  }));
}

const EFFECT_PARAMETERS: Record<
  AudioPluginType,
  { pluginId: string; parameters: ParameterDefinition[] }
> = {
  "tape-machine": {
    pluginId: "audio.gridline.tape-machine",
    parameters: recordDefinitions(TAPE_MACHINE_PARAMETERS),
  },
  fracture: {
    pluginId: "audio.gridline.fracture",
    parameters: recordDefinitions(FRACTURE_PARAMETERS),
  },
  filter: {
    pluginId: "audio.gridline.lp",
    parameters: recordDefinitions(LP_PARAMETERS),
  },
  compressor: {
    pluginId: "audio.gridline.bus-compressor",
    parameters: recordDefinitions(BUS_COMPRESSOR_PARAMETERS),
  },
  delay: {
    pluginId: "audio.gridline.delay",
    parameters: recordDefinitions(DELAY_PARAMETERS),
  },
  reverb: {
    pluginId: "audio.gridline.reverb",
    parameters: REVERB_PARAMETER_SPECS.filter((parameter) => !parameter.hidden).map(
      (parameter) => ({
        id: parameter.id,
        label: parameter.label,
        minValue: parameter.minimum,
        maxValue: parameter.maximum,
        defaultValue: parameter.defaultValue,
      }),
    ),
  },
};

function withCurrentValues(
  definitions: readonly ParameterDefinition[],
  values: Readonly<Record<string, number | undefined>>,
): AutomationParameterDefinition[] {
  return definitions.map((parameter) => ({
    ...parameter,
    currentValue: values[parameter.id] ?? parameter.defaultValue,
  }));
}

function basicSynthValues(track: Track): Record<string, number> {
  return {
    waveform: Math.max(
      0,
      BASIC_SYNTH_WAVEFORMS.indexOf(track.synth.waveform as (typeof BASIC_SYNTH_WAVEFORMS)[number]),
    ),
    attack: track.synth.attack,
    decay: track.synth.decay,
    sustain: track.synth.sustain,
    release: track.synth.release,
    portamento_time: track.synth.portamentoTime ?? 0.08,
    cutoff: track.synth.cutoff,
    resonance: track.synth.resonance,
    gain: track.synth.gain,
  };
}

export function instrumentAutomationParameters(track: Track): AutomationParameterDefinition[] {
  if (track.kind !== "synth" || track.synth.instrument === "sampler") return [];
  if (track.synth.instrument === "siren") {
    return withCurrentValues(SIREN_WAM_PARAMETERS, track.synth.siren?.parameters ?? {});
  }
  if (track.synth.instrument === "webler") {
    return WEBLER_PARAMETERS.filter((parameter) => parameter.automatable).map((parameter) => ({
      id: parameter.id,
      label: parameter.name,
      minValue: parameter.min,
      maxValue: parameter.max,
      defaultValue: parameter.default,
      currentValue: track.synth.webler?.parameters[parameter.id] ?? parameter.default,
    }));
  }
  const definitions =
    track.synth.instrument === "gridline-simple-synth"
      ? recordDefinitions(SIMPLE_SYNTH_PARAMETERS)
      : recordDefinitions(MONOLITE_PARAMETERS);
  return withCurrentValues(definitions, basicSynthValues(track));
}

export function insertAutomationParameters(
  plugin: PluginInstance,
): AutomationParameterDefinition[] {
  return withCurrentValues(EFFECT_PARAMETERS[plugin.pluginType].parameters, plugin.parameters);
}

export function resolveAutomationTarget(
  project: DawProject,
  input: AutomationTargetInput,
): { target: AutomationTarget; parameter: AutomationParameterDefinition } {
  if (input.kind === "instrument") {
    const track = project.tracks.find((candidate) => candidate.id === input.trackId);
    if (!track) throw new Error(`Unknown trackId: ${input.trackId}`);
    if (track.kind !== "synth" || track.synth.instrument === "sampler") {
      throw new Error("Instrument automation requires a plugin-backed synth track.");
    }
    const parameter = instrumentAutomationParameters(track).find(
      (candidate) => candidate.id === input.parameterId,
    );
    if (!parameter) throw new Error(`Unknown instrument parameterId: ${input.parameterId}`);
    const pluginId =
      track.synth.instrument === "siren"
        ? "audio.gridline.siren"
        : track.synth.instrument === "webler"
          ? "audio.gridline.webler"
          : track.synth.instrument === "gridline-simple-synth"
            ? "audio.gridline.simple-synth"
            : "audio.gridline.monolite";
    return {
      target: { kind: "instrument", trackId: track.id, pluginId, parameterId: parameter.id },
      parameter,
    };
  }

  const channel =
    input.mixerChannelId === "master"
      ? project.masterChannel
      : project.mixerChannels.find((candidate) => candidate.id === input.mixerChannelId);
  if (!channel) throw new Error(`Unknown mixerChannelId: ${input.mixerChannelId}`);
  const plugin = channel.inserts.find((candidate) => candidate.id === input.pluginId);
  if (!plugin) throw new Error(`Unknown pluginId: ${input.pluginId}`);
  const parameter = insertAutomationParameters(plugin).find(
    (candidate) => candidate.id === input.parameterId,
  );
  if (!parameter) throw new Error(`Unknown insert parameterId: ${input.parameterId}`);
  return {
    target: {
      kind: "insert",
      channelId: channel.id,
      instanceId: plugin.id,
      pluginId: EFFECT_PARAMETERS[plugin.pluginType].pluginId,
      parameterId: parameter.id,
    },
    parameter,
  };
}
