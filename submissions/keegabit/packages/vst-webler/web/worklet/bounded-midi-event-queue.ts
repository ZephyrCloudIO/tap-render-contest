/** Fixed-capacity stable min-heap for allocation-free render-sequencer MIDI delivery. */
export class BoundedMidiEventQueue {
  readonly capacity: number;
  private readonly frames: Float64Array;
  private readonly sequences: Float64Array;
  private readonly statuses: Uint8Array;
  private readonly data1: Uint8Array;
  private readonly data2: Uint8Array;
  private readonly noteIds: Uint32Array;
  private nextSequence = 0;
  private queueSize = 0;

  constructor(capacity: number) {
    if (!Number.isSafeInteger(capacity) || capacity <= 0) {
      throw new RangeError("BoundedMidiEventQueue capacity must be a positive safe integer");
    }
    this.capacity = capacity;
    this.frames = new Float64Array(capacity);
    this.sequences = new Float64Array(capacity);
    this.statuses = new Uint8Array(capacity);
    this.data1 = new Uint8Array(capacity);
    this.data2 = new Uint8Array(capacity);
    this.noteIds = new Uint32Array(capacity);
  }

  get size(): number {
    return this.queueSize;
  }

  enqueue(frame: number, status: number, data1: number, data2: number, noteId: number): boolean {
    if (!Number.isFinite(frame)) throw new RangeError("MIDI event frame must be finite");
    if (this.queueSize >= this.capacity) return false;
    const sequence = this.nextSequence;
    this.nextSequence += 1;
    let index = this.queueSize;
    this.queueSize += 1;
    while (index > 0) {
      const parent = (index - 1) >>> 1;
      if (!this.precedes(frame, sequence, parent)) break;
      this.copy(parent, index);
      index = parent;
    }
    this.frames[index] = frame;
    this.sequences[index] = sequence;
    this.statuses[index] = status;
    this.data1[index] = data1;
    this.data2[index] = data2;
    this.noteIds[index] = noteId;
    return true;
  }

  peekFrame(): number {
    return this.queueSize === 0 ? Number.POSITIVE_INFINITY : this.frames[0];
  }

  peekStatus(): number {
    return this.statuses[0];
  }

  peekData1(): number {
    return this.data1[0];
  }

  peekData2(): number {
    return this.data2[0];
  }

  peekNoteId(): number {
    return this.noteIds[0];
  }

  shift(): boolean {
    if (this.queueSize === 0) return false;
    const last = this.queueSize - 1;
    const frame = this.frames[last];
    const sequence = this.sequences[last];
    const status = this.statuses[last];
    const data1 = this.data1[last];
    const data2 = this.data2[last];
    const noteId = this.noteIds[last];
    this.queueSize = last;
    if (last === 0) {
      this.nextSequence = 0;
      return true;
    }
    let index = 0;
    while (true) {
      const left = index * 2 + 1;
      if (left >= this.queueSize) break;
      const right = left + 1;
      let child = left;
      if (
        right < this.queueSize &&
        this.precedes(this.frames[right], this.sequences[right], left)
      ) {
        child = right;
      }
      if (!this.precedes(this.frames[child], this.sequences[child], last)) break;
      this.copy(child, index);
      index = child;
    }
    this.frames[index] = frame;
    this.sequences[index] = sequence;
    this.statuses[index] = status;
    this.data1[index] = data1;
    this.data2[index] = data2;
    this.noteIds[index] = noteId;
    return true;
  }

  clear(): void {
    this.queueSize = 0;
    this.nextSequence = 0;
  }

  private copy(from: number, to: number): void {
    this.frames[to] = this.frames[from];
    this.sequences[to] = this.sequences[from];
    this.statuses[to] = this.statuses[from];
    this.data1[to] = this.data1[from];
    this.data2[to] = this.data2[from];
    this.noteIds[to] = this.noteIds[from];
  }

  private precedes(frame: number, sequence: number, index: number): boolean {
    return (
      frame < this.frames[index] ||
      (frame === this.frames[index] && sequence < this.sequences[index])
    );
  }
}
