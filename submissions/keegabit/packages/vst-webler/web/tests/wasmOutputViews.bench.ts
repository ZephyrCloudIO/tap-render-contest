import { bench, describe } from "vitest";
import { WasmOutputViews } from "../worklet/wasm-output-views";

const heap = Float32Array.from({ length: 2048 }, (_, index) => Math.sin(index * 0.01));
const outputLeft = new Float32Array(128);
const outputRight = new Float32Array(128);
const leftPointer = 256;
const rightPointer = 1024;
const cached = new WasmOutputViews();
cached.update(heap, leftPointer, rightPointer, outputLeft.length);
const cachedLeft = cached.left;
const cachedRight = cached.right;
if (!cachedLeft || !cachedRight) throw new Error("Webler benchmark output views are unavailable");

describe("Webler AudioWorklet output copy", () => {
  bench("create two WASM output views per render quantum", () => {
    outputLeft.set(heap.subarray(leftPointer, leftPointer + outputLeft.length));
    outputRight.set(heap.subarray(rightPointer, rightPointer + outputRight.length));
  });

  bench("reuse fixed WASM output views", () => {
    outputLeft.set(cachedLeft);
    outputRight.set(cachedRight);
  });
});
