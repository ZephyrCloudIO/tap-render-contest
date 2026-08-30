import { describe, expect, it } from "vitest";
import { PlaylistClipIndex } from "../src/ClipIndex";
import type { PlaylistView } from "../src/geometry";
import { renderPlaylistCanvas, renderPlaylistOverlayCanvas } from "../src/renderCanvas";
import { buildPlaylistScene } from "../src/scene";

function recordingContext(): CanvasRenderingContext2D {
  const state: Record<PropertyKey, unknown> = { fillStyle: "#000", globalAlpha: 1 };
  return new Proxy(state, {
    get(target, property) {
      if (property in target) return target[property];
      return () => undefined;
    },
    set(target, property, value) {
      target[property] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

describe("playlist canvas renderer", () => {
  it("renders only visible clips and returns telemetry", () => {
    const view: PlaylistView = {
      width: 500,
      height: 180,
      scrollLeft: 0,
      scrollTop: 0,
      barWidth: 40,
      laneHeight: 36,
      headerWidth: 90,
      rulerHeight: 28,
      barCount: 128,
      trackCount: 8,
    };
    const clips = [
      {
        id: "visible",
        kind: "audio" as const,
        name: "Audio",
        startBar: 1,
        lengthBars: 2,
        lane: 1,
        preview: [0, 1, 0.2],
      },
      { id: "far", kind: "pattern" as const, name: "Far", startBar: 120, lengthBars: 1, lane: 1 },
    ];
    const stats = renderPlaylistCanvas(recordingContext(), {
      scene: buildPlaylistScene(new PlaylistClipIndex(clips), view),
      view,
      tracks: Array.from({ length: 8 }, (_, lane) => ({
        id: String(lane),
        name: `T${lane}`,
        color: "#fff",
      })),
      stepsPerBar: 16,
      selectedClipIds: new Set(),
    });
    expect(stats.visibleClips).toBe(1);
    expect(stats.drawCalls).toBeGreaterThan(1);
  });

  it("renders transport state independently from the arrangement scene", () => {
    const view: PlaylistView = {
      width: 500,
      height: 180,
      scrollLeft: 0,
      scrollTop: 0,
      barWidth: 40,
      laneHeight: 36,
      headerWidth: 90,
      rulerHeight: 28,
      barCount: 128,
      trackCount: 8,
    };

    expect(renderPlaylistOverlayCanvas(recordingContext(), { view, playheadBar: 1.125 })).toEqual(
      expect.objectContaining({ drawCalls: 2 }),
    );
    expect(renderPlaylistOverlayCanvas(recordingContext(), { view })).toEqual(
      expect.objectContaining({ drawCalls: 0 }),
    );
  });
});
