import { describe, expect, it, vi } from "vitest";
import {
  buildPianoRollMinimapScene,
  MINIMAP_HANDLE_MAX_VIEWPORT_RATIO,
  minimapDomainForNotes,
  minimapHandleLength,
  normalizedViewportForView,
  panNormalizedViewport,
  renderPianoRollMinimapBase,
  renderPianoRollMinimapSelection,
  resizeNormalizedViewport,
  zoomNormalizedViewport,
} from "../src/minimap";

describe("piano-roll minimap geometry", () => {
  it("indexes static glyphs once and redraws only selected note IDs", () => {
    const notes = Array.from({ length: 50_000 }, (_, index) => ({
      id: `note-${index}`,
      step: index % 1_024,
      pitch: 48 + (index % 24),
      lengthSteps: 1,
      velocity: 0.8,
      muted: index === 40_000,
    }));
    const scene = buildPianoRollMinimapScene(
      notes,
      { startStep: 0, endStep: 1_024, minPitch: 48, maxPitch: 71 },
      "#d67d42",
    );
    const context = {
      fillRect: vi.fn(),
      globalAlpha: 1,
      strokeRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D;

    expect(renderPianoRollMinimapBase(context, { width: 220, height: 94 }, scene)).toBe(50_000);
    expect(context.fillRect).toHaveBeenCalledTimes(50_001);
    vi.mocked(context.fillRect).mockClear();
    expect(
      renderPianoRollMinimapSelection(
        context,
        { width: 220, height: 94 },
        scene,
        new Set(["note-1", "note-25000", "note-40000", "missing"]),
      ),
    ).toBe(2);
    expect(context.fillRect).toHaveBeenCalledTimes(2);
  });

  it("caps visible resize handles to 80% of tiny viewport dimensions", () => {
    expect(MINIMAP_HANDLE_MAX_VIEWPORT_RATIO).toBe(0.8);
    expect(minimapHandleLength(20, 42)).toBe(16);
    expect(minimapHandleLength(10, 34)).toBe(8);
    expect(minimapHandleLength(100, 42)).toBe(42);
    expect(minimapHandleLength(100, 34)).toBe(34);
    expect(minimapHandleLength(29.33, 34) / 29.33).toBeLessThanOrEqual(0.8);
  });

  it("uses the complete timeline width and padded note pitch content", () => {
    expect(
      minimapDomainForNotes(
        [
          { id: "low", step: 10, pitch: 60, lengthSteps: 4, velocity: 1 },
          { id: "high", step: 50, pitch: 72, lengthSteps: 2, velocity: 1 },
        ],
        { totalSteps: 1024, minPitch: 0, maxPitch: 127 },
      ),
    ).toEqual({ startStep: 0, endStep: 1024, minPitch: 54, maxPitch: 77 });
  });

  it("keeps a single note from filling the overview", () => {
    expect(
      minimapDomainForNotes([{ id: "solo", step: 100, pitch: 60, lengthSteps: 4, velocity: 1 }], {
        totalSteps: 1024,
        minPitch: 0,
        maxPitch: 127,
      }),
    ).toEqual({ startStep: 0, endStep: 1024, minPitch: 48, maxPitch: 71 });
  });

  it("shifts minimum context inside the legal score boundaries", () => {
    expect(
      minimapDomainForNotes([{ id: "edge", step: 1, pitch: 1, lengthSteps: 2, velocity: 1 }], {
        totalSteps: 128,
        minPitch: 0,
        maxPitch: 127,
      }),
    ).toEqual({ startStep: 0, endStep: 128, minPitch: 0, maxPitch: 23 });
  });

  it("uses a compact default domain for an empty clip", () => {
    expect(minimapDomainForNotes([], { totalSteps: 1024, minPitch: 0, maxPitch: 127 })).toEqual({
      startStep: 0,
      endStep: 1024,
      minPitch: 48,
      maxPitch: 71,
    });
  });

  it("maps the editor scroll and zoom into a normalized viewport", () => {
    expect(
      normalizedViewportForView({
        width: 1076,
        height: 668,
        scrollLeft: 500,
        scrollTop: 320,
        stepWidth: 10,
        rowHeight: 20,
        keyWidth: 76,
        rulerHeight: 28,
        minPitch: 0,
        maxPitch: 127,
        totalSteps: 100,
      }),
    ).toEqual({ x: 0, y: 0.125, width: 1, height: 0.25 });
  });

  it("maps the editor viewport relative to a content-bounded domain", () => {
    expect(
      normalizedViewportForView(
        {
          width: 1076,
          height: 668,
          scrollLeft: 3000,
          scrollTop: 640,
          stepWidth: 10,
          rowHeight: 20,
          keyWidth: 76,
          rulerHeight: 28,
          minPitch: 0,
          maxPitch: 127,
          totalSteps: 1000,
        },
        { startStep: 200, endStep: 600, minPitch: 40, maxPitch: 103 },
      ),
    ).toEqual({ x: 0.25, y: 0.125, width: 0.25, height: 0.5 });
  });

  it("pans without allowing the viewport outside the score", () => {
    expect(panNormalizedViewport({ x: 0.2, y: 0.3, width: 0.4, height: 0.5 }, 0.7, -0.5)).toEqual({
      x: 0.6,
      y: 0,
      width: 0.4,
      height: 0.5,
    });
  });

  it("resizes from every edge while keeping the opposite edge anchored", () => {
    const viewport = { x: 0.2, y: 0.25, width: 0.4, height: 0.5 };
    const fromLeft = resizeNormalizedViewport(viewport, "left", 0.1, 0.1);
    expect(fromLeft.x).toBeCloseTo(0.3, 10);
    expect(fromLeft.width).toBeCloseTo(0.3, 10);
    expect(fromLeft.y).toBe(0.25);
    expect(fromLeft.height).toBe(0.5);
    const fromRight = resizeNormalizedViewport(viewport, "right", 0.2, 0.1);
    expect(fromRight.width).toBeCloseTo(0.6, 10);
    expect(fromRight.x).toBe(viewport.x);
    const fromTop = resizeNormalizedViewport(viewport, "top", -0.1, 0.1);
    expect(fromTop.x).toBe(0.2);
    expect(fromTop.y).toBeCloseTo(0.15, 10);
    expect(fromTop.width).toBe(0.4);
    expect(fromTop.height).toBeCloseTo(0.6, 10);
    const fromBottom = resizeNormalizedViewport(viewport, "bottom", -0.2, 0.1);
    expect(fromBottom.height).toBeCloseTo(0.3, 10);
    expect(fromBottom.y).toBe(viewport.y);
  });

  it("zooms around the point under the cursor", () => {
    const zoomed = zoomNormalizedViewport(
      { x: 0.2, y: 0.25, width: 0.4, height: 0.5 },
      0.25,
      0.75,
      0.5,
    );
    expect(zoomed.x).toBeCloseTo(0.25, 10);
    expect(zoomed.y).toBeCloseTo(0.4375, 10);
    expect(zoomed.width).toBe(0.2);
    expect(zoomed.height).toBe(0.25);
  });
});
