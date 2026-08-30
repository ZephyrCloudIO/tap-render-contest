import {
  type ConfigureDrumsMessage,
  type ConfigureSamplerMessage,
  getRenderSamplePlayerProcessor,
  RENDER_SAMPLE_KIND,
  RENDER_SAMPLE_PROCESSOR_NAME,
  type RenderSampleControlMessage,
  type SampleResourceMessage,
} from "@tap-daw/sampler/render-thread";
import type { SamplerSettings } from "@tap-daw/sampler/settings";

const moduleLoads = new WeakMap<BaseAudioContext, Promise<void>>();
let nextInstanceId = 1;

export interface RenderDrumPadResource {
  readonly buffer: AudioBuffer | null;
  readonly volume: number;
}

function stretchModeNumber(mode: SamplerSettings["stretchMode"]): number {
  switch (mode) {
    case "resample":
      return 0;
    case "stretch":
      return 1;
    case "stretch-pro":
      return 2;
    case "slice-stretch":
      return 3;
    case "slice-map":
      return 4;
  }
}

function copyAudioBuffer(buffer: AudioBuffer): SampleResourceMessage {
  const channels: Float32Array<ArrayBuffer>[] = [];
  for (let channel = 0; channel < Math.min(2, buffer.numberOfChannels); channel += 1) {
    const samples = new Float32Array(buffer.length);
    buffer.copyFromChannel(samples, channel);
    channels.push(samples);
  }
  return { channels, sampleRate: buffer.sampleRate };
}

function transferResourceChannels(
  resources: readonly (SampleResourceMessage | null)[],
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
        getRenderSamplePlayerProcessor,
        RENDER_SAMPLE_PROCESSOR_NAME,
      ),
    );
    moduleLoads.set(context, loading);
  }
  await loading;
}

export class RenderSamplePlayer {
  readonly instanceId: string;
  readonly output: AudioWorkletNode;
  private destroyed = false;
  private nextRequestId = 1;
  private readonly pending = new Map<number, () => void>();

  private constructor(
    node: AudioWorkletNode,
    readonly kind: "sampler" | "drum",
    instanceId: string,
  ) {
    this.output = node;
    this.instanceId = instanceId;
    node.port.onmessage = (event: MessageEvent) => {
      const message = event.data as { configId?: number; requestId?: number; type?: string };
      if (message.type === "cleared") {
        const metrics = (
          window as typeof window & {
            __gridlinePerformanceMetrics?: { renderSampleClears?: number };
          }
        ).__gridlinePerformanceMetrics;
        if (metrics) metrics.renderSampleClears = (metrics.renderSampleClears ?? 0) + 1;
      }
      const id = message.configId ?? message.requestId;
      if (id === undefined) return;
      const resolve = this.pending.get(id);
      if (!resolve) return;
      this.pending.delete(id);
      resolve();
    };
  }

  static async create(
    context: AudioContext,
    kind: "sampler" | "drum",
  ): Promise<RenderSamplePlayer> {
    await loadModule(context);
    const instanceId = `gridline-sample-${nextInstanceId++}`;
    const node = new AudioWorkletNode(context, RENDER_SAMPLE_PROCESSOR_NAME, {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      processorOptions: { instanceId, kind: RENDER_SAMPLE_KIND[kind] },
    });
    return new RenderSamplePlayer(node, kind, instanceId);
  }

  configureSampler(buffer: AudioBuffer, settings: SamplerSettings): Promise<void> {
    const resource = copyAudioBuffer(buffer);
    const configId = this.nextRequestId++;
    const message: ConfigureSamplerMessage = {
      configId,
      mode: stretchModeNumber(settings.stretchMode),
      multiplier: settings.multiplier,
      pitch: settings.pitch,
      resource,
      time: settings.time,
      type: "configure-sampler",
    };
    return this.sendAndWait(configId, message, transferResourceChannels([resource]));
  }

  configureDrums(pads: readonly RenderDrumPadResource[]): Promise<void> {
    const resources = pads.map((pad) =>
      pad.buffer ? { ...copyAudioBuffer(pad.buffer), volume: pad.volume } : null,
    );
    const volumes = new Float32Array(pads.map((pad) => pad.volume));
    const configId = this.nextRequestId++;
    const message: ConfigureDrumsMessage = {
      configId,
      resources,
      type: "configure-drums",
      volumes,
    };
    return this.sendAndWait(configId, message, [
      volumes.buffer,
      ...transferResourceChannels(resources),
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
      { requestId, type: "clear" } satisfies RenderSampleControlMessage,
      [],
      500,
    );
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.output.port.postMessage({ type: "destroy" } satisfies RenderSampleControlMessage);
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
