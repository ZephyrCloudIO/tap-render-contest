/**
 * Fixed-capacity stable min-heap for AudioWorklet event delivery.
 *
 * Storage is allocated once. Enqueue and shift mutate typed buffers in place, so dense out-of-order
 * MIDI or automation bursts never call Array.splice/slice or grow backing storage on the render
 * thread. Equal-frame events retain message arrival order.
 */
export class BoundedEventQueue<Message> {
  readonly capacity: number;
  private readonly frames: Float64Array;
  private readonly sequences: Float64Array;
  private readonly messages: Array<Message | undefined>;
  private nextSequence = 0;
  private queueSize = 0;

  constructor(capacity: number) {
    if (!Number.isSafeInteger(capacity) || capacity <= 0) {
      throw new RangeError("BoundedEventQueue capacity must be a positive safe integer");
    }
    this.capacity = capacity;
    this.frames = new Float64Array(capacity);
    this.sequences = new Float64Array(capacity);
    this.messages = new Array<Message | undefined>(capacity);
  }

  get size(): number {
    return this.queueSize;
  }

  enqueue(frame: number, message: Message): boolean {
    if (!Number.isFinite(frame)) throw new RangeError("Event frame must be finite");
    if (this.queueSize >= this.capacity) return false;

    const sequence = this.nextSequence;
    this.nextSequence += 1;
    let index = this.queueSize;
    this.queueSize += 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (!this.precedes(frame, sequence, this.frames[parent], this.sequences[parent])) break;
      this.copy(parent, index);
      index = parent;
    }
    this.frames[index] = frame;
    this.sequences[index] = sequence;
    this.messages[index] = message;
    return true;
  }

  peekFrame(): number {
    return this.queueSize === 0 ? Number.POSITIVE_INFINITY : this.frames[0];
  }

  peekMessage(): Message | undefined {
    return this.queueSize === 0 ? undefined : this.messages[0];
  }

  shift(): boolean {
    if (this.queueSize === 0) return false;
    const lastIndex = this.queueSize - 1;
    const lastFrame = this.frames[lastIndex];
    const lastSequence = this.sequences[lastIndex];
    const lastMessage = this.messages[lastIndex];
    this.messages[lastIndex] = undefined;
    this.queueSize = lastIndex;
    if (lastIndex === 0) {
      this.nextSequence = 0;
      return true;
    }

    let index = 0;
    while (true) {
      const left = index * 2 + 1;
      if (left >= this.queueSize) break;
      const right = left + 1;
      let child = left;
      if (right < this.queueSize && this.indexLessThan(right, left)) child = right;
      if (!this.precedes(this.frames[child], this.sequences[child], lastFrame, lastSequence)) {
        break;
      }
      this.copy(child, index);
      index = child;
    }
    this.frames[index] = lastFrame;
    this.sequences[index] = lastSequence;
    this.messages[index] = lastMessage;
    return true;
  }

  clear(): void {
    for (let index = 0; index < this.queueSize; index += 1) this.messages[index] = undefined;
    this.queueSize = 0;
    this.nextSequence = 0;
  }

  private copy(from: number, to: number): void {
    this.frames[to] = this.frames[from];
    this.sequences[to] = this.sequences[from];
    this.messages[to] = this.messages[from];
  }

  private indexLessThan(left: number, right: number): boolean {
    const leftFrame = this.frames[left];
    const rightFrame = this.frames[right];
    return (
      leftFrame < rightFrame ||
      (leftFrame === rightFrame && this.sequences[left] < this.sequences[right])
    );
  }

  private precedes(
    frame: number,
    sequence: number,
    comparisonFrame: number,
    comparisonSequence: number,
  ): boolean {
    return frame < comparisonFrame || (frame === comparisonFrame && sequence < comparisonSequence);
  }
}
