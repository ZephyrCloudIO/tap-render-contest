import createWeblerModule from "../wasm/webler-core.mjs";
import { BoundedEventQueue } from "./bounded-event-queue.ts";
import { BoundedMidiEventQueue } from "./bounded-midi-event-queue.ts";
import { WasmOutputViews } from "./wasm-output-views.ts";

const MAX_QUEUE_SIZE = 4096;
let renderTargetRegistry = globalThis.__gridlineRenderMidiTargets;
if (!renderTargetRegistry) {
  renderTargetRegistry = new Map();
  globalThis.__gridlineRenderMidiTargets = renderTargetRegistry;
}

class WeblerProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.module = null;
    this.handle = 0;
    this.queue = new BoundedEventQueue(MAX_QUEUE_SIZE);
    this.gridlineMidiQueue = new BoundedMidiEventQueue(MAX_QUEUE_SIZE);
    this.reportedQueueOverflow = false;
    this.destroyed = false;
    this.failed = false;
    this.prepared = false;
    this.reportedProcessError = false;
    this.pendingClearRequestId = 0;
    this.outputViews = new WasmOutputViews();
    this.transport = { bpm: 120, beatPosition: 0, playing: false };
    this.wasmBinary = options.processorOptions.wasmBinary;
    this.instanceId = options.processorOptions.instanceId;
    if (typeof this.instanceId === "string" && this.instanceId.length > 0) {
      renderTargetRegistry.set(this.instanceId, this);
    }
    this.port.onmessage = (event) => this.enqueue(event.data);
    this.initialize();
  }

  async initialize() {
    try {
      this.module = await createWeblerModule({
        locateFile: () => "webler-core.wasm",
        wasmBinary: this.wasmBinary,
      });
      this.handle = this.module._webler_create();
      if (!this.handle || !this.module._webler_prepare(this.handle, sampleRate, 128, 2)) {
        throw new Error("The Webler WASM engine could not be prepared.");
      }
      this.prepared = true;
      this.refreshOutputViews(128);
      this.completePendingClear();
      this.port.postMessage({ type: "ready" });
    } catch (error) {
      this.failed = true;
      this.unregisterRenderTarget();
      this.completePendingClear();
      this.port.postMessage({
        type: "initialization-failed",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  refreshOutputViews(length) {
    this.outputViews.update(
      this.module.HEAPF32,
      this.module._webler_output(this.handle, 0) >> 2,
      this.module._webler_output(this.handle, 1) >> 2,
      length,
    );
  }

  enqueue(message) {
    if (this.destroyed) return;
    if (message.type === "clearEvents") {
      this.queue.clear();
      this.gridlineMidiQueue.clear();
      this.reportedQueueOverflow = false;
      this.transport.playing = false;
      this.transport.beatPosition = 0;
      this.pendingClearRequestId = message.requestId;
      this.completePendingClear();
      return;
    }
    const frame =
      "time" in message
        ? Math.max(currentFrame, Math.round(message.time * sampleRate))
        : currentFrame;
    if (this.queue.enqueue(frame, message)) {
      this.reportedQueueOverflow = false;
      return;
    }
    if (this.reportedQueueOverflow) return;
    this.reportedQueueOverflow = true;
    this.port.postMessage({
      type: "diagnostic",
      diagnostic: {
        code: "event-overflow",
        message: "Webler dropped an event because its bounded queue is full.",
      },
    });
  }

  _scheduleGridlineMidi(frame, status, data1, data2, noteId) {
    return this.gridlineMidiQueue.enqueue(frame, status, data1, data2, noteId);
  }

  _clearGridlineMidi() {
    this.gridlineMidiQueue.clear();
  }

  completePendingClear() {
    const requestId = this.pendingClearRequestId;
    if (requestId === 0) return;
    if (this.prepared && this.module && this.handle) {
      this.module._webler_clear_events(this.handle);
      this.module._webler_reset(this.handle);
    } else if (!this.failed) {
      return;
    }
    this.pendingClearRequestId = 0;
    this.port.postMessage({ type: "eventsCleared", requestId });
  }

  applyGridlineMidi(frame, status, data1, data2, noteId, blockStart) {
    const offset = Math.max(0, Math.min(127, frame - blockStart));
    const command = status & 0xf0;
    if (command === 0xb0 && data1 >= 120) {
      this.module._webler_add_note_event(this.handle, 2, 0, 0, 0, offset);
      return;
    }
    if (command === 0x90 && data2 > 0) {
      this.module._webler_add_note_event(this.handle, 0, noteId, data1, data2 / 127, offset);
      return;
    }
    if (command === 0x80 || (command === 0x90 && data2 === 0)) {
      this.module._webler_add_note_event(this.handle, 1, noteId, 0, 0, offset);
    }
  }

  unregisterRenderTarget() {
    if (renderTargetRegistry.get(this.instanceId) === this) {
      renderTargetRegistry.delete(this.instanceId);
    }
  }

  applyEvent(frame, message, blockStart) {
    const offset = Math.max(0, Math.min(127, frame - blockStart));
    if (message.type === "noteOn") {
      this.module._webler_add_note_event(
        this.handle,
        0,
        message.noteId,
        message.pitch,
        message.velocity,
        offset,
      );
    } else if (message.type === "noteOff") {
      this.module._webler_add_note_event(this.handle, 1, message.noteId, 0, 0, offset);
    } else if (message.type === "portamento") {
      this.module._webler_set_portamento(this.handle, message.startPitch, message.seconds);
    } else if (message.type === "parameter") {
      this.module._webler_add_parameter_event(this.handle, message.index, message.value, offset);
    } else if (message.type === "transport") {
      this.transport.bpm = message.bpm;
      this.transport.beatPosition = message.beatPosition;
      this.transport.playing = message.playing;
    } else if (message.type === "allNotesOff") {
      this.module._webler_add_note_event(this.handle, 2, 0, 0, 0, offset);
    } else if (message.type === "setState") {
      for (const [index, value] of message.values) {
        this.module._webler_set_parameter(this.handle, index, value);
      }
    } else if (message.type === "reset") {
      this.module._webler_reset(this.handle);
    } else if (message.type === "destroy") {
      this.destroyed = true;
    }
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (this.destroyed) {
      this.unregisterRenderTarget();
      if (this.module && this.handle) this.module._webler_destroy(this.handle);
      this.handle = 0;
      return false;
    }
    if (!this.module || !this.handle || this.failed || !output?.[0]) return true;
    try {
      this.module._webler_clear_events(this.handle);
      const blockEnd = currentFrame + output[0].length;
      while (this.queue.peekFrame() < blockEnd || this.gridlineMidiQueue.peekFrame() < blockEnd) {
        if (this.gridlineMidiQueue.peekFrame() < this.queue.peekFrame()) {
          const frame = this.gridlineMidiQueue.peekFrame();
          const status = this.gridlineMidiQueue.peekStatus();
          const data1 = this.gridlineMidiQueue.peekData1();
          const data2 = this.gridlineMidiQueue.peekData2();
          const noteId = this.gridlineMidiQueue.peekNoteId();
          this.gridlineMidiQueue.shift();
          this.applyGridlineMidi(frame, status, data1, data2, noteId, currentFrame);
        } else {
          const frame = this.queue.peekFrame();
          const message = this.queue.peekMessage();
          this.queue.shift();
          if (message !== undefined) this.applyEvent(frame, message, currentFrame);
        }
      }
      this.module._webler_process(
        this.handle,
        output[0].length,
        this.transport.bpm,
        this.transport.beatPosition,
        this.transport.playing ? 1 : 0,
      );
      if (
        this.outputViews.heap !== this.module.HEAPF32 ||
        this.outputViews.length !== output[0].length
      )
        this.refreshOutputViews(output[0].length);
      const left = this.outputViews.left;
      const right = this.outputViews.right;
      if (!left || !right) throw new Error("Webler WASM output views are unavailable");
      output[0].set(left);
      if (output[1]) output[1].set(right);
      if (this.transport.playing) {
        this.transport.beatPosition += (output[0].length / sampleRate) * (this.transport.bpm / 60);
      }
    } catch (error) {
      for (const channel of output) channel.fill(0);
      if (!this.reportedProcessError) {
        this.reportedProcessError = true;
        this.port.postMessage({
          type: "diagnostic",
          diagnostic: {
            code: "processor-error",
            message: error instanceof Error ? error.message : String(error),
          },
        });
      }
    }
    return true;
  }
}

registerProcessor("webler-processor", WeblerProcessor);
