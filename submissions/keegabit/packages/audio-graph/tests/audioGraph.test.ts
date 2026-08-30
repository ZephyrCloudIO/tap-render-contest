import { describe, expect, it } from "vitest";
import {
  type AudioGraphProject,
  audioGraphFitZoom,
  audioGraphNodeAtPoint,
  audioGraphViewportForTransform,
  clampCanvasTransform,
  createAudioGraphLayout,
  panCanvasTransformBy,
  zoomCanvasTransformAtPoint,
} from "../src";

function createGraphProject(): AudioGraphProject {
  return {
    tracks: [
      {
        id: "track-1",
        mixerChannelId: "channel-1",
        name: "Lead",
        muted: false,
        sourceLabel: "simple-synth",
      },
    ],
    mixerChannels: [
      {
        id: "channel-1",
        name: "Lead bus",
        muted: false,
        masterSendEnabled: true,
        sends: [],
        inserts: [],
      },
      {
        id: "channel-2",
        name: "FX bus",
        muted: false,
        masterSendEnabled: true,
        sends: [],
        inserts: [],
      },
    ],
    masterChannel: {
      id: "master",
      name: "Master",
      muted: false,
      sends: [],
      inserts: [],
    },
  };
}

describe("createAudioGraphLayout", () => {
  it("shows track routing, enabled insert chains, master routing, and active sends", () => {
    const base = createGraphProject();
    const source = {
      ...base.mixerChannels[0],
      inserts: [{ id: "delay-1", pluginType: "delay", name: "Delay", enabled: true }],
      sends: [{ destinationId: "channel-2", level: 0.5, sidechain: true }],
    };
    const project = { ...base, mixerChannels: [source, base.mixerChannels[1]] };

    const graph = createAudioGraphLayout(project);

    expect(graph.nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "track:track-1", kind: "track" }),
        expect.objectContaining({ id: "channel:channel-1", kind: "channel" }),
        expect.objectContaining({ id: "insert:channel-1:delay-1", kind: "plugin" }),
        expect.objectContaining({ id: "master-bus:channel-1", kind: "bus" }),
        expect.objectContaining({ id: "master-bus:channel-2", kind: "bus" }),
        expect.objectContaining({ id: "audio-output", kind: "output" }),
      ]),
    );
    expect(graph.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ from: "track:track-1", to: "channel:channel-1", kind: "signal" }),
        expect.objectContaining({ from: "channel:channel-1", to: "insert:channel-1:delay-1" }),
        expect.objectContaining({
          from: "insert:channel-1:delay-1",
          to: "master-bus:channel-1",
          kind: "bus-input",
        }),
        expect.objectContaining({ kind: "bus" }),
        expect.objectContaining({ to: "channel:master", kind: "signal" }),
        expect.objectContaining({ kind: "send-route" }),
        expect.objectContaining({ kind: "send", label: "50% sidechain" }),
      ]),
    );
    expect(
      graph.edges.some(
        (edge) => edge.to === "channel:master" && edge.from.startsWith("channel:channel-"),
      ),
    ).toBe(false);
    const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
    expect(nodesById.get("track:track-1")?.y).toBe(nodesById.get("channel:channel-1")?.y);
    expect(nodesById.get("insert:channel-1:delay-1")?.y).toBe(
      nodesById.get("channel:channel-1")?.y,
    );
  });

  it("excludes bypassed inserts and zero-level sends from active signal paths", () => {
    const base = createGraphProject();
    const source = {
      ...base.mixerChannels[0],
      inserts: [{ id: "filter-1", pluginType: "filter", name: "Filter", enabled: false }],
      sends: [{ destinationId: "channel-2", level: 0, sidechain: false }],
    };
    const graph = createAudioGraphLayout({
      ...base,
      mixerChannels: [source, base.mixerChannels[1]],
    });

    expect(graph.nodes.some((node) => node.id === "insert:channel-1:filter-1")).toBe(false);
    expect(graph.edges.some((edge) => edge.kind === "send")).toBe(false);
    expect(graph.edges.some((edge) => edge.kind === "send-route")).toBe(false);
  });

  it("leaves channels with their master send disabled off the summing rail", () => {
    const base = createGraphProject();
    const disconnected = { ...base.mixerChannels[0], masterSendEnabled: false };
    const graph = createAudioGraphLayout({
      ...base,
      mixerChannels: [disconnected, base.mixerChannels[1]],
    });

    expect(graph.nodes.some((node) => node.id === "master-bus:channel-1")).toBe(false);
    expect(graph.nodes.some((node) => node.id === "master-bus:channel-2")).toBe(true);
  });

  it("routes tracks assigned directly to master into their own summing-rail taps", () => {
    const base = createGraphProject();
    const directTrack = { ...base.tracks[0], mixerChannelId: "master" };
    const graph = createAudioGraphLayout({ ...base, tracks: [directTrack] });

    expect(graph.nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "master-bus:track:track-1", kind: "bus" }),
      ]),
    );
    expect(graph.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          from: "track:track-1",
          to: "master-bus:track:track-1",
          kind: "bus-input",
        }),
      ]),
    );
  });
});

