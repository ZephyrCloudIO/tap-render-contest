export const RENDER_PLAYLIST_PROCESSOR_NAME = "gridline-render-playlist-player";
export const RENDER_PLAYLIST_KIND = 3;
export const MAX_RENDER_PLAYLIST_ITEMS = 4_096;
export const MAX_RENDER_PLAYLIST_RESOURCES = 1_024;

export interface PlaylistResourceMessage {
  channels: Float32Array<ArrayBuffer>[];
  sampleRate: number;
}

export interface ConfigurePlaylistResourcesMessage {
  configId: number;
  resources: Array<PlaylistResourceMessage | null>;
  type: "configure-playlist-resources";
}

export interface ConfigurePlaylistItemsMessage {
  configId: number;
  gains: Float32Array<ArrayBuffer>;
  resourceIndices: Uint32Array<ArrayBuffer>;
  stretch: Uint8Array<ArrayBuffer>;
  timelineDurationFrames: Float64Array<ArrayBuffer>;
  type: "configure-playlist-items";
}

export interface RenderPlaylistControlMessage {
  requestId?: number;
  type: "clear" | "destroy";
}

export interface RenderPlaylistTarget {
  _clearGridlinePlaylist(): void;
  _scheduleGridlinePlaylist(
    frame: number,
    endFrame: number,
    itemIndex: number,
    sourceOffset: number,
    noteId: number,
  ): boolean;
  _scheduleGridlinePlaylistClear(frame: number): boolean;
}

