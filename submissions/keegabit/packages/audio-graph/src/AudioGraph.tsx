import { PipMinimap, type PipViewport } from "@tap-daw/minimap";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type CanvasBounds,
  type CanvasPoint,
  type CanvasTransform,
  canvasBoundaryPoint,
  canvasWorldPoint,
  clampCanvasTransform,
  drawCanvasArrow,
  drawCanvasLabel,
  panCanvasTransformBy,
  pointInCanvasBounds,
  prepareCanvas,
  roundedCanvasRect,
  setCanvasWorldTransform,
  zoomCanvasTransformAtPoint,
} from "./canvas";
import { PluginTopologyGraph } from "./PluginTopologyGraph";
import type {
  AudioGraphMixerChannel,
  AudioGraphPluginInstance,
  AudioGraphProject,
  AudioGraphProps,
  AudioGraphTrack,
} from "./types";

const NODE_WIDTH = 178;
const NODE_HEIGHT = 58;
const BUS_TAP_SIZE = 10;
const ROUTE_POINT_SIZE = 2;
const TRACK_X = 30;
const CHANNEL_X = 306;
const TRACK_ROUTE_START_X = 238;
const TRACK_ROUTE_STEP = 10;
const CHAIN_X = 608;
const SEND_LANE_START_X = 512;
const SEND_LANE_STEP = 14;
const CHAIN_STEP = 202;
const MASTER_GAP = 70;
const ROW_HEIGHT = 94;
const TOP = 52;
const MINIMAP_PADDING = 7;
const MAX_ZOOM = 2.5;
const MIN_ZOOM = 0.05;

type AudioGraphNodeKind = "track" | "channel" | "plugin" | "route" | "bus" | "master" | "output";

export interface AudioGraphNode {
  id: string;
  kind: AudioGraphNodeKind;
  label: string;
  detail: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  activityId?: string;
  muted?: boolean;
  pluginType?: string;
}

export interface AudioGraphEdge {
  id: string;
  from: string;
  to: string;
  kind: "signal" | "signal-route" | "send-route" | "send" | "bus-input" | "bus";
  label?: string;
}

export interface AudioGraphLayout {
  width: number;
  height: number;
  nodes: AudioGraphNode[];
  edges: AudioGraphEdge[];
}

