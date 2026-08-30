export type PluginTopologyNodeKind = "input" | "processor" | "mixer" | "modulator" | "output";
export type PluginTopologyEdgeKind = "audio" | "control";

export interface PluginTopologyNode {
  id: string;
  label: string;
  kind: PluginTopologyNodeKind;
  column: number;
  row: number;
}

export interface PluginTopologyEdge {
  from: string;
  to: string;
  kind: PluginTopologyEdgeKind;
  label?: string;
}

/** A versioned, data-only description of a plugin's implemented DSP signal flow. */
export interface PluginTopology {
  version: 1;
  processor: "WAM2 AudioWorklet";
  nodes: readonly PluginTopologyNode[];
  edges: readonly PluginTopologyEdge[];
}

export interface AudioGraphPluginDefinition {
  type: string;
  name: string;
  topology: PluginTopology;
}

export interface AudioGraphPluginInstance {
  id: string;
  pluginType: string;
  name: string;
  enabled: boolean;
}

export interface AudioGraphSend {
  destinationId: string;
  level: number;
  sidechain: boolean;
}

export interface AudioGraphMixerChannel {
  id: string;
  name: string;
  muted: boolean;
  masterSendEnabled?: boolean;
  sends: readonly AudioGraphSend[];
  inserts: readonly AudioGraphPluginInstance[];
}

export interface AudioGraphTrack {
  id: string;
  mixerChannelId: string;
  name: string;
  muted: boolean;
  sourceLabel: string;
}

export interface AudioGraphProject {
  tracks: readonly AudioGraphTrack[];
  mixerChannels: readonly AudioGraphMixerChannel[];
  masterChannel: AudioGraphMixerChannel;
}

export interface AudioGraphProps {
  project: AudioGraphProject;
  plugins: readonly AudioGraphPluginDefinition[];
  getActivityLevels?: () => Readonly<Record<string, number>>;
}
