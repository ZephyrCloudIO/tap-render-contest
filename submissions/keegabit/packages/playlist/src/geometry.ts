import type { PlaylistClip } from "./types";

export interface PlaylistView {
  width: number;
  height: number;
  scrollLeft: number;
  scrollTop: number;
  barWidth: number;
  laneHeight: number;
  headerWidth: number;
  rulerHeight: number;
  barCount: number;
  trackCount: number;
  laneHeights?: readonly number[];
}

export interface PlaylistPoint {
  x: number;
  y: number;
}
export interface PlaylistRectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface PlaylistCell {
  bar: number;
  lane: number;
}

export const DEFAULT_PLAYLIST_HEADER_WIDTH = 104;
export const DEFAULT_PLAYLIST_RULER_HEIGHT = 30;
export const DEFAULT_PLAYLIST_BAR_WIDTH = 58;
export const DEFAULT_PLAYLIST_LANE_HEIGHT = 40;
export const MIN_PLAYLIST_ZOOM_BARS = 7;
export const MIN_PLAYLIST_BAR_WIDTH = 18;
export const MAX_PLAYLIST_BAR_WIDTH = 640;

export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

export function minimumPlaylistBarWidth(
  viewportWidth: number,
  headerWidth = DEFAULT_PLAYLIST_HEADER_WIDTH,
  minimumBars = MIN_PLAYLIST_ZOOM_BARS,
): number {
  const gridWidth = Math.max(0, viewportWidth - headerWidth);
  return Math.max(MIN_PLAYLIST_BAR_WIDTH, gridWidth / Math.max(1, minimumBars));
}

export function playlistTimelineEndForClips(
  clips: readonly PlaylistClip[],
  maximumBars: number,
  minimumBars = MIN_PLAYLIST_ZOOM_BARS,
  trailingEmptyBars = 2,
): number {
  const clipEnd = clips.reduce(
    (end, clip) => Math.max(end, clip.startBar + Math.max(0, clip.lengthBars)),
    0,
  );
  return Math.min(
    Math.max(1, maximumBars),
    Math.max(minimumBars, Math.ceil(clipEnd + Math.max(0, trailingEmptyBars))),
  );
}

export function snap(value: number, quantum: number, mode: "floor" | "round" = "round"): number {
  if (!Number.isFinite(quantum) || quantum <= 0) return value;
  const units = mode === "floor" ? Math.floor(value / quantum + 1e-9) : Math.round(value / quantum);
  return Number((units * quantum).toFixed(9));
}

export function contentSize(view: PlaylistView): { width: number; height: number } {
  return {
    width: view.headerWidth + view.barCount * view.barWidth,
    height: view.rulerHeight + contentTrackHeight(view),
  };
}

export function laneHeightFor(lane: number, view: PlaylistView): number {
  return Math.max(1, view.laneHeights?.[lane] ?? view.laneHeight);
}

export function laneTop(lane: number, view: PlaylistView): number {
  let top = 0;
  for (let index = 0; index < lane; index += 1) top += laneHeightFor(index, view);
  return top;
}

export function contentTrackHeight(view: PlaylistView): number {
  let height = 0;
  for (let lane = 0; lane < view.trackCount; lane += 1) height += laneHeightFor(lane, view);
  return height;
}

export function laneAtContentY(contentY: number, view: PlaylistView): number {
  let top = 0;
  for (let lane = 0; lane < view.trackCount; lane += 1) {
    const height = laneHeightFor(lane, view);
    if (contentY < top + height) return lane;
    top += height;
  }
  return Math.max(0, view.trackCount - 1);
}

export function barToX(bar: number, view: PlaylistView): number {
  return view.headerWidth + bar * view.barWidth - view.scrollLeft;
}

export function laneToY(lane: number, view: PlaylistView): number {
  return view.rulerHeight + laneTop(lane, view) - view.scrollTop;
}

