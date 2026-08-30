import { describe, expect, it } from "vitest";
import {
  barToX,
  clipRectangle,
  contentSize,
  loopRange,
  minimumPlaylistBarWidth,
  type PlaylistView,
  pointToCell,
  rulerBarFromX,
  snap,
} from "../src/geometry";

const view: PlaylistView = {
  width: 600,
  height: 220,
  scrollLeft: 0,
  scrollTop: 0,
  barWidth: 50,
  laneHeight: 40,
  headerWidth: 100,
  rulerHeight: 30,
  barCount: 16,
  trackCount: 4,
};

describe("playlist geometry", () => {
  it("keeps fractional bars precise", () => {
    expect(snap(1 / 3, 1 / 16)).toBe(0.3125);
    expect(barToX(1.5, view)).toBe(175);
    expect(
      clipRectangle(
        { id: "x", kind: "pattern", name: "x", startBar: 1.5, lengthBars: 2.25, lane: 2 },
        view,
      ),
    ).toEqual({ x: 175, y: 112, width: 113, height: 36 });
  });

  it("maps pointer coordinates through scroll offsets", () => {
    expect(pointToCell({ x: 150, y: 70 }, view)).toEqual({ bar: 1, lane: 1 });
    expect(pointToCell({ x: 95, y: 70 }, view)).toBeNull();
    expect(contentSize(view)).toEqual({ width: 900, height: 190 });
  });

  it("keeps the furthest zoomed-out view at seven bars", () => {
    expect(minimumPlaylistBarWidth(600, 100)).toBeCloseTo(500 / 7);
    expect(minimumPlaylistBarWidth(200, 100)).toBe(18);
  });

  it("uses individual track heights for clip and pointer geometry", () => {
    const resized = { ...view, laneHeights: [28, 64, 40, 52] };
    expect(pointToCell({ x: 150, y: 82 }, resized)).toEqual({ bar: 1, lane: 1 });
    expect(
      clipRectangle(
        { id: "x", kind: "pattern", name: "x", startBar: 1, lengthBars: 1, lane: 1 },
        resized,
      ),
    ).toMatchObject({ y: 60, height: 60 });
    expect(contentSize(resized)).toEqual({ width: 900, height: 214 });
  });

  it("keeps ruler loop selection responsive across drag direction", () => {
    const scrolled = { ...view, scrollLeft: 116, barWidth: 58, headerWidth: 104 };
    expect(rulerBarFromX(220, scrolled)).toBe(4);
    expect(loopRange(4, 2, 0.25, 16)).toEqual({ startBar: 2, endBar: 4.25 });
  });
});
