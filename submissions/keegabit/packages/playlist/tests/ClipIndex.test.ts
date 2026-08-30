import { describe, expect, it } from "vitest";
import { PlaylistClipIndex } from "../src/ClipIndex";

const clips = [
  { id: "long", kind: "audio" as const, name: "long", startBar: 0, lengthBars: 12, lane: 0 },
  { id: "short", kind: "pattern" as const, name: "short", startBar: 8, lengthBars: 1, lane: 0 },
  {
    id: "other-lane",
    kind: "pattern" as const,
    name: "other",
    startBar: 8,
    lengthBars: 4,
    lane: 1,
  },
];

describe("PlaylistClipIndex", () => {
  it("queries overlaps without scanning unrelated lanes", () => {
    const index = new PlaylistClipIndex(clips);
    expect(index.query(0, 0, 10, 11).map((clip) => clip.id)).toEqual(["long"]);
    expect(index.query(1, 1, 8, 9).map((clip) => clip.id)).toEqual(["other-lane"]);
    expect(index.hit(0, 8.5)?.id).toBe("short");
    expect(index.hit(2, 8)).toBeNull();
  });
});
