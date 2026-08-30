import { describe, expect, it } from "vitest";
import { BoundedEventQueue } from "../worklet/bounded-event-queue";

function drain<Message>(
  queue: BoundedEventQueue<Message>,
): Array<{ frame: number; message: Message }> {
  const result: Array<{ frame: number; message: Message }> = [];
  while (queue.size > 0) {
    const frame = queue.peekFrame();
    const message = queue.peekMessage();
    queue.shift();
    if (message !== undefined) result.push({ frame, message });
  }
  return result;
}

describe("BoundedEventQueue", () => {
  it("orders out-of-order events by frame and preserves equal-frame arrival order", () => {
    const queue = new BoundedEventQueue<string>(8);
    expect(queue.enqueue(256, "late")).toBe(true);
    expect(queue.enqueue(128, "first-at-128")).toBe(true);
    expect(queue.enqueue(192, "middle")).toBe(true);
    expect(queue.enqueue(128, "second-at-128")).toBe(true);

    expect(drain(queue)).toEqual([
      { frame: 128, message: "first-at-128" },
      { frame: 128, message: "second-at-128" },
      { frame: 192, message: "middle" },
      { frame: 256, message: "late" },
    ]);
  });

  it("rejects overflow without growing and reuses released capacity", () => {
    const queue = new BoundedEventQueue<number>(3);
    expect(queue.enqueue(3, 3)).toBe(true);
    expect(queue.enqueue(1, 1)).toBe(true);
    expect(queue.enqueue(2, 2)).toBe(true);
    expect(queue.enqueue(0, 0)).toBe(false);
    expect(queue.size).toBe(3);
    expect(queue.shift()).toBe(true);
    expect(queue.enqueue(0, 0)).toBe(true);
    expect(drain(queue).map(({ message }) => message)).toEqual([0, 2, 3]);
  });

  it("clears message references and returns an empty sentinel", () => {
    const queue = new BoundedEventQueue<object>(2);
    queue.enqueue(10, {});
    queue.clear();
    expect(queue.size).toBe(0);
    expect(queue.peekFrame()).toBe(Number.POSITIVE_INFINITY);
    expect(queue.peekMessage()).toBeUndefined();
    expect(queue.shift()).toBe(false);
  });
});
