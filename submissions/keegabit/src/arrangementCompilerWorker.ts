import {
  type CompiledArrangementEventData,
  createArrangementCompilationInput,
} from "./arrangementEvents";
import type {
  ArrangementCompileRequest,
  ArrangementCompileResponse,
} from "./arrangementCompilerWorkerProtocol";
import type { DawProject } from "./model";

interface WorkerPort {
  onerror: ((event: ErrorEvent) => void) | null;
  onmessage: ((event: MessageEvent<ArrangementCompileResponse>) => void) | null;
  postMessage(message: ArrangementCompileRequest, transfer: Transferable[]): void;
  terminate(): void;
}

interface PendingCompile {
  readonly id: number;
  readonly reject: (reason: Error) => void;
  readonly resolve: (events: CompiledArrangementEventData) => void;
}

export interface ArrangementCompilerWorkerOptions {
  readonly workerFactory?: () => WorkerPort;
}

export class ArrangementCompileCancelledError extends Error {
  constructor() {
    super("Arrangement compilation was cancelled");
    this.name = "ArrangementCompileCancelledError";
  }
}

function defaultWorkerFactory(): WorkerPort {
  return new Worker(new URL("./arrangementCompiler.worker.ts", import.meta.url), {
    name: "gridline-arrangement-compiler",
    type: "module",
  });
}

export class ArrangementCompilerWorker {
  private active: PendingCompile | null = null;
  private destroyed = false;
  private nextId = 1;
  private worker: WorkerPort | null = null;
  private readonly workerFactory: () => WorkerPort;

  constructor(options: ArrangementCompilerWorkerOptions = {}) {
    this.workerFactory = options.workerFactory ?? defaultWorkerFactory;
  }

  compile(project: DawProject): Promise<CompiledArrangementEventData> {
    if (this.destroyed) return Promise.reject(new Error("Arrangement compiler was destroyed"));
    if (this.active) return Promise.reject(new RangeError("Arrangement compile already active"));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.active = { id, reject, resolve };
      try {
        const encoded = new TextEncoder().encode(
          JSON.stringify(createArrangementCompilationInput(project)),
        );
        const input = encoded.buffer as ArrayBuffer;
        this.ensureWorker().postMessage(
          { id, input, type: "compile-arrangement" },
          [input],
        );
      } catch (error) {
        this.active = null;
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  cancel(): void {
    if (!this.active) return;
    this.worker?.terminate();
    this.worker = null;
    const active = this.active;
    this.active = null;
    active.reject(new ArrangementCompileCancelledError());
  }

  destroy(): void {
    if (this.destroyed) return;
    this.cancel();
    this.destroyed = true;
    this.worker?.terminate();
    this.worker = null;
  }

  private ensureWorker(): WorkerPort {
    if (this.worker) return this.worker;
    const worker = this.workerFactory();
    worker.onmessage = (event) => this.handleMessage(event.data);
    worker.onerror = (event) => {
      event.preventDefault?.();
      this.fail(new Error(event.message || "Arrangement compiler worker failed"));
    };
    this.worker = worker;
    return worker;
  }

  private handleMessage(message: ArrangementCompileResponse): void {
    const active = this.active;
    if (!active || active.id !== message.id) return;
    this.active = null;
    if (message.type === "arrangement-compiled") active.resolve(message.events);
    else active.reject(new Error(message.message));
  }

  private fail(error: Error): void {
    this.worker?.terminate();
    this.worker = null;
    const active = this.active;
    this.active = null;
    active?.reject(error);
  }
}
