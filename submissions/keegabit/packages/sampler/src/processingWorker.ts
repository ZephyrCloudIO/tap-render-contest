import type { ProcessedSamplerChannelData, SamplerChannelData } from "./processing";
import type {
  SamplerProcessingRequest,
  SamplerProcessingResponse,
} from "./processingWorkerProtocol";
import type { SamplerSettings } from "./types";

interface WorkerPort {
  onerror: ((event: ErrorEvent) => void) | null;
  onmessage: ((event: MessageEvent<SamplerProcessingResponse>) => void) | null;
  postMessage(message: SamplerProcessingRequest, transfer: Transferable[]): void;
  terminate(): void;
}

interface PendingSamplerProcessing {
  readonly id: number;
  readonly source: SamplerChannelData;
  readonly settings: SamplerSettings;
  readonly resolve: (value: ProcessedSamplerChannelData) => void;
  readonly reject: (reason: Error) => void;
}

export interface SamplerProcessingWorkerOptions {
  readonly maximumPendingRequests?: number;
  readonly workerFactory?: () => WorkerPort;
}

const DEFAULT_MAXIMUM_PENDING_REQUESTS = 256;

function defaultWorkerFactory(): WorkerPort {
  return new Worker(new URL("./processing.worker.ts", import.meta.url), {
    name: "gridline-sampler-processing",
    type: "module",
  });
}

/**
 * Serializes full-buffer sampler transforms through one worker. Source channels are copied and
 * transferred only when a request reaches the head of the queue, which bounds detached-buffer
 * memory to one input and one output job rather than every pending sample.
 */
export class SamplerProcessingWorker {
  private readonly maximumPendingRequests: number;
  private readonly workerFactory: () => WorkerPort;
  private worker: WorkerPort | null = null;
  private active: PendingSamplerProcessing | null = null;
  private readonly queue: PendingSamplerProcessing[] = [];
  private nextId = 1;
  private destroyed = false;

  constructor(options: SamplerProcessingWorkerOptions = {}) {
    this.maximumPendingRequests = Math.max(
      1,
      Math.floor(options.maximumPendingRequests ?? DEFAULT_MAXIMUM_PENDING_REQUESTS),
    );
    this.workerFactory = options.workerFactory ?? defaultWorkerFactory;
  }

  get pendingRequestCount(): number {
    return this.queue.length + (this.active ? 1 : 0);
  }

  process(
    source: SamplerChannelData,
    settings: SamplerSettings,
  ): Promise<ProcessedSamplerChannelData> {
    if (this.destroyed) return Promise.reject(new Error("Sampler processing worker was destroyed"));
    if (this.pendingRequestCount >= this.maximumPendingRequests) {
      return Promise.reject(
        new RangeError(
          `Sampler processing queue exceeded ${this.maximumPendingRequests} pending requests`,
        ),
      );
    }
    return new Promise((resolve, reject) => {
      this.queue.push({
        id: this.nextId++,
        source,
        settings: { ...settings },
        resolve,
        reject,
      });
      this.pump();
    });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.worker?.terminate();
    this.worker = null;
    const error = new Error("Sampler processing worker was destroyed");
    this.active?.reject(error);
    this.active = null;
    for (const request of this.queue.splice(0)) request.reject(error);
  }

  private ensureWorker(): WorkerPort {
    if (this.worker) return this.worker;
    const worker = this.workerFactory();
    worker.onmessage = (event) => this.handleMessage(event.data);
    worker.onerror = (event) => {
      event.preventDefault?.();
      this.fail(new Error(event.message || "Sampler processing worker failed"));
    };
    this.worker = worker;
    return worker;
  }

  private pump(): void {
    if (this.destroyed || this.active || this.queue.length === 0) return;
    const request = this.queue.shift();
    if (!request) return;
    this.active = request;
    try {
      const channels = request.source.channels.map((channel) => new Float32Array(channel).buffer);
      this.ensureWorker().postMessage(
        {
          type: "process-sampler",
          id: request.id,
          channels,
          sampleRate: request.source.sampleRate,
          settings: request.settings,
        },
        channels,
      );
    } catch (error) {
      this.active = null;
      request.reject(error instanceof Error ? error : new Error(String(error)));
      this.pump();
    }
  }

  private handleMessage(message: SamplerProcessingResponse): void {
    const request = this.active;
    if (!request || message.id !== request.id) return;
    this.active = null;
    if (message.type === "sampler-processed") {
      request.resolve({
        channels: message.channels.map((channel) => new Float32Array(channel)),
        sampleRate: message.sampleRate,
      });
    } else {
      request.reject(new Error(message.message));
    }
    this.pump();
  }

  private fail(error: Error): void {
    this.worker?.terminate();
    this.worker = null;
    this.active?.reject(error);
    this.active = null;
    for (const request of this.queue.splice(0)) request.reject(error);
  }
}
