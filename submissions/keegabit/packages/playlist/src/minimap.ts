import type { PipCanvasSize } from "@tap-daw/minimap";
import { clamp, contentTrackHeight, laneHeightFor, laneTop, type PlaylistView } from "./geometry";
import type { PlaylistClip, PlaylistTrack } from "./types";

const DEFAULT_TRACK_COLOR = "#4c565c";

export interface PlaylistMinimapViewport {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function renderPlaylistMinimap(
  context: CanvasRenderingContext2D,
  size: PipCanvasSize,
  clips: readonly PlaylistClip[],
  tracks: readonly PlaylistTrack[],
  view: PlaylistView,
  selectedClipIds: ReadonlySet<string>,
): void {
  context.fillStyle = "#0d151a";
  context.fillRect(0, 0, size.width, size.height);
  context.strokeStyle = "rgba(156, 179, 190, 0.34)";
  context.strokeRect(0.5, 0.5, size.width - 1, size.height - 1);
  const xScale = size.width / Math.max(1, view.barCount * view.barWidth);
  const yScale = size.height / Math.max(1, contentTrackHeight(view));
  for (let lane = 0; lane < view.trackCount; lane += 1) {
    const top = laneTop(lane, view) * yScale;
    const height = Math.max(1, laneHeightFor(lane, view) * yScale);
    const track = tracks[lane];
    context.fillStyle = track?.color ?? (lane % 2 === 0 ? "#111b20" : "#162229");
    context.globalAlpha = track?.color ? 0.18 : 1;
    context.fillRect(0, top, size.width, height);
    context.globalAlpha = 1;
    context.fillStyle = "rgba(156, 179, 190, 0.18)";
    context.fillRect(0, Math.round(top + height) - 1, size.width, 1);
  }
  for (const clip of clips) {
    context.globalAlpha = clip.muted ? 0.35 : selectedClipIds.has(clip.id) ? 1 : 0.86;
    context.fillStyle = clip.color ?? tracks[clip.lane]?.color ?? DEFAULT_TRACK_COLOR;
    context.fillRect(
      clip.startBar * view.barWidth * xScale,
      laneTop(clip.lane, view) * yScale,
      Math.max(1, clip.lengthBars * view.barWidth * xScale),
      Math.max(2, laneHeightFor(clip.lane, view) * yScale - 1),
    );
  }
  context.globalAlpha = 1;
}

export function minimapViewportForView(view: PlaylistView): PlaylistMinimapViewport {
  const contentWidth = Math.max(1, view.barCount * view.barWidth);
  const contentHeight = Math.max(1, contentTrackHeight(view));
  const viewportWidth = Math.max(0, view.width - view.headerWidth);
  const viewportHeight = Math.max(0, view.height - view.rulerHeight);
  const width = clamp(viewportWidth / contentWidth, 0, 1);
  const height = clamp(viewportHeight / contentHeight, 0, 1);
  return {
    x: clamp(view.scrollLeft / contentWidth, 0, 1 - width),
    y: clamp(view.scrollTop / contentHeight, 0, 1 - height),
    width,
    height,
  };
}

export function minimapScrollForViewport(
  viewport: PlaylistMinimapViewport,
  pointerX: number,
  pointerY: number,
  width: number,
  height: number,
  view: PlaylistView,
): { left: number; top: number } {
  const contentWidth = Math.max(1, view.barCount * view.barWidth);
  const contentHeight = Math.max(1, contentTrackHeight(view));
  return {
    left: clamp(
      (pointerX / Math.max(1, width) - viewport.width / 2) * contentWidth,
      0,
      Math.max(0, contentWidth - (view.width - view.headerWidth)),
    ),
    top: clamp(
      (pointerY / Math.max(1, height) - viewport.height / 2) * contentHeight,
      0,
      Math.max(0, contentHeight - (view.height - view.rulerHeight)),
    ),
  };
}
