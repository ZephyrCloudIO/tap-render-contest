import { clamp, clipEndBar, snap } from "./geometry";
import type { PlaylistClip, PlaylistResizeEdge } from "./types";

export interface PlaylistEditBounds {
  barCount: number;
  trackCount: number;
  minLengthBars?: number;
}

export function createPlaylistClip(
  source: Pick<
    PlaylistClip,
    | "kind"
    | "name"
    | "color"
    | "lengthBars"
    | "sourceId"
    | "preview"
    | "midiNotes"
    | "sourceLengthBars"
  >,
  bar: number,
  lane: number,
  bounds: PlaylistEditBounds,
  idFactory: () => string,
): PlaylistClip {
  const minimumLength = Math.min(bounds.minLengthBars ?? 0.125, bounds.barCount);
  const startBar = clamp(bar, 0, Math.max(0, bounds.barCount - minimumLength));
  return {
    id: idFactory(),
    kind: source.kind,
    sourceId: source.sourceId,
    name: source.name,
    color: source.color,
    preview: source.preview,
    midiNotes: source.midiNotes,
    sourceLengthBars: source.sourceLengthBars ?? source.lengthBars,
    startBar,
    lengthBars: Math.min(Math.max(minimumLength, source.lengthBars), bounds.barCount - startBar),
    lane: clamp(Math.round(lane), 0, Math.max(0, bounds.trackCount - 1)),
  };
}

export function movePlaylistClips(
  clips: readonly PlaylistClip[],
  ids: ReadonlySet<string>,
  deltaBar: number,
  deltaLane: number,
  bounds: PlaylistEditBounds,
  snapBars = 0,
): PlaylistClip[] {
  const selected = clips.filter((clip) => ids.has(clip.id));
  if (!selected.length) return [...clips];
  const snappedDelta = snapBars > 0 ? snap(deltaBar, snapBars) : deltaBar;
  const minStart = Math.min(...selected.map((clip) => clip.startBar));
  const maxEnd = Math.max(...selected.map(clipEndBar));
  const safeDeltaBar = clamp(snappedDelta, -minStart, bounds.barCount - maxEnd);
  const minLane = Math.min(...selected.map((clip) => clip.lane));
  const maxLane = Math.max(...selected.map((clip) => clip.lane));
  const safeDeltaLane = Math.round(clamp(deltaLane, -minLane, bounds.trackCount - 1 - maxLane));
  return clips.map((clip) =>
    ids.has(clip.id)
      ? { ...clip, startBar: clip.startBar + safeDeltaBar, lane: clip.lane + safeDeltaLane }
      : clip,
  );
}

export function resizePlaylistClip(
  clips: readonly PlaylistClip[],
  ids: ReadonlySet<string>,
  edge: PlaylistResizeEdge,
  deltaBar: number,
  bounds: PlaylistEditBounds,
  snapBars = 0,
): PlaylistClip[] {
  const selected = clips.filter((clip) => ids.has(clip.id));
  if (!selected.length) return [...clips];
  const delta = snapBars > 0 ? snap(deltaBar, snapBars) : deltaBar;
  const minimum = bounds.minLengthBars ?? 0.125;
  return clips.map((clip) => {
    if (!ids.has(clip.id) || clip.locked) return clip;
    if (edge === "right") {
      const lengthBars = clamp(clip.lengthBars + delta, minimum, bounds.barCount - clip.startBar);
      return {
        ...clip,
        lengthBars,
        ...(clip.kind === "audio" && clip.stretch
          ? {
              timeStretch: lengthBars / Math.max(minimum, clip.sourceLengthBars ?? clip.lengthBars),
            }
          : clip.kind === "audio"
            ? { timeStretch: undefined }
            : {}),
      };
    }
    const nextStart = clamp(clip.startBar + delta, 0, clipEndBar(clip) - minimum);
    const lengthBars = clipEndBar(clip) - nextStart;
    const sourceDelta = nextStart - clip.startBar;
    return {
      ...clip,
      startBar: nextStart,
      lengthBars,
      ...(clip.kind === "audio" && clip.stretch
        ? {
            timeStretch: lengthBars / Math.max(minimum, clip.sourceLengthBars ?? clip.lengthBars),
            offsetBars: 0,
          }
        : {
            offsetBars: Math.max(0, (clip.offsetBars ?? 0) + sourceDelta),
            ...(clip.kind === "audio" ? { timeStretch: undefined } : {}),
          }),
    };
  });
}

