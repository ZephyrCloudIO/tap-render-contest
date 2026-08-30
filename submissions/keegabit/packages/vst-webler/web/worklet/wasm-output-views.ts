export class WasmOutputViews {
  heap: Float32Array<ArrayBufferLike> | null = null;
  left: Float32Array<ArrayBufferLike> | null = null;
  right: Float32Array<ArrayBufferLike> | null = null;
  length = 0;
  private leftPointer = -1;
  private rightPointer = -1;

  update(
    heap: Float32Array<ArrayBufferLike>,
    leftPointer: number,
    rightPointer: number,
    length: number,
  ): boolean {
    if (
      this.heap === heap &&
      this.leftPointer === leftPointer &&
      this.rightPointer === rightPointer &&
      this.length === length
    )
      return false;
    if (
      !Number.isSafeInteger(leftPointer) ||
      !Number.isSafeInteger(rightPointer) ||
      !Number.isSafeInteger(length) ||
      leftPointer < 0 ||
      rightPointer < 0 ||
      length <= 0 ||
      leftPointer + length > heap.length ||
      rightPointer + length > heap.length
    )
      throw new RangeError("Webler WASM output views exceed the fixed audio heap");

    this.heap = heap;
    this.leftPointer = leftPointer;
    this.rightPointer = rightPointer;
    this.length = length;
    this.left = heap.subarray(leftPointer, leftPointer + length);
    this.right = heap.subarray(rightPointer, rightPointer + length);
    return true;
  }
}
