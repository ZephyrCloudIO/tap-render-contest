import { describe, expect, it } from "vitest";
import {
  elasticHorizonEdgeSpeed,
  horizontalScrollbarGeometry,
  noteDragEdgeVelocity,
  noteDragVerticalEdgeVelocity,
  retractedTimelineEnd,
  scrollDeltaForThumbDelta,
  timelineGrowthForScrollbarDrag,
} from "../src/scrollbar";

describe("piano-roll horizontal scrollbar", () => {
  it("maps the visible timeline and scroll offset into a thumb", () => {
    expect(horizontalScrollbarGeometry(500, 1000, 4000, 800)).toEqual({
      thumbLeft: 100,
      thumbWidth: 200,
      thumbTravel: 600,
      scrollRange: 3000,
    });
  });

  it("keeps a full-width thumb when the timeline fits", () => {
    expect(horizontalScrollbarGeometry(0, 1000, 800, 800)).toEqual({
      thumbLeft: 0,
      thumbWidth: 800,
      thumbTravel: 0,
      scrollRange: 0,
    });
  });

  it("converts thumb movement back into content scrolling", () => {
    expect(scrollDeltaForThumbDelta(40, { thumbTravel: 600, scrollRange: 3000 })).toBe(200);
    expect(scrollDeltaForThumbDelta(40, { thumbTravel: 0, scrollRange: 0 })).toBe(0);
  });

  it("grows one bar per 96 pixels of end overscroll", () => {
    expect(timelineGrowthForScrollbarDrag(48, 16)).toBe(8);
    expect(timelineGrowthForScrollbarDrag(96, 16)).toBe(16);
    expect(timelineGrowthForScrollbarDrag(-20, 16)).toBe(0);
  });

  it("retracts unused Elastic Horizon space without crossing the view or notes", () => {
    expect(retractedTimelineEnd(160, 128, 140, 96, 16)).toBe(144);
    expect(retractedTimelineEnd(160, 128, 140, 192, 16)).toBe(140);
    expect(retractedTimelineEnd(160, 152, 140, 192, 16)).toBe(152);
  });

  it("accelerates edge-drag growth while keeping it controlled", () => {
    expect(elasticHorizonEdgeSpeed(0)).toBe(0);
    expect(elasticHorizonEdgeSpeed(32)).toBe(48);
    expect(elasticHorizonEdgeSpeed(500)).toBe(120);
  });

  it("turns held note drags into bidirectional edge scrolling", () => {
    expect(noteDragEdgeVelocity(60, 1000, 64)).toBe(-156);
    expect(noteDragEdgeVelocity(500, 1000, 64)).toBe(0);
    expect(noteDragEdgeVelocity(992, 1000, 64)).toBe(30);
  });

  it("scrolls left four times faster than the equivalent right edge depth", () => {
    expect(noteDragEdgeVelocity(72, 1000, 64)).toBe(-120);
    expect(noteDragEdgeVelocity(992, 1000, 64)).toBe(30);
  });

  it("turns note drags at the top and bottom into vertical scrolling", () => {
    expect(noteDragVerticalEdgeVelocity(26, 600, 28)).toBeLessThan(0);
    expect(noteDragVerticalEdgeVelocity(300, 600, 28)).toBe(0);
    expect(noteDragVerticalEdgeVelocity(594, 600, 28)).toBeGreaterThan(0);
  });
});
