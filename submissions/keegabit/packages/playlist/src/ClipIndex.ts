import { clipEndBar } from "./geometry";
import type { PlaylistClip } from "./types";

/** Lane-bucketed interval index. Pointer hit tests and scene construction never scan the full arrangement. */
export class PlaylistClipIndex {
  readonly size: number;
  private readonly byLane = new Map<
    number,
    { clips: readonly PlaylistClip[]; maximumEnds: readonly number[] }
  >();

  constructor(clips: readonly PlaylistClip[]) {
    this.size = clips.length;
    const buckets = new Map<number, PlaylistClip[]>();
    for (const clip of clips) {
      const bucket = buckets.get(clip.lane) ?? [];
      bucket.push(clip);
      buckets.set(clip.lane, bucket);
    }
    for (const [lane, bucket] of buckets) {
      bucket.sort(
        (left, right) => left.startBar - right.startBar || left.lengthBars - right.lengthBars,
      );
      const maximumEnds: number[] = [];
      let maximumEnd = Number.NEGATIVE_INFINITY;
      for (const clip of bucket) {
        maximumEnd = Math.max(maximumEnd, clipEndBar(clip));
        maximumEnds.push(maximumEnd);
      }
      this.byLane.set(lane, { clips: bucket, maximumEnds });
    }
  }

  atLane(lane: number): readonly PlaylistClip[] {
    return this.byLane.get(lane)?.clips ?? [];
  }

  queryLane(lane: number, startBar: number, endBar: number): PlaylistClip[] {
    const bucket = this.byLane.get(lane);
    if (!bucket?.clips.length) return [];
    let low = 0;
    let high = bucket.clips.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (bucket.clips[middle].startBar < endBar) low = middle + 1;
      else high = middle;
    }
    const result: PlaylistClip[] = [];
    for (let index = low - 1; index >= 0; index -= 1) {
      const clip = bucket.clips[index];
      if (bucket.maximumEnds[index] <= startBar) break;
      if (clip.startBar < endBar && clipEndBar(clip) > startBar) result.push(clip);
    }
    result.reverse();
    return result;
  }

  query(firstLane: number, lastLane: number, startBar: number, endBar: number): PlaylistClip[] {
    const result: PlaylistClip[] = [];
    for (let lane = firstLane; lane <= lastLane; lane += 1)
      result.push(...this.queryLane(lane, startBar, endBar));
    return result;
  }

  hit(lane: number, bar: number): PlaylistClip | null {
    const matches = this.queryLane(lane, bar - 1e-9, bar + 1e-9);
    return matches[matches.length - 1] ?? null;
  }
}