export interface AudioGraphViewport {
  x: number;
  y: number;
  width: number;
  height: number;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function audioGraphViewportForTransform(view: {
  panX: number;
  panY: number;
  zoom: number;
  viewportWidth: number;
  viewportHeight: number;
  graphWidth: number;
  graphHeight: number;
}): AudioGraphViewport {
  const graphWidth = Math.max(1, view.graphWidth);
  const graphHeight = Math.max(1, view.graphHeight);
  const zoom = Math.max(MIN_ZOOM, view.zoom);
  const width = clamp(view.viewportWidth / (graphWidth * zoom), 0, 1);
  const height = clamp(view.viewportHeight / (graphHeight * zoom), 0, 1);
  return {
    x: clamp(-view.panX / zoom / graphWidth, 0, Math.max(0, 1 - width)),
    y: clamp(-view.panY / zoom / graphHeight, 0, Math.max(0, 1 - height)),
    width,
    height,
  };
}

export function audioGraphFitZoom(
  viewportWidth: number,
  viewportHeight: number,
  graphWidth: number,
  graphHeight: number,
): number {
  if (viewportWidth <= 0 || viewportHeight <= 0 || graphWidth <= 0 || graphHeight <= 0) return 1;
  return clamp(Math.min(viewportWidth / graphWidth, viewportHeight / graphHeight), MIN_ZOOM, 1);
}

function activeInserts(channel: AudioGraphMixerChannel): readonly AudioGraphPluginInstance[] {
  return channel.inserts.filter((insert) => insert.enabled);
}

function trackDetail(track: AudioGraphTrack): string {
  return track.muted ? `${track.sourceLabel} · muted` : track.sourceLabel;
}

function channelDetail(channel: AudioGraphMixerChannel): string {
  const bypassed = channel.inserts.filter((insert) => !insert.enabled);
  const suffix = bypassed.length ? ` · ${bypassed.length} bypassed` : "";
  return channel.muted ? `Muted${suffix}` : `Mixer bus${suffix}`;
}

function pluginLabel(insert: AudioGraphPluginInstance): string {
  return insert.name || insert.pluginType;
}

/** Mirrors the high-level routing built by AudioEngine.syncMixer(). */
export function createAudioGraphLayout(project: AudioGraphProject): AudioGraphLayout {
  const channels = project.mixerChannels;
  const activeChains = new Map(channels.map((channel) => [channel.id, activeInserts(channel)]));
  const masterChain = activeInserts(project.masterChannel);
  const longestChain = Math.max(
    masterChain.length,
    ...[...activeChains.values()].map((chain) => chain.length),
  );
  const masterX = CHAIN_X + longestChain * CHAIN_STEP + MASTER_GAP;
  const masterBusX = masterX - MASTER_GAP;
  const outputX = masterX + NODE_WIDTH + 108;
  const channelIndexById = new Map(channels.map((channel, index) => [channel.id, index]));
  const trackRowById = new Map<string, number>();
  const channelRowById = new Map<string, number>();
  const directTracks = project.tracks.filter(
    (track) =>
      track.mixerChannelId === project.masterChannel.id ||
      !channelIndexById.has(track.mixerChannelId),
  );
  let nextRow = 0;
  for (const track of directTracks) {
    trackRowById.set(track.id, nextRow);
    nextRow += 1;
  }
  if (directTracks.length > 0 && channels.length > 0) nextRow += 1;
  for (const channel of channels) {
    const routedTracks = project.tracks.filter((track) => track.mixerChannelId === channel.id);
    const groupRows = Math.max(1, routedTracks.length);
    for (const [index, track] of routedTracks.entries()) {
      trackRowById.set(track.id, nextRow + index);
    }
    channelRowById.set(channel.id, nextRow + (groupRows - 1) / 2);
    nextRow += groupRows;
  }
  const rows = Math.max(Math.ceil(nextRow), 1);
  const masterY = TOP + Math.max(0, (rows - 1) * ROW_HEIGHT) / 2;
  const nodes: AudioGraphNode[] = [];
  const edges: AudioGraphEdge[] = [];

  for (const track of project.tracks) {
    nodes.push({
      id: `track:${track.id}`,
      kind: "track",
      label: track.name,
      detail: trackDetail(track),
      x: TRACK_X,
      y: TOP + (trackRowById.get(track.id) ?? 0) * ROW_HEIGHT,
      activityId: `track:${track.id}`,
      muted: track.muted,
    });
  }

  for (const channel of channels) {
    nodes.push({
      id: `channel:${channel.id}`,
      kind: "channel",
      label: channel.name,
      detail: channelDetail(channel),
      x: CHANNEL_X,
      y: TOP + (channelRowById.get(channel.id) ?? 0) * ROW_HEIGHT,
      activityId: channel.id,
      muted: channel.muted,
    });
  }

  const masterInputId = `channel:${project.masterChannel.id}`;
  nodes.push({
    id: masterInputId,
    kind: "master",
    label: project.masterChannel.name || "Master",
    detail: channelDetail(project.masterChannel),
    x: masterX,
    y: masterY,
    activityId: project.masterChannel.id,
    muted: project.masterChannel.muted,
  });

  for (const [trackIndex, track] of project.tracks.entries()) {
    if (directTracks.includes(track)) continue;
    const destinationId = `channel:${track.mixerChannelId}`;
    const destinationIndex = channelIndexById.get(track.mixerChannelId);
    if (destinationIndex === undefined) continue;
    const trackRow = trackRowById.get(track.id) ?? 0;
    const destinationRow = channelRowById.get(track.mixerChannelId) ?? 0;

    if (Math.abs(trackRow - destinationRow) < 0.01) {
      edges.push({
        id: `track:${track.id}:${destinationId}`,
        from: `track:${track.id}`,
        to: destinationId,
        kind: "signal",
      });
      continue;
    }

    const routeStartId = `route:track:${track.id}:start`;
    const routeEndId = `route:track:${track.id}:end`;
    const routeX = TRACK_ROUTE_START_X + (trackIndex % 5) * TRACK_ROUTE_STEP - ROUTE_POINT_SIZE / 2;
    nodes.push(
      {
        id: routeStartId,
        kind: "route",
        label: "",
        detail: "",
        x: routeX,
        y: TOP + trackRow * ROW_HEIGHT + NODE_HEIGHT / 2 - ROUTE_POINT_SIZE / 2,
        width: ROUTE_POINT_SIZE,
        height: ROUTE_POINT_SIZE,
        activityId: `track:${track.id}`,
      },
      {
        id: routeEndId,
        kind: "route",
        label: "",
        detail: "",
        x: routeX,
        y: TOP + destinationRow * ROW_HEIGHT + NODE_HEIGHT / 2 - ROUTE_POINT_SIZE / 2,
        width: ROUTE_POINT_SIZE,
        height: ROUTE_POINT_SIZE,
        activityId: `track:${track.id}`,
      },
    );
    edges.push(
      {
        id: `track:${track.id}:${routeStartId}`,
        from: `track:${track.id}`,
        to: routeStartId,
        kind: "signal-route",
      },
      {
        id: `${routeStartId}:${routeEndId}`,
        from: routeStartId,
        to: routeEndId,
        kind: "signal-route",
      },
      {
        id: `${routeEndId}:${destinationId}`,
        from: routeEndId,
        to: destinationId,
        kind: "signal",
      },
    );
  }

  const channelTails = new Map<string, string>();
  for (const channel of channels) {
    let previousId = `channel:${channel.id}`;
    for (const [insertIndex, insert] of (activeChains.get(channel.id) ?? []).entries()) {
      const id = `insert:${channel.id}:${insert.id}`;
      nodes.push({
        id,
        kind: "plugin",
        label: pluginLabel(insert),
        detail: insert.pluginType,
        x: CHAIN_X + insertIndex * CHAIN_STEP,
        y: TOP + (channelRowById.get(channel.id) ?? 0) * ROW_HEIGHT,
        activityId: channel.id,
        pluginType: insert.pluginType,
      });
      edges.push({ id: `${previousId}:${id}`, from: previousId, to: id, kind: "signal" });
      previousId = id;
    }
    channelTails.set(channel.id, previousId);
  }

  const masterBusTaps = channels
    .filter((channel) => channel.masterSendEnabled !== false)
    .map((channel) => {
      const id = `master-bus:${channel.id}`;
      const channelRow = channelRowById.get(channel.id) ?? 0;
      nodes.push({
        id,
        kind: "bus",
        label: "",
        detail: "",
        x: masterBusX - BUS_TAP_SIZE / 2,
        y: TOP + channelRow * ROW_HEIGHT + NODE_HEIGHT / 2 - BUS_TAP_SIZE / 2,
        width: BUS_TAP_SIZE,
        height: BUS_TAP_SIZE,
        activityId: project.masterChannel.id,
      });
      edges.push({
        id: `${channelTails.get(channel.id)}:${id}`,
        from: channelTails.get(channel.id) ?? `channel:${channel.id}`,
        to: id,
        kind: "bus-input",
      });
      return { id, y: TOP + channelRow * ROW_HEIGHT + NODE_HEIGHT / 2 };
    });

  for (const track of directTracks) {
    const id = `master-bus:track:${track.id}`;
    const tapY = TOP + (trackRowById.get(track.id) ?? 0) * ROW_HEIGHT + NODE_HEIGHT / 2;
    nodes.push({
      id,
      kind: "bus",
      label: "",
      detail: "",
      x: masterBusX - BUS_TAP_SIZE / 2,
      y: tapY - BUS_TAP_SIZE / 2,
      width: BUS_TAP_SIZE,
      height: BUS_TAP_SIZE,
      activityId: project.masterChannel.id,
    });
    edges.push({
      id: `track:${track.id}:${id}`,
      from: `track:${track.id}`,
      to: id,
      kind: "bus-input",
    });
    masterBusTaps.push({ id, y: tapY });
  }

  if (masterBusTaps.length > 0) {
    const masterCenterY = masterY + NODE_HEIGHT / 2;
    const matchingTap = masterBusTaps.find((tap) => Math.abs(tap.y - masterCenterY) < 0.5);
    let outletId = matchingTap?.id;
    const railPoints = [...masterBusTaps];

    if (!outletId) {
      outletId = "master-bus:output";
      nodes.push({
        id: outletId,
        kind: "bus",
        label: "",
        detail: "",
        x: masterBusX - BUS_TAP_SIZE / 2,
        y: masterCenterY - BUS_TAP_SIZE / 2,
        width: BUS_TAP_SIZE,
        height: BUS_TAP_SIZE,
        activityId: project.masterChannel.id,
      });
      railPoints.push({ id: outletId, y: masterCenterY });
    }

    railPoints.sort((left, right) => left.y - right.y);
    for (let index = 1; index < railPoints.length; index += 1) {
      const from = railPoints[index - 1];
      const to = railPoints[index];
      edges.push({ id: `rail:${from.id}:${to.id}`, from: from.id, to: to.id, kind: "bus" });
    }
    edges.push({
      id: `${outletId}:${masterInputId}`,
      from: outletId,
      to: masterInputId,
      kind: "signal",
    });
  }

  let sendLaneIndex = 0;
  for (const channel of channels) {
    const tail = channelTails.get(channel.id);
    if (!tail) continue;
    for (const send of channel.sends) {
      if (send.level <= 0 || send.destinationId === channel.id) continue;
      const destinationId = `channel:${send.destinationId}`;
      const destinationIndex = channelIndexById.get(send.destinationId);
      if (destinationIndex === undefined) continue;
      const sourceRow = channelRowById.get(channel.id) ?? 0;
      const destinationRow = channelRowById.get(send.destinationId) ?? 0;

      const routeStartId = `route:send:${channel.id}:${send.destinationId}:start`;
      const routeEndId = `route:send:${channel.id}:${send.destinationId}:end`;
      const laneCenterX = SEND_LANE_START_X + (sendLaneIndex % 6) * SEND_LANE_STEP;
      const laneX = laneCenterX - ROUTE_POINT_SIZE / 2;
      sendLaneIndex += 1;
      nodes.push(
        {
          id: routeStartId,
          kind: "route",
          label: "",
          detail: "",
          x: laneX,
          y: TOP + sourceRow * ROW_HEIGHT + NODE_HEIGHT / 2 - ROUTE_POINT_SIZE / 2,
          width: ROUTE_POINT_SIZE,
          height: ROUTE_POINT_SIZE,
          activityId: channel.id,
        },
        {
          id: routeEndId,
          kind: "route",
          label: "",
          detail: "",
          x: laneX,
          y: TOP + destinationRow * ROW_HEIGHT + NODE_HEIGHT / 2 - ROUTE_POINT_SIZE / 2,
          width: ROUTE_POINT_SIZE,
          height: ROUTE_POINT_SIZE,
          activityId: channel.id,
        },
      );
      edges.push(
        {
          id: `send:${channel.id}:${send.destinationId}:lead`,
          from: tail,
          to: routeStartId,
          kind: "send-route",
        },
        {
          id: `send:${channel.id}:${send.destinationId}:lane`,
          from: routeStartId,
          to: routeEndId,
          kind: "send-route",
        },
        {
          id: `send:${channel.id}:${send.destinationId}`,
          from: routeEndId,
          to: destinationId,
          kind: "send",
          label: `${Math.round(send.level * 100)}%${send.sidechain ? " sidechain" : " send"}`,
        },
      );
    }
  }

  let masterTail = masterInputId;
  for (const [index, insert] of masterChain.entries()) {
    const id = `insert:${project.masterChannel.id}:${insert.id}`;
    nodes.push({
      id,
      kind: "plugin",
      label: pluginLabel(insert),
      detail: insert.pluginType,
      x: masterX + NODE_WIDTH + MASTER_GAP + index * CHAIN_STEP,
      y: masterY,
      activityId: project.masterChannel.id,
      pluginType: insert.pluginType,
    });
    edges.push({ id: `${masterTail}:${id}`, from: masterTail, to: id, kind: "signal" });
    masterTail = id;
  }

  const outputId = "audio-output";
  nodes.push({
    id: outputId,
    kind: "output",
    label: "Audio output",
    detail: "Device destination",
    x: outputX + masterChain.length * CHAIN_STEP,
    y: masterY,
    activityId: project.masterChannel.id,
  });
  edges.push({ id: `${masterTail}:${outputId}`, from: masterTail, to: outputId, kind: "signal" });

  return {
    width: outputX + masterChain.length * CHAIN_STEP + NODE_WIDTH + 64,
    height: Math.max(340, TOP + rows * ROW_HEIGHT + 58),
    nodes,
    edges,
  };
}

function truncate(value: string, maximum = 24): string {
  return value.length > maximum ? `${value.slice(0, maximum - 1)}…` : value;
}

function nodeBounds(node: AudioGraphNode): CanvasBounds {
  return {
    x: node.x,
    y: node.y,
    width: node.width ?? NODE_WIDTH,
    height: node.height ?? NODE_HEIGHT,
  };
}

function nodeCenter(node: AudioGraphNode): CanvasPoint {
  const bounds = nodeBounds(node);
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

function graphEdgePoints(
  edge: AudioGraphEdge,
  nodeById: ReadonlyMap<string, AudioGraphNode>,
): [CanvasPoint, CanvasPoint] | null {
  const from = nodeById.get(edge.from);
  const to = nodeById.get(edge.to);
  if (!from || !to) return null;
  const fromCenter = nodeCenter(from);
  const toCenter = nodeCenter(to);
  return [
    canvasBoundaryPoint(nodeBounds(from), toCenter),
    canvasBoundaryPoint(nodeBounds(to), fromCenter),
  ];
}

function boundsOverlap(left: CanvasBounds, right: CanvasBounds): boolean {
  return !(
    left.x + left.width < right.x ||
    right.x + right.width < left.x ||
    left.y + left.height < right.y ||
    right.y + right.height < left.y
  );
}

export function audioGraphNodeAtPoint(
  layout: AudioGraphLayout,
  point: CanvasPoint,
): AudioGraphNode | undefined {
  for (let index = layout.nodes.length - 1; index >= 0; index -= 1) {
    const node = layout.nodes[index];
    if (node.kind !== "route" && pointInCanvasBounds(point, nodeBounds(node))) return node;
  }
  return undefined;
}

function drawAudioGraphEdge(
  context: CanvasRenderingContext2D,
  edge: AudioGraphEdge,
  points: [CanvasPoint, CanvasPoint],
  active: boolean,
  animationOffset: number,
): void {
  const isSend = edge.kind === "send" || edge.kind === "send-route";
  const isBus = edge.kind === "bus";
  const color = active
    ? isSend
      ? "#f2c56f"
      : "#9be9d5"
    : isSend
      ? "#d3a65b"
      : isBus
        ? "#4b9f90"
        : "#68bca8";
  context.save();
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);
  context.lineTo(points[1].x, points[1].y);
  context.strokeStyle = color;
  context.lineWidth = active || isBus ? 3 : 2;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.setLineDash(active ? [10, 6] : isSend ? [7, 5] : []);
  context.lineDashOffset = active ? animationOffset : 0;
  context.stroke();
  context.restore();

  if (edge.kind !== "signal-route" && edge.kind !== "send-route" && edge.kind !== "bus") {
    drawCanvasArrow(context, points[0], points[1], color, active ? 8 : 7);
  }
  if (edge.label) {
    drawCanvasLabel(
      context,
      edge.label,
      {
        x: (points[0].x + points[1].x) / 2,
        y: (points[0].y + points[1].y) / 2 - 10,
      },
      "#d9b673",
    );
  }
}

function audioGraphNodeColors(kind: AudioGraphNodeKind): { fill: string; border: string } {
  if (kind === "track") return { fill: "#1f2c35", border: "#6298b1" };
  if (kind === "channel") return { fill: "#263028", border: "#75a96d" };
  if (kind === "plugin") return { fill: "#342c21", border: "#c69a57" };
  if (kind === "master") return { fill: "#2f2b3c", border: "#a98fd5" };
  if (kind === "output") return { fill: "#263039", border: "#8ea9c5" };
  return { fill: "#202a30", border: "#4a5b64" };
}

function drawAudioGraphNode(
  context: CanvasRenderingContext2D,
  node: AudioGraphNode,
  active: boolean,
  selectedPluginType: string,
): void {
  if (node.kind === "route") return;
  const bounds = nodeBounds(node);
  context.save();
  context.globalAlpha = node.muted ? 0.5 : 1;
  if (node.kind === "bus") {
    context.beginPath();
    context.arc(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height / 2,
      bounds.width / 2,
      0,
      Math.PI * 2,
    );
    context.fillStyle = "#68bca8";
    context.fill();
    context.strokeStyle = "#a8e0d3";
    context.lineWidth = 1;
    context.stroke();
    context.restore();
    return;
  }

  const colors = audioGraphNodeColors(node.kind);
  roundedCanvasRect(context, bounds.x, bounds.y, bounds.width, bounds.height, 6);
  context.fillStyle = colors.fill;
  context.fill();
  context.strokeStyle = active
    ? "#b4f1e1"
    : node.kind === "plugin" && node.pluginType === selectedPluginType
      ? "#f1c675"
      : colors.border;
  context.lineWidth = active ? 2.5 : 1.5;
  context.stroke();

  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "#edf2f4";
  context.font = "600 10px system-ui, sans-serif";
  context.fillText(
    truncate(node.label),
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2 - 8,
  );
  context.fillStyle = "#aebbc1";
  context.font = "9px system-ui, sans-serif";
  context.fillText(
    truncate(node.detail, 27),
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2 + 9,
  );
  context.restore();
}

function renderAudioGraphCanvas({
  canvas,
  layout,
  nodeById,
  transform,
  levels,
  selectedPluginType,
  timestamp,
  reducedMotion,
}: {
  canvas: HTMLCanvasElement;
  layout: AudioGraphLayout;
  nodeById: ReadonlyMap<string, AudioGraphNode>;
  transform: CanvasTransform;
  levels: Readonly<Record<string, number>>;
  selectedPluginType: string;
  timestamp: number;
  reducedMotion: boolean;
}): void {
  const surface = prepareCanvas(canvas);
  if (!surface) return;
  setCanvasWorldTransform(surface, transform);
  const visibleBounds: CanvasBounds = {
    x: -transform.pan.x / transform.zoom - 24,
    y: -transform.pan.y / transform.zoom - 24,
    width: surface.width / transform.zoom + 48,
    height: surface.height / transform.zoom + 48,
  };
  const animationOffset = reducedMotion ? 0 : -((timestamp / 24) % 16);

  for (const edge of layout.edges) {
    const points = graphEdgePoints(edge, nodeById);
    if (!points) continue;
    const edgeBounds: CanvasBounds = {
      x: Math.min(points[0].x, points[1].x),
      y: Math.min(points[0].y, points[1].y),
      width: Math.abs(points[1].x - points[0].x),
      height: Math.abs(points[1].y - points[0].y),
    };
    if (!boundsOverlap(visibleBounds, edgeBounds)) continue;
    const activityId = nodeById.get(edge.from)?.activityId;
    drawAudioGraphEdge(
      surface.context,
      edge,
      points,
      typeof activityId === "string" && (levels[activityId] ?? 0) > 0.015,
      animationOffset,
    );
  }

  for (const node of layout.nodes) {
    if (!boundsOverlap(visibleBounds, nodeBounds(node))) continue;
    const active =
      node.kind !== "bus" &&
      node.kind !== "route" &&
      typeof node.activityId === "string" &&
      (levels[node.activityId] ?? 0) > 0.015;
    drawAudioGraphNode(surface.context, node, active, selectedPluginType);
  }
}

function minimapNodeColor(kind: AudioGraphNodeKind): string {
  if (kind === "track") return "#6298b1";
  if (kind === "channel") return "#75a96d";
  if (kind === "plugin") return "#c69a57";
  if (kind === "master") return "#a98fd5";
  if (kind === "bus") return "#68bca8";
  return "#8ea9c5";
}

function GraphScrollbar({
  orientation,
  viewport,
  onViewportChange,
}: {
  orientation: "horizontal" | "vertical";
  viewport: AudioGraphViewport;
  onViewportChange: (viewport: AudioGraphViewport) => void;
}): React.JSX.Element {
  const size = orientation === "horizontal" ? viewport.width : viewport.height;
  const position = orientation === "horizontal" ? viewport.x : viewport.y;
  const maximum = Math.max(0, 1 - size);
  const updatePosition = (nextPosition: number): void => {
    const bounded = clamp(nextPosition, 0, maximum);
    onViewportChange(
      orientation === "horizontal" ? { ...viewport, x: bounded } : { ...viewport, y: bounded },
    );
  };
  const beginThumbDrag = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || maximum === 0) return;
    event.preventDefault();
    event.stopPropagation();
    const track = event.currentTarget.parentElement;
    if (!track) return;
    const bounds = track.getBoundingClientRect();
    const trackLength = orientation === "horizontal" ? bounds.width : bounds.height;
    const startPointer = orientation === "horizontal" ? event.clientX : event.clientY;
    const startPosition = position;
    const move = (pointerEvent: PointerEvent): void => {
      const pointer = orientation === "horizontal" ? pointerEvent.clientX : pointerEvent.clientY;
      updatePosition(startPosition + (pointer - startPointer) / Math.max(1, trackLength));
    };
    const stop = (): void => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };
  const jumpToPointer = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || event.target !== event.currentTarget || maximum === 0) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    const pointer =
      orientation === "horizontal"
        ? (event.clientX - bounds.left) / Math.max(1, bounds.width)
        : (event.clientY - bounds.top) / Math.max(1, bounds.height);
    updatePosition(pointer - size / 2);
  };
  const handleKey = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const previous = orientation === "horizontal" ? "ArrowLeft" : "ArrowUp";
    const next = orientation === "horizontal" ? "ArrowRight" : "ArrowDown";
    if (event.key !== previous && event.key !== next) return;
    event.preventDefault();
    updatePosition(position + (event.key === previous ? -1 : 1) * Math.max(0.02, size * 0.12));
  };
  const thumbStyle =
    orientation === "horizontal"
      ? { left: `${position * 100}%`, width: `${size * 100}%` }
      : { top: `${position * 100}%`, height: `${size * 100}%` };

  return (
    <div
      className={`audio-graph-scrollbar is-${orientation}`}
      role="scrollbar"
      aria-label={`${orientation === "horizontal" ? "Horizontal" : "Vertical"} audio graph scroll`}
      aria-controls="audio-graph-routing-canvas"
      aria-orientation={orientation}
      aria-valuemin={0}
      aria-valuemax={Math.round(maximum * 1000)}
      aria-valuenow={Math.round(position * 1000)}
      aria-disabled={maximum === 0}
      tabIndex={maximum === 0 ? -1 : 0}
      onKeyDown={handleKey}
      onPointerDown={jumpToPointer}
    >
      <div
        className="audio-graph-scrollbar-thumb"
        style={thumbStyle}
        onPointerDown={beginThumbDrag}
      />
    </div>
  );
}

