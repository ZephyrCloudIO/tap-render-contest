import {
  type ConfigurePlaylistItemsMessage,
  type ConfigurePlaylistResourcesMessage,
  getRenderPlaylistPlayerProcessor,
  MAX_RENDER_PLAYLIST_ITEMS,
  MAX_RENDER_PLAYLIST_RESOURCES,
  type PlaylistResourceMessage,
  RENDER_PLAYLIST_PROCESSOR_NAME,
  type RenderPlaylistControlMessage,
} from "@tap-daw/sampler/render-playlist";

const moduleLoads = new WeakMap<BaseAudioContext, Promise<void>>();
let nextInstanceId = 1;

export interface RenderPlaylistItem {
  readonly gain: number;
  readonly resourceIndex: number;
  readonly stretch: boolean;
  readonly timelineDurationFrames: number;
}

function copyAudioBuffer(buffer: AudioBuffer): PlaylistResourceMessage {
  const channels: Float32Array<ArrayBuffer>[] = [];
  for (let channel = 0; channel < Math.min(2, buffer.numberOfChannels); channel += 1) {
    const samples = new Float32Array(buffer.length);
    buffer.copyFromChannel(samples, channel);
    channels.push(samples);
  }
  return { channels, sampleRate: buffer.sampleRate };
}

function transferResourceChannels(
  resources: readonly (PlaylistResourceMessage | null)[],
): ArrayBuffer[] {
  const transfer: ArrayBuffer[] = [];
  for (const resource of resources) {
    if (!resource) continue;
    for (const channel of resource.channels) transfer.push(channel.buffer);
  }
  return transfer;
}

async function loadModule(context: AudioContext): Promise<void> {
  let loading = moduleLoads.get(context);
  if (!loading) {
    loading = import("@webaudiomodules/sdk").then(({ addFunctionModule }) =>
      addFunctionModule(
        context.audioWorklet,
        getRenderPlaylistPlayerProcessor,
        RENDER_PLAYLIST_PROCESSOR_NAME,
      ),
    );
    moduleLoads.set(context, loading);
  }
  await loading;
}

export class RenderPlaylistPlayer {
  readonly instanceId: string;
  readonly output: AudioWorkletNode;
  private destroyed = false;
  private nextRequestId = 1;
  private readonly pending = new Map<number, () => void>();

  private constructor(node: AudioWorkletNode, instanceId: string) {
    this.output = node;
    this.instanceId = instanceId;
    node.port.onmessage = (event: MessageEvent) => {
      const message = event.data as { configId?: number; requestId?: number; type?: string };
      if (message.type === "cleared") {
        const metrics = (
          window as typeof window & {
            __gridlinePerformanceMetrics?: { renderPlaylistClears?: number };
          }
        ).__gridlinePerformanceMetrics;
        if (metrics) {
          metrics.renderPlaylistClears = (metrics.renderPlaylistClears ?? 0) + 1;
        }
      }
      const id = message.configId ?? message.requestId;
      if (id === undefined) return;
      const resolve = this.pending.get(id);
      if (!resolve) return;
      this.pending.delete(id);
      resolve();
    };
  }

  static async create(context: AudioContext): Promise<RenderPlaylistPlayer> {
    await loadModule(context);
    const instanceId = `gridline-playlist-${nextInstanceId++}`;
    const node = new AudioWorkletNode(context, RENDER_PLAYLIST_PROCESSOR_NAME, {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      processorOptions: { instanceId },
    });
    return new RenderPlaylistPlayer(node, instanceId);
  }

  configureResources(buffers: readonly (AudioBuffer | null)[]): Promise<void> {
    if (buffers.length > MAX_RENDER_PLAYLIST_RESOURCES) {
      return Promise.reject(new RangeError("Playlist resource capacity exceeded"));
    }
    const resources = buffers.map((buffer) => (buffer ? copyAudioBuffer(buffer) : null));
    const configId = this.nextRequestId++;
    const message: ConfigurePlaylistResourcesMessage = {
      configId,
      resources,
      type: "configure-playlist-resources",
    };
    return this.sendAndWait(configId, message, transferResourceChannels(resources));
  }

  configureItems(items: readonly RenderPlaylistItem[]): Promise<void> {
    if (items.length > MAX_RENDER_PLAYLIST_ITEMS) {
      return Promise.reject(new RangeError("Playlist item capacity exceeded"));
    }
    const gains = new Float32Array(items.length);
    const resourceIndices = new Uint32Array(items.length);
    const stretch = new Uint8Array(items.length);
    const timelineDurationFrames = new Float64Array(items.length);
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      gains[index] = item.gain;
      resourceIndices[index] = item.resourceIndex;
      stretch[index] = item.stretch ? 1 : 0;
      timelineDurationFrames[index] = item.timelineDurationFrames;
    }
    const configId = this.nextRequestId++;
    const message: ConfigurePlaylistItemsMessage = {
      configId,
      gains,
      resourceIndices,
      stretch,
      timelineDurationFrames,
      type: "configure-playlist-items",
    };
    return this.sendAndWait(configId, message, [
      gains.buffer,
      resourceIndices.buffer,
      stretch.buffer,
      timelineDurationFrames.buffer,
    ]);
  }

  connect(destination: AudioNode): void {
    this.output.connect(destination);
  }

  disconnect(): void {
    this.output.disconnect();
  }

  clear(): Promise<void> {
    const requestId = this.nextRequestId++;
    return this.sendAndWait(
      requestId,
      { requestId, type: "clear" } satisfies RenderPlaylistControlMessage,
      [],
      500,
    );
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.output.port.postMessage({ type: "destroy" } satisfies RenderPlaylistControlMessage);
    this.output.port.close();
    this.output.disconnect();
    for (const resolve of this.pending.values()) resolve();
    this.pending.clear();
  }

  private sendAndWait(
    id: number,
    message: object,
    transfer: ArrayBuffer[],
    timeoutMs?: number,
  ): Promise<void> {
    if (this.destroyed) return Promise.resolve();
    return new Promise((resolve) => {
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const finish = () => {
        if (timeout !== undefined) clearTimeout(timeout);
        resolve();
      };
      this.pending.set(id, finish);
      if (timeoutMs !== undefined) {
        timeout = setTimeout(() => {
          if (!this.pending.delete(id)) return;
          resolve();
        }, timeoutMs);
      }
      this.output.port.postMessage(message, transfer);
    });
  }
}
