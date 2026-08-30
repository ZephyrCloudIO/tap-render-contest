import { describe, expect, it } from "vitest";
import { BoundedMidiEventQueue } from "../worklet/bounded-midi-event-queue";

function drain(queue: BoundedMidiEventQueue): Array<readonly number[]> {
  const result: Array<readonly number[]> = [];
  while (queue.size > 0) {
    result.push([
      queue.peekFrame(),
      queue.peekStatus(),
      queue.peekData1(),
      queue.peekData2(),
      queue.peekNoteId(),
    ]);
    queue.shift();
  }
  return result;
}

describe("BoundedMidiEventQueue", () => {
  it("orders absolute frames and preserves equal-frame note event order", () => {
    const queue = new BoundedMidiEventQueue(8);
    expect(queue.enqueue(256, 0x80, 64, 0, 11)).toBe(true);
    expect(queue.enqueue(128, 0x90, 60, 100, 10)).toBe(true);
    expect(queue.enqueue(128, 0x90, 64, 90, 11)).toBe(true);

    expect(drain(queue)).toEqual([
      [128, 0x90, 60, 100, 10],
      [128, 0x90, 64, 90, 11],
      [256, 0x80, 64, 0, 11],
    ]);
  });

  it("rejects overflow, clears in constant time, and reuses capacity", () => {
    const queue = new BoundedMidiEventQueue(2);
    expect(queue.enqueue(2, 0x90, 60, 127, 1)).toBe(true);
    expect(queue.enqueue(3, 0x80, 60, 0, 1)).toBe(true);
    expect(queue.enqueue(1, 0x90, 62, 127, 2)).toBe(false);
    queue.clear();
    expect(queue.size).toBe(0);
    expect(queue.peekFrame()).toBe(Number.POSITIVE_INFINITY);
    expect(queue.shift()).toBe(false);
    expect(queue.enqueue(1, 0x90, 62, 127, 2)).toBe(true);
  });

  it("rejects invalid capacities and non-finite frames", () => {
    expect(() => new BoundedMidiEventQueue(0)).toThrow(RangeError);
    const queue = new BoundedMidiEventQueue(1);
    expect(() => queue.enqueue(Number.NaN, 0x90, 60, 127, 1)).toThrow(RangeError);
  });
});
