export interface AudioPreparationStatus {
  active: number;
  queued: number;
  ready: boolean;
}

export interface AudioPreparationTask {
  key: string;
  priority: number;
  cancel?(): void;
  run(): Promise<void>;
}

interface PreparationGroup {
  cancelled: boolean;
  error: unknown;
  remaining: number;
  resolve(value: boolean): void;
  reject(reason: unknown): void;
}

interface QueuedPreparationTask extends AudioPreparationTask {
  group: PreparationGroup;
  sequence: number;
}

export class AudioPreparationQueue {
  private active = 0;
  private readonly concurrency: number;
  private pending: QueuedPreparationTask[] = [];
  private sequence = 0;

  constructor(concurrency = 4) {
    if (!Number.isSafeInteger(concurrency) || concurrency <= 0) {
      throw new RangeError("Audio preparation concurrency must be a positive integer");
    }
    this.concurrency = concurrency;
  }

  get status(): AudioPreparationStatus {
    return {
      active: this.active,
      queued: this.pending.length,
      ready: this.active === 0 && this.pending.length === 0,
    };
  }

  run(tasks: readonly AudioPreparationTask[]): Promise<boolean> {
    if (tasks.length === 0) return Promise.resolve(true);
    return new Promise<boolean>((resolve, reject) => {
      const group: PreparationGroup = {
        cancelled: false,
        error: undefined,
        remaining: tasks.length,
        resolve,
        reject,
      };
      for (const task of tasks) {
        this.pending.push({ ...task, group, sequence: this.sequence });
        this.sequence += 1;
      }
      this.pending.sort(
        (left, right) => left.priority - right.priority || left.sequence - right.sequence,
      );
      this.pump();
    });
  }

  cancelPending(): void {
    if (this.pending.length === 0) return;
    const cancelled = this.pending;
    this.pending = [];
    for (const task of cancelled) {
      task.cancel?.();
      task.group.cancelled = true;
      this.finishGroupTask(task.group);
    }
  }

  private pump(): void {
    while (this.active < this.concurrency && this.pending.length > 0) {
      const task = this.pending.shift();
      if (!task) return;
      this.active += 1;
      void task
        .run()
        .catch((error: unknown) => {
          task.group.error ??= error;
        })
        .finally(() => {
          this.active -= 1;
          this.finishGroupTask(task.group);
          this.pump();
        });
    }
  }

  private finishGroupTask(group: PreparationGroup): void {
    group.remaining -= 1;
    if (group.remaining > 0) return;
    if (group.error !== undefined) group.reject(group.error);
    else group.resolve(!group.cancelled);
  }
}
