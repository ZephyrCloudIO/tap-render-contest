import type { PlaylistClipIndex } from "./ClipIndex";
import { clipRectangle, type PlaylistRectangle, type PlaylistView, visibleRange } from "./geometry";
import type { PlaylistClip } from "./types";

export interface PlaylistSceneClip {
  clip: PlaylistClip;
  rectangle: PlaylistRectangle;
}
export interface PlaylistScene {
  clips: PlaylistSceneClip[];
  startBar: number;
  endBar: number;
  firstLane: number;
  lastLane: number;
}

export function buildPlaylistScene(
  index: PlaylistClipIndex,
  view: PlaylistView,
  overscanPixels = 80,
): PlaylistScene {
  const range = visibleRange(view, overscanPixels);
  return {
    clips: index
      .query(range.firstLane, range.lastLane, range.startBar, range.endBar)
      .map((clip) => ({ clip, rectangle: clipRectangle(clip, view) })),
    ...range,
  };
}