describe("audioGraphViewportForTransform", () => {
  it("maps canvas pan and zoom into a bounded minimap viewport", () => {
    expect(
      audioGraphViewportForTransform({
        panX: -500,
        panY: -150,
        zoom: 1,
        viewportWidth: 1000,
        viewportHeight: 500,
        graphWidth: 2500,
        graphHeight: 1000,
      }),
    ).toEqual({ x: 0.2, y: 0.15, width: 0.4, height: 0.5 });
  });

  it("fills and clamps axes when the canvas graph does not overflow", () => {
    expect(
      audioGraphViewportForTransform({
        panX: -50,
        panY: -20,
        zoom: 1,
        viewportWidth: 1200,
        viewportHeight: 700,
        graphWidth: 1200,
        graphHeight: 700,
      }),
    ).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });
});

describe("audioGraphFitZoom", () => {
  it("uses the limiting axis so the complete graph fits in the canvas", () => {
    expect(audioGraphFitZoom(900, 500, 1800, 800)).toBe(0.5);
    expect(audioGraphFitZoom(900, 300, 1800, 800)).toBe(0.375);
  });

  it("does not enlarge an already fitting graph", () => {
    expect(audioGraphFitZoom(1200, 800, 600, 400)).toBe(1);
  });
});

describe("canvas viewport math", () => {
  it("keeps the world point under the cursor fixed while zooming", () => {
    const previous = { zoom: 1, pan: { x: -200, y: -80 } };
    const point = { x: 320, y: 180 };
    const before = {
      x: (point.x - previous.pan.x) / previous.zoom,
      y: (point.y - previous.pan.y) / previous.zoom,
    };
    const next = zoomCanvasTransformAtPoint(previous, 1.75, point);

    expect((point.x - next.pan.x) / next.zoom).toBeCloseTo(before.x);
    expect((point.y - next.pan.y) / next.zoom).toBeCloseTo(before.y);
  });

  it("clamps panning to the visible graph extents", () => {
    expect(clampCanvasTransform({ zoom: 1, pan: { x: 80, y: -900 } }, 900, 500, 1800, 800)).toEqual(
      { zoom: 1, pan: { x: 0, y: -300 } },
    );
  });

  it("maps wheel deltas into two-dimensional canvas panning", () => {
    expect(
      panCanvasTransformBy({ zoom: 0.75, pan: { x: -200, y: -100 } }, { x: -24, y: -120 }),
    ).toEqual({ zoom: 0.75, pan: { x: -224, y: -220 } });
  });

  it("hit-tests deterministic layout nodes without a graph runtime", () => {
    const graph = createAudioGraphLayout(createGraphProject());
    const channel = graph.nodes.find((node) => node.id === "channel:channel-1");
    expect(channel).toBeDefined();
    expect(
      audioGraphNodeAtPoint(graph, {
        x: (channel?.x ?? 0) + 12,
        y: (channel?.y ?? 0) + 12,
      })?.id,
    ).toBe("channel:channel-1");
    expect(audioGraphNodeAtPoint(graph, { x: -100, y: -100 })).toBeUndefined();
  });
});