/** Serialized into AudioWorkletGlobalScope; all process-time storage is fixed. */
export function getRenderPlaylistPlayerProcessor(processorName: string): void {
  const scope = globalThis as unknown as {
    AudioWorkletProcessor: new () => { port: MessagePort };
    currentFrame: number;
    registerProcessor: (
      name: string,
      processor: new (options: AudioWorkletNodeOptions) => unknown,
    ) => void;
    sampleRate: number;
    __gridlineRenderPlaylistTargets?: Map<string, RenderPlaylistTarget>;
  };
  const MAX_EVENTS = 4_096;
  const MAX_VOICES = 128;
  const CLEAR_ITEM = 0xffff_ffff;

  interface Resource {
    channels: Float32Array[];
    sampleRate: number;
  }

  class GridlineRenderPlaylistPlayer
    extends scope.AudioWorkletProcessor
    implements RenderPlaylistTarget
  {
    private readonly instanceId: string;
    private destroyed = false;
    private resources: Array<Resource | null> = [];
    private itemGains = new Float32Array(0);
    private itemResourceIndices = new Uint32Array(0);
    private itemStretch = new Uint8Array(0);
    private itemTimelineDurationFrames = new Float64Array(0);
    private readonly eventFrames = new Float64Array(MAX_EVENTS);
    private readonly eventEndFrames = new Float64Array(MAX_EVENTS);
    private readonly eventItemIndices = new Uint32Array(MAX_EVENTS);
    private readonly eventSourceOffsets = new Float64Array(MAX_EVENTS);
    private readonly eventNoteIds = new Uint32Array(MAX_EVENTS);
    private eventHead = 0;
    private eventCount = 0;
    private scheduledClearFrame = Number.POSITIVE_INFINITY;
    private readonly voiceActive = new Uint8Array(MAX_VOICES);
    private readonly voiceItemIndices = new Uint32Array(MAX_VOICES);
    private readonly voiceStartFrames = new Float64Array(MAX_VOICES);
    private readonly voiceEndFrames = new Float64Array(MAX_VOICES);
    private readonly voiceSourceOffsets = new Float64Array(MAX_VOICES);
    private readonly voiceNoteIds = new Uint32Array(MAX_VOICES);

    constructor(options: AudioWorkletNodeOptions) {
      super();
      this.instanceId = (options.processorOptions as { instanceId?: string }).instanceId ?? "";
      const targets =
        scope.__gridlineRenderPlaylistTargets ?? new Map<string, RenderPlaylistTarget>();
      scope.__gridlineRenderPlaylistTargets = targets;
      targets.set(this.instanceId, this);
      this.port.onmessage = (event: MessageEvent) => {
        const message = event.data as
          | ConfigurePlaylistResourcesMessage
          | ConfigurePlaylistItemsMessage
          | RenderPlaylistControlMessage;
        if (message.type === "configure-playlist-resources") {
          this.resources = message.resources.map((resource) =>
            resource ? { channels: resource.channels, sampleRate: resource.sampleRate } : null,
          );
          this._clearGridlinePlaylist();
          this.port.postMessage({ configId: message.configId, type: "configured" });
        } else if (message.type === "configure-playlist-items") {
          this.itemGains = message.gains;
          this.itemResourceIndices = message.resourceIndices;
          this.itemStretch = message.stretch;
          this.itemTimelineDurationFrames = message.timelineDurationFrames;
          this._clearGridlinePlaylist();
          this.port.postMessage({ configId: message.configId, type: "configured" });
        } else if (message.type === "clear") {
          this._clearGridlinePlaylist();
          this.port.postMessage({ requestId: message.requestId, type: "cleared" });
        } else if (message.type === "destroy") {
          this._clearGridlinePlaylist();
          this.destroyed = true;
          scope.__gridlineRenderPlaylistTargets?.delete(this.instanceId);
        }
      };
    }

    _scheduleGridlinePlaylist(
      frame: number,
      endFrame: number,
      itemIndex: number,
      sourceOffset: number,
      noteId: number,
    ): boolean {
      if (
        this.destroyed ||
        this.eventCount >= MAX_EVENTS ||
        itemIndex >= this.itemResourceIndices.length
      ) {
        return false;
      }
      return this.pushEvent(frame, endFrame, itemIndex, sourceOffset, noteId);
    }

    _scheduleGridlinePlaylistClear(frame: number): boolean {
      if (this.destroyed || this.eventCount >= MAX_EVENTS) return false;
      return this.pushEvent(frame, frame, CLEAR_ITEM, 0, 0);
    }

    _clearGridlinePlaylist(): void {
      this.eventHead = 0;
      this.eventCount = 0;
      this.scheduledClearFrame = Number.POSITIVE_INFINITY;
      this.voiceActive.fill(0);
    }

    private pushEvent(
      frame: number,
      endFrame: number,
      itemIndex: number,
      sourceOffset: number,
      noteId: number,
    ): boolean {
      const tail = (this.eventHead + this.eventCount) % MAX_EVENTS;
      this.eventFrames[tail] = frame;
      this.eventEndFrames[tail] = endFrame;
      this.eventItemIndices[tail] = itemIndex;
      this.eventSourceOffsets[tail] = sourceOffset;
      this.eventNoteIds[tail] = noteId;
      this.eventCount += 1;
      return true;
    }

    private activateEvents(blockEndFrame: number): void {
      while (this.eventCount > 0 && this.eventFrames[this.eventHead] < blockEndFrame) {
        const itemIndex = this.eventItemIndices[this.eventHead];
        if (itemIndex === CLEAR_ITEM) {
          this.scheduledClearFrame = Math.min(
            this.scheduledClearFrame,
            this.eventFrames[this.eventHead],
          );
          this.consumeEvent();
          continue;
        }
        let voice = -1;
        let oldestFrame = Number.POSITIVE_INFINITY;
        let oldestVoice = 0;
        for (let index = 0; index < MAX_VOICES; index += 1) {
          if (this.voiceActive[index] === 0) {
            voice = index;
            break;
          }
          if (this.voiceStartFrames[index] < oldestFrame) {
            oldestFrame = this.voiceStartFrames[index];
            oldestVoice = index;
          }
        }
        if (voice < 0) voice = oldestVoice;
        this.voiceActive[voice] = 1;
        this.voiceItemIndices[voice] = itemIndex;
        this.voiceStartFrames[voice] = this.eventFrames[this.eventHead];
        this.voiceEndFrames[voice] = this.eventEndFrames[this.eventHead];
        this.voiceSourceOffsets[voice] = this.eventSourceOffsets[this.eventHead];
        this.voiceNoteIds[voice] = this.eventNoteIds[this.eventHead];
        this.consumeEvent();
      }
    }

    private consumeEvent(): void {
      this.eventHead = (this.eventHead + 1) % MAX_EVENTS;
      this.eventCount -= 1;
    }

    private renderVoice(
      voice: number,
      left: Float32Array,
      right: Float32Array,
      blockStartFrame: number,
    ): void {
      const itemIndex = this.voiceItemIndices[voice];
      const resourceIndex = this.itemResourceIndices[itemIndex];
      const resource = this.resources[resourceIndex] ?? null;
      const sourceLeft = resource?.channels[0];
      if (!resource || !sourceLeft) {
        this.voiceActive[voice] = 0;
        return;
      }
      const sourceRight = resource.channels[1] ?? sourceLeft;
      const sourceLength = sourceLeft.length;
      const startFrame = this.voiceStartFrames[voice];
      const sourceStart = Math.max(0, this.voiceSourceOffsets[voice]) * sourceLength;
      const sourceStep =
        this.itemStretch[itemIndex] === 1
          ? sourceLength / Math.max(1, this.itemTimelineDurationFrames[itemIndex])
          : resource.sampleRate / scope.sampleRate;
      const naturalEndFrame = startFrame + (sourceLength - sourceStart) / sourceStep;
      let endFrame = Math.min(this.voiceEndFrames[voice], naturalEndFrame);
      if (startFrame < this.scheduledClearFrame) {
        endFrame = Math.min(endFrame, this.scheduledClearFrame);
      }
      const first = Math.max(0, Math.ceil(startFrame - blockStartFrame));
      const last = Math.min(left.length, Math.ceil(endFrame - blockStartFrame));
      const gain = Math.max(0.001, this.itemGains[itemIndex] ?? 1);
      let sourcePosition = sourceStart + (blockStartFrame + first - startFrame) * sourceStep;
      const monoSource = sourceRight === sourceLeft;
      for (let index = first; index < last; index += 1) {
        const sourceIndex = Math.floor(sourcePosition);
        const nextIndex = sourceIndex + 1 < sourceLength ? sourceIndex + 1 : sourceIndex;
        const fraction = sourcePosition - sourceIndex;
        const leftSource = sourceLeft[sourceIndex];
        const leftSample = (leftSource + (sourceLeft[nextIndex] - leftSource) * fraction) * gain;
        left[index] += leftSample;
        if (right !== left) {
          if (monoSource) {
            right[index] += leftSample;
          } else {
            const rightSource = sourceRight[sourceIndex];
            right[index] +=
              (rightSource + (sourceRight[nextIndex] - rightSource) * fraction) * gain;
          }
        }
        sourcePosition += sourceStep;
      }
      if (blockStartFrame + left.length >= endFrame) this.voiceActive[voice] = 0;
    }

    process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
      const output = outputs[0];
      const left = output?.[0];
      const right = output?.[1] ?? left;
      if (!left || !right) return !this.destroyed;
      left.fill(0);
      if (right !== left) right.fill(0);
      if (this.destroyed) return false;
      const blockStartFrame = scope.currentFrame;
      this.activateEvents(blockStartFrame + left.length);
      for (let voice = 0; voice < MAX_VOICES; voice += 1) {
        if (this.voiceActive[voice] === 0) continue;
        this.renderVoice(voice, left, right, blockStartFrame);
      }
      if (this.scheduledClearFrame < blockStartFrame + left.length) {
        for (let voice = 0; voice < MAX_VOICES; voice += 1) {
          if (
            this.voiceActive[voice] === 1 &&
            this.voiceStartFrames[voice] < this.scheduledClearFrame
          ) {
            this.voiceActive[voice] = 0;
          }
        }
        this.scheduledClearFrame = Number.POSITIVE_INFINITY;
      }
      return true;
    }
  }

  scope.registerProcessor(processorName, GridlineRenderPlaylistPlayer);
}
