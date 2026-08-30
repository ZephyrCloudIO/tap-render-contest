import { describe, expect, it } from "vitest";
import {
  createPlaylistClip,
  duplicatePlaylistClips,
  duplicatePlaylistClipsInPlace,
  movePlaylistClips,
  resizePlaylistClip,
  slicePlaylistClip,
} from "../src/editing";

const bounds = { barCount: 16, trackCount: 4, minLengthBars: 1 / 16 };
const clips = [
  { id: "a", kind: "pattern" as const, name: "A", startBar: 2, lengthBars: 2, lane: 1 },
];

describe("playlist editing", () => {
  it("clamps group movement and preserves fractional placement", () => {
    expect(movePlaylistClips(clips, new Set(["a"]), 99, -99, bounds, 0)[0]).toMatchObject({
      startBar: 14,
      lane: 0,
    });
    expect(movePlaylistClips(clips, new Set(["a"]), 0.37, 0, bounds, 0.25)[0].startBar).toBe(2.25);
  });

  it("resizes from either edge and slices source data", () => {
    expect(resizePlaylistClip(clips, new Set(["a"]), "right", -10, bounds)[0].lengthBars).toBe(
      1 / 16,
    );
    expect(resizePlaylistClip(clips, new Set(["a"]), "left", 0.5, bounds)[0]).toMatchObject({
      startBar: 2.5,
      lengthBars: 1.5,
      offsetBars: 0.5,
    });
    expect(
      slicePlaylistClip(clips, "a", 3, () => "b").map((clip) => [
        clip.id,
        clip.startBar,
        clip.lengthBars,
      ]),
    ).toEqual([
      ["a", 2, 1],
      ["b", 3, 1],
    ]);
  });

  it("records audio stretch when an audio clip is resized", () => {
    const audio = [
      {
        id: "audio",
        kind: "audio" as const,
        name: "Vocal",
        startBar: 1,
        lengthBars: 2,
        sourceLengthBars: 2,
        lane: 0,
      },
    ];
    expect(resizePlaylistClip(audio, new Set(["audio"]), "right", 1, bounds)[0]).toMatchObject({
      lengthBars: 3,
      timeStretch: undefined,
    });
    const stretched = [{ ...audio[0], stretch: true }];
    expect(resizePlaylistClip(stretched, new Set(["audio"]), "right", 1, bounds)[0]).toMatchObject({
      lengthBars: 3,
      timeStretch: 1.5,
    });
    expect(resizePlaylistClip(audio, new Set(["audio"]), "left", 0.5, bounds)[0]).toMatchObject({
      startBar: 1.5,
      lengthBars: 1.5,
      offsetBars: 0.5,
    });
  });

  it("duplicates the selected group into the next available slot", () => {
    const result = duplicatePlaylistClips(clips, new Set(["a"]), bounds, () => "copy");
    expect(result.duplicatedIds).toEqual(["copy"]);
    expect(result.clips).toHaveLength(2);
    expect(result.clips[1]).toMatchObject({ id: "copy", startBar: 4, lengthBars: 2 });
  });

  it("duplicates a selected group in place for shift-drag positioning", () => {
    const result = duplicatePlaylistClipsInPlace(clips, new Set(["a"]), () => "copy");
    expect(result.duplicatedIds).toEqual(["copy"]);
    expect(result.clips[1]).toMatchObject({ id: "copy", startBar: 2, lengthBars: 2, lane: 1 });
  });

  it("creates a bounded clip from an active source", () => {
    const midiNotes = [{ step: 0, pitch: 60, lengthSteps: 4, durationMode: "finite" as const }];
    expect(
      createPlaylistClip(
        { kind: "pattern", name: "Pattern 1", lengthBars: 4, sourceLengthBars: 4, midiNotes },
        14,
        10,
        bounds,
        () => "new",
      ),
    ).toMatchObject({
      id: "new",
      startBar: 14,
      lengthBars: 2,
      lane: 3,
      sourceLengthBars: 4,
      midiNotes,
    });
  });
});
