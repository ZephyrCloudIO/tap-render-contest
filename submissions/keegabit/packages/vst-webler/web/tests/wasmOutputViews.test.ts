import { describe, expect, it, vi } from "vitest";
import { WasmOutputViews } from "../worklet/wasm-output-views";

describe("WasmOutputViews", () => {
  it("retains fixed output views across render quanta", () => {
    const heap = new Float32Array(1024);
    const subarray = vi.spyOn(heap, "subarray");
    const views = new WasmOutputViews();

    expect(views.update(heap, 128, 512, 128)).toBe(true);
    const left = views.left;
    const right = views.right;
    for (let quantum = 0; quantum < 10_000; quantum += 1) {
      expect(views.update(heap, 128, 512, 128)).toBe(false);
    }

    expect(views.left).toBe(left);
    expect(views.right).toBe(right);
    expect(subarray).toHaveBeenCalledTimes(2);
  });

  it("refreshes views when the heap or render quantum changes", () => {
    const firstHeap = new Float32Array(1024);
    const secondHeap = new Float32Array(2048);
    const views = new WasmOutputViews();
    views.update(firstHeap, 128, 512, 128);
    const firstLeft = views.left;

    expect(views.update(secondHeap, 256, 1024, 256)).toBe(true);
    expect(views.heap).toBe(secondHeap);
    expect(views.left).not.toBe(firstLeft);
    expect(views.left).toHaveLength(256);
    expect(views.right).toHaveLength(256);
  });

  it("rejects invalid fixed-heap ranges", () => {
    const views = new WasmOutputViews();
    expect(() => views.update(new Float32Array(128), 64, 96, 64)).toThrow(RangeError);
  });
});