export function clipRectangle(clip: PlaylistClip, view: PlaylistView): PlaylistRectangle {
  const x = Math.round(barToX(clip.startBar, view));
  const end = Math.round(barToX(clip.startBar + clip.lengthBars, view));
  return {
    x,
    y: laneToY(clip.lane, view) + 2,
    width: Math.max(4, end - x),
    height: Math.max(4, laneHeightFor(clip.lane, view) - 4),
  };
}

export function visibleRange(
  view: PlaylistView,
  overscanPixels = 80,
): {
  startBar: number;
  endBar: number;
  firstLane: number;
  lastLane: number;
} {
  const barOverscan = overscanPixels / Math.max(1, view.barWidth);
  const laneOverscan = Math.ceil(overscanPixels / Math.max(1, view.laneHeight));
  const visibleTop = Math.max(0, view.scrollTop - overscanPixels);
  const visibleBottom = view.scrollTop + view.height - view.rulerHeight + overscanPixels;
  let firstLane = 0;
  while (firstLane < view.trackCount - 1 && laneTop(firstLane + 1, view) < visibleTop)
    firstLane += 1;
  let lastLane = firstLane;
  while (
    lastLane < view.trackCount - 1 &&
    laneTop(lastLane, view) + laneHeightFor(lastLane, view) < visibleBottom
  )
    lastLane += 1;
  firstLane = Math.max(0, firstLane - laneOverscan);
  lastLane = Math.min(view.trackCount - 1, lastLane + laneOverscan);
  return {
    startBar: Math.max(0, view.scrollLeft / view.barWidth - barOverscan),
    endBar: Math.min(
      view.barCount,
      (view.scrollLeft + view.width - view.headerWidth) / view.barWidth + barOverscan,
    ),
    firstLane,
    lastLane,
  };
}

export function pointToCell(point: PlaylistPoint, view: PlaylistView): PlaylistCell | null {
  if (point.x < view.headerWidth || point.y < view.rulerHeight) return null;
  const bar = (point.x - view.headerWidth + view.scrollLeft) / view.barWidth;
  const lane = laneAtContentY(point.y - view.rulerHeight + view.scrollTop, view);
  if (bar < 0 || bar >= view.barCount || lane < 0 || lane >= view.trackCount) return null;
  return { bar, lane };
}

export function pointToRulerBar(point: PlaylistPoint, view: PlaylistView): number | null {
  if (point.x < view.headerWidth || point.y >= view.rulerHeight) return null;
  return rulerBarFromX(point.x, view);
}

/** Converts a canvas x coordinate to a clamped timeline bar, independent of y. */
export function rulerBarFromX(x: number, view: PlaylistView): number {
  return clamp((x - view.headerWidth + view.scrollLeft) / view.barWidth, 0, view.barCount);
}

/** Returns the snapped loop range for a ruler drag, including the active cell. */
export function loopRange(
  anchorBar: number,
  currentBar: number,
  quantum: number,
  barCount: number,
): { startBar: number; endBar: number } {
  const step = Number.isFinite(quantum) && quantum > 0 ? quantum : 1 / 16;
  const limit = Math.max(0, barCount);
  const startBar = clamp(Math.min(anchorBar, currentBar), 0, limit);
  const endBar = Math.min(limit, Math.max(startBar + step, Math.max(anchorBar, currentBar) + step));
  return { startBar, endBar };
}

export function resizeAnchorScrollOffset(
  pointer: number,
  oldBarWidth: number,
  nextBarWidth: number,
  scrollLeft: number,
  headerWidth = DEFAULT_PLAYLIST_HEADER_WIDTH,
): number {
  const bar = (pointer - headerWidth + scrollLeft) / oldBarWidth;
  return Math.max(0, bar * nextBarWidth - (pointer - headerWidth));
}

export function clipEndBar(clip: PlaylistClip): number {
  return clip.startBar + Math.max(0, clip.lengthBars);
}
