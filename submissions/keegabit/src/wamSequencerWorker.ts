import type { WamSequencerCompilerInput, WamSequencerPlan } from "./wamSequencerCompiler";
import {
  type WamSequencerCompileRequest,
  type WamSequencerCompileResponse,
  wamSequencerInputTransferables,
} from "./wamSequencerWorkerProtocol";

interface WorkerPort {
  onerror: ((event: ErrorEvent) => void) | null;
  onmessage: ((event: MessageEvent<WamSequencerCompileResponse>) => void) | null;
  postMessage(message: WamSequencerCompileRequest, transfer: Transferable[]): void;
  terminate(): void;
}

interface PendingCompile {
  readonly id: number;
  readonly reject: (reason: Error) => void;
  readonly resolve: (plan: WamSequencerPlan | null) => void;
}

export interface WamSequencerCompilerWorkerOptions {
  readonly workerFactory?: () => WorkerPort;
}

export class WamSequencerCompileCancelledError extends Error {
  constructor() {
    super("WAM sequencer compilation was cancelled");
    this.name = "WamSequencerCompileCancelledError";
  }
}

function defaultWorkerFactory(): WorkerPort {
  return new Worker(new URL("./wamSequencer.worker.ts", import.meta.url), {
    name: "gridline-wam-sequencer-compiler",
    type: "module",
  });
}

/** Owns one bounded compile job. Cancellation terminates the worker so stale startup cannot win. */
export class WamSequencerCompilerWorker {
  private active: PendingCompile | null = null;
  private destroyed = false;
  private nextId = 1;
  private worker: WorkerPort | null = null;
  private readonly workerFactory: () => WorkerPort;

  constructor(options: WamSequencerCompilerWorkerOptions = {}) {
    this.workerFactory = options.workerFactory ?? defaultWorkerFactory;
  }

  compile(input: WamSequencerCompilerInput): Promise<WamSequencerPlan | null> {
    if (this.destroyed) {
      return Promise.reject(new Error("WAM sequencer compiler worker was destroyed"));
    }
    if (this.active) {
      return Promise.reject(new RangeError("WAM sequencer compiler already has an active request"));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.active = { id, reject, resolve };
      try {
        this.ensureWorker().postMessage(
          { id, input, type: "compile-wam-sequencer" },
          wamSequencerInputTransferables(input),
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
    active.reject(new WamSequencerCompileCancelledError());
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
      this.fail(new Error(event.message || "WAM sequencer compiler worker failed"));
    };
    this.worker = worker;
    return worker;
  }

  private handleMessage(message: WamSequencerCompileResponse): void {
    const active = this.active;
    if (!active || active.id !== message.id) return;
    this.active = null;
    if (message.type === "wam-sequencer-compiled") active.resolve(message.plan);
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