export function duplicatePlaylistClips(
  clips: readonly PlaylistClip[],
  ids: ReadonlySet<string>,
  bounds: PlaylistEditBounds,
  idFactory: () => string,
): { clips: PlaylistClip[]; duplicatedIds: string[] } {
  const selected = clips.filter((clip) => ids.has(clip.id));
  if (!selected.length) return { clips: [...clips], duplicatedIds: [] };
  const minStart = Math.min(...selected.map((clip) => clip.startBar));
  const maxEnd = Math.max(...selected.map(clipEndBar));
  const width = Math.max(bounds.minLengthBars ?? 0.125, maxEnd - minStart);
  const preferredDelta = bounds.barCount - maxEnd >= width ? width : -minStart;
  const deltaBar = clamp(preferredDelta, -minStart, bounds.barCount - maxEnd);
  const duplicated = selected.map((clip) => ({
    ...clip,
    id: idFactory(),
    startBar: clip.startBar + deltaBar,
  }));
  return { clips: [...clips, ...duplicated], duplicatedIds: duplicated.map((clip) => clip.id) };
}

/** Clones a selected group in place so a subsequent drag can position it as a unit. */
export function duplicatePlaylistClipsInPlace(
  clips: readonly PlaylistClip[],
  ids: ReadonlySet<string>,
  idFactory: () => string,
): { clips: PlaylistClip[]; duplicatedIds: string[] } {
  const selected = clips.filter((clip) => ids.has(clip.id));
  if (!selected.length) return { clips: [...clips], duplicatedIds: [] };
  const duplicated = selected.map((clip) => ({ ...clip, id: idFactory() }));
  return { clips: [...clips, ...duplicated], duplicatedIds: duplicated.map((clip) => clip.id) };
}

export function deletePlaylistClips(
  clips: readonly PlaylistClip[],
  ids: ReadonlySet<string>,
): PlaylistClip[] {
  return clips.filter((clip) => !ids.has(clip.id));
}

export function togglePlaylistClipMute(clips: readonly PlaylistClip[], id: string): PlaylistClip[] {
  return clips.map((clip) => (clip.id === id ? { ...clip, muted: !clip.muted } : clip));
}

export function slipPlaylistClips(
  clips: readonly PlaylistClip[],
  ids: ReadonlySet<string>,
  deltaBar: number,
): PlaylistClip[] {
  return clips.map((clip) =>
    ids.has(clip.id) ? { ...clip, offsetBars: (clip.offsetBars ?? 0) + deltaBar } : clip,
  );
}

/** Split a clip in place while preserving its source and preview data. */
export function slicePlaylistClip(
  clips: readonly PlaylistClip[],
  id: string,
  atBar: number,
  idFactory: () => string,
): PlaylistClip[] {
  const result: PlaylistClip[] = [];
  for (const clip of clips) {
    const local = atBar - clip.startBar;
    if (clip.id !== id || local <= 0.001 || local >= clip.lengthBars - 0.001) {
      result.push(clip);
      continue;
    }
    result.push({ ...clip, lengthBars: local });
    result.push({ ...clip, id: idFactory(), startBar: atBar, lengthBars: clip.lengthBars - local });
  }
  return result;
}

export function clipsInRange(
  clips: readonly PlaylistClip[],
  firstBar: number,
  lastBar: number,
  firstLane: number,
  lastLane: number,
): string[] {
  return clips
    .filter(
      (clip) =>
        clip.lane >= firstLane &&
        clip.lane <= lastLane &&
        clip.startBar < lastBar &&
        clipEndBar(clip) > firstBar,
    )
    .map((clip) => clip.id);
}