export function AudioGraph({
  project,
  plugins,
  getActivityLevels,
}: AudioGraphProps): React.JSX.Element {
  const layout = useMemo(() => createAudioGraphLayout(project), [project]);
  const nodeById = useMemo(() => new Map(layout.nodes.map((node) => [node.id, node])), [layout]);
  const graphCanvas = useRef<HTMLCanvasElement>(null);
  const transformRef = useRef<CanvasTransform>({ zoom: MIN_ZOOM, pan: { x: 0, y: 0 } });
  const activityLevelsRef = useRef<Readonly<Record<string, number>>>({});
  const reducedMotionRef = useRef(false);
  const fitZoomRef = useRef(1);
  const [selectedPluginType, setSelectedPluginType] = useState(plugins[0]?.type ?? "");
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [viewport, setViewport] = useState<AudioGraphViewport>({
    x: 0,
    y: 0,
    width: 1,
    height: 1,
  });

  const renderGraph = useCallback(
    (timestamp = performance.now()): void => {
      const canvas = graphCanvas.current;
      if (!canvas) return;
      renderAudioGraphCanvas({
        canvas,
        layout,
        nodeById,
        transform: transformRef.current,
        levels: activityLevelsRef.current,
        selectedPluginType,
        timestamp,
        reducedMotion: reducedMotionRef.current,
      });
    },
    [layout, nodeById, selectedPluginType],
  );

  const syncViewport = useCallback((): void => {
    const canvas = graphCanvas.current;
    if (!canvas) return;
    const transform = transformRef.current;
    setZoom(transform.zoom);
    setViewport(
      audioGraphViewportForTransform({
        panX: transform.pan.x,
        panY: transform.pan.y,
        zoom: transform.zoom,
        viewportWidth: canvas.clientWidth,
        viewportHeight: canvas.clientHeight,
        graphWidth: layout.width,
        graphHeight: layout.height,
      }),
    );
  }, [layout]);

  const commitTransform = useCallback(
    (next: CanvasTransform, timestamp = performance.now()): void => {
      const canvas = graphCanvas.current;
      if (!canvas) return;
      transformRef.current = clampCanvasTransform(
        next,
        canvas.clientWidth,
        canvas.clientHeight,
        layout.width,
        layout.height,
      );
      syncViewport();
      renderGraph(timestamp);
    },
    [layout, renderGraph, syncViewport],
  );

  const fitGraph = useCallback((): void => {
    const canvas = graphCanvas.current;
    if (!canvas) return;
    const fitZoom = audioGraphFitZoom(
      canvas.clientWidth,
      canvas.clientHeight,
      layout.width,
      layout.height,
    );
    fitZoomRef.current = fitZoom;
    commitTransform({ zoom: fitZoom, pan: { x: 0, y: 0 } });
  }, [commitTransform, layout]);

  useEffect(() => {
    const canvas = graphCanvas.current;
    if (!canvas) return;

    let resizeFrame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => {
        const nextFitZoom = audioGraphFitZoom(
          canvas.clientWidth,
          canvas.clientHeight,
          layout.width,
          layout.height,
        );
        fitZoomRef.current = nextFitZoom;
        const previous = transformRef.current;
        commitTransform({
          zoom: clamp(previous.zoom, nextFitZoom, MAX_ZOOM),
          pan: previous.pan,
        });
      });
    });
    observer.observe(canvas);
    const fitZoom = audioGraphFitZoom(
      canvas.clientWidth,
      canvas.clientHeight,
      layout.width,
      layout.height,
    );
    fitZoomRef.current = fitZoom;
    const previous = transformRef.current;
    commitTransform({ zoom: clamp(previous.zoom, fitZoom, MAX_ZOOM), pan: previous.pan });

    return () => {
      cancelAnimationFrame(resizeFrame);
      observer.disconnect();
    };
  }, [commitTransform, layout]);

  useEffect(() => renderGraph(), [renderGraph]);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = (): void => {
      reducedMotionRef.current = query.matches;
      renderGraph();
    };
    updatePreference();
    query.addEventListener("change", updatePreference);
    return () => query.removeEventListener("change", updatePreference);
  }, [renderGraph]);

  useEffect(() => {
    if (!getActivityLevels) return;
    let frame = 0;
    let lastSample = 0;
    let lastPaint = 0;
    let wasActive = false;
    const updateActivity = (timestamp: number): void => {
      const canvas = graphCanvas.current;
      if (!canvas) return;
      let active = wasActive;
      let sampled = false;
      if (timestamp - lastSample >= 33) {
        activityLevelsRef.current = getActivityLevels();
        active = Object.values(activityLevelsRef.current).some((level) => level > 0.015);
        sampled = true;
        lastSample = timestamp;
      }
      if (
        canvas.clientWidth > 0 &&
        canvas.clientHeight > 0 &&
        !document.hidden &&
        ((active && !reducedMotionRef.current && timestamp - lastPaint >= 33) ||
          (sampled && (active !== wasActive || reducedMotionRef.current || !active)))
      ) {
        renderGraph(timestamp);
        lastPaint = timestamp;
      }
      wasActive = active;
      frame = window.requestAnimationFrame(updateActivity);
    };
    frame = window.requestAnimationFrame(updateActivity);
    return () => window.cancelAnimationFrame(frame);
  }, [getActivityLevels, renderGraph]);

  const beginPan = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    if (event.button !== 1) return;
    event.preventDefault();
    setIsPanning(true);
    let previousX = event.clientX;
    let previousY = event.clientY;
    const move = (pointerEvent: PointerEvent): void => {
      const previous = transformRef.current;
      commitTransform({
        ...previous,
        pan: {
          x: previous.pan.x + pointerEvent.clientX - previousX,
          y: previous.pan.y + pointerEvent.clientY - previousY,
        },
      });
      previousX = pointerEvent.clientX;
      previousY = pointerEvent.clientY;
    };
    const stop = (): void => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      setIsPanning(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };

  const handleCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>): void => {
    const canvas = graphCanvas.current;
    if (!canvas) return;
    const node = audioGraphNodeAtPoint(
      layout,
      canvasWorldPoint(canvas, event.clientX, event.clientY, transformRef.current),
    );
    if (node?.pluginType) setSelectedPluginType(node.pluginType);
  };

  const handleCanvasPointerMove = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    if (isPanning) return;
    const canvas = graphCanvas.current;
    if (!canvas) return;
    const node = audioGraphNodeAtPoint(
      layout,
      canvasWorldPoint(canvas, event.clientX, event.clientY, transformRef.current),
    );
    canvas.style.cursor = node?.pluginType ? "pointer" : "default";
  };

  const handleWheel = (event: React.WheelEvent<HTMLCanvasElement>): void => {
    const canvas = graphCanvas.current;
    if (!canvas) return;
    if (!event.shiftKey) {
      if (event.deltaX === 0 && event.deltaY === 0) return;
      event.preventDefault();
      const previous = transformRef.current;
      commitTransform(panCanvasTransformBy(previous, { x: -event.deltaX, y: -event.deltaY }));
      return;
    }

    const wheelDelta = event.deltaY || event.deltaX;
    if (wheelDelta === 0) return;
    event.preventDefault();
    const bounds = canvas.getBoundingClientRect();
    const previous = transformRef.current;
    const nextZoom = clamp(
      previous.zoom * (wheelDelta < 0 ? 1.12 : 1 / 1.12),
      fitZoomRef.current,
      MAX_ZOOM,
    );
    commitTransform(
      zoomCanvasTransformAtPoint(previous, nextZoom, {
        x: event.clientX - bounds.left,
        y: event.clientY - bounds.top,
      }),
    );
  };

  const changeZoom = useCallback(
    (factor: number): void => {
      const canvas = graphCanvas.current;
      if (!canvas) return;
      const previous = transformRef.current;
      const nextZoom = clamp(previous.zoom * factor, fitZoomRef.current, MAX_ZOOM);
      commitTransform(
        zoomCanvasTransformAtPoint(previous, nextZoom, {
          x: canvas.clientWidth / 2,
          y: canvas.clientHeight / 2,
        }),
      );
    },
    [commitTransform],
  );

  const applyMinimapViewport = useCallback(
    (next: PipViewport): void => {
      const canvas = graphCanvas.current;
      if (!canvas) return;
      const zoomForWidth = canvas.clientWidth / Math.max(1, layout.width * next.width);
      const zoomForHeight = canvas.clientHeight / Math.max(1, layout.height * next.height);
      const nextZoom = clamp(Math.min(zoomForWidth, zoomForHeight), fitZoomRef.current, MAX_ZOOM);
      commitTransform({
        zoom: nextZoom,
        pan: {
          x: -next.x * layout.width * nextZoom,
          y: -next.y * layout.height * nextZoom,
        },
      });
    },
    [commitTransform, layout],
  );

  const renderMinimap = useCallback(
    (context: CanvasRenderingContext2D, size: { width: number; height: number }): void => {
      const innerWidth = Math.max(1, size.width - MINIMAP_PADDING * 2);
      const innerHeight = Math.max(1, size.height - MINIMAP_PADDING * 2);
      const scaleX = innerWidth / layout.width;
      const scaleY = innerHeight / layout.height;
      context.fillStyle = "rgba(4, 10, 14, 0.92)";
      context.fillRect(0, 0, size.width, size.height);
      context.save();
      context.translate(MINIMAP_PADDING, MINIMAP_PADDING);

      for (const edge of layout.edges) {
        const from = nodeById.get(edge.from);
        const to = nodeById.get(edge.to);
        if (!from || !to) continue;
        const fromWidth = from.width ?? NODE_WIDTH;
        const fromHeight = from.height ?? NODE_HEIGHT;
        const toHeight = to.height ?? NODE_HEIGHT;
        const startX = (from.x + fromWidth) * scaleX;
        const startY = (from.y + fromHeight / 2) * scaleY;
        const endX = to.x * scaleX;
        const endY = (to.y + toHeight / 2) * scaleY;
        context.beginPath();
        context.moveTo(startX, startY);
        context.lineTo(endX, endY);
        const isSend = edge.kind === "send" || edge.kind === "send-route";
        context.strokeStyle = isSend ? "#d3a65b" : "#4b9f90";
        context.lineWidth = 1;
        context.setLineDash(isSend ? [3, 2] : []);
        context.stroke();
      }

      context.setLineDash([]);
      for (const node of layout.nodes) {
        if (node.kind === "route") continue;
        context.fillStyle = minimapNodeColor(node.kind);
        context.globalAlpha = node.muted ? 0.5 : 0.9;
        context.fillRect(
          node.x * scaleX,
          node.y * scaleY,
          Math.max(2, (node.width ?? NODE_WIDTH) * scaleX),
          Math.max(2, (node.height ?? NODE_HEIGHT) * scaleY),
        );
      }
      context.restore();
      context.globalAlpha = 1;
    },
    [layout, nodeById],
  );

  return (
    <section className="audio-graph" aria-label="Audio graph">
      <div className="audio-graph-toolbar">
        <span>Live project routing</span>
        <span className="audio-graph-legend">
          <i className="audio-graph-signal" /> Main signal
        </span>
        <span className="audio-graph-legend">
          <i className="audio-graph-send" /> Auxiliary send
        </span>
        <span className="audio-graph-zoom-hint">Wheel pan · Shift-wheel zoom</span>
        <fieldset className="audio-graph-zoom-controls" aria-label="Audio graph zoom controls">
          <button
            type="button"
            aria-label="Zoom out audio graph"
            disabled={zoom <= fitZoomRef.current + 0.001}
            onClick={() => changeZoom(1 / 1.2)}
          >
            −
          </button>
          <button type="button" aria-label="Fit audio graph" onClick={fitGraph}>
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            aria-label="Zoom in audio graph"
            disabled={zoom >= MAX_ZOOM - 0.001}
            onClick={() => changeZoom(1.2)}
          >
            +
          </button>
        </fieldset>
      </div>
      <div
        className={`audio-graph-workspace${inspectorCollapsed ? " is-inspector-collapsed" : ""}`}
      >
        <div className="audio-graph-stage">
          <canvas
            id="audio-graph-routing-canvas"
            ref={graphCanvas}
            className={`audio-graph-canvas${isPanning ? " is-panning" : ""}`}
            aria-label="Canvas audio routing diagram"
            onPointerDown={beginPan}
            onPointerMove={handleCanvasPointerMove}
            onClick={handleCanvasClick}
            onWheel={handleWheel}
          />
          <PipMinimap
            className="audio-graph-minimap"
            ariaLabel="Navigate audio graph minimap"
            fitActive={Math.abs(zoom - fitZoomRef.current) < 0.001}
            top={12}
            viewport={viewport}
            renderCanvas={renderMinimap}
            onViewportChange={applyMinimapViewport}
            onToggleFit={fitGraph}
          />
          <GraphScrollbar
            orientation="horizontal"
            viewport={viewport}
            onViewportChange={applyMinimapViewport}
          />
          <GraphScrollbar
            orientation="vertical"
            viewport={viewport}
            onViewportChange={applyMinimapViewport}
          />
          <span className="audio-graph-scrollbar-corner" aria-hidden="true" />
        </div>
        <aside
          className={`audio-plugin-inspector${inspectorCollapsed ? " is-collapsed" : ""}`}
          aria-label="Plugin DSP topology inspector"
        >
          <div className="audio-plugin-inspector-title">
            {!inspectorCollapsed && (
              <label htmlFor="audio-graph-plugin-select">Plugin internals</label>
            )}
            <button
              type="button"
              aria-label={`${inspectorCollapsed ? "Expand" : "Collapse"} plugin graph sidebar`}
              onClick={() => setInspectorCollapsed((collapsed) => !collapsed)}
            >
              {inspectorCollapsed ? "‹" : "›"}
            </button>
          </div>
          {!inspectorCollapsed && (
            <>
              <select
                id="audio-graph-plugin-select"
                value={selectedPluginType}
                onChange={(event) => setSelectedPluginType(event.target.value)}
              >
                {plugins.map((plugin) => (
                  <option key={plugin.type} value={plugin.type}>
                    {plugin.name}
                  </option>
                ))}
              </select>
              <PluginTopologyGraph
                plugin={plugins.find((plugin) => plugin.type === selectedPluginType)}
              />
            </>
          )}
        </aside>
      </div>
    </section>
  );
}
