interface IdleDeadlineLike {
  didTimeout: boolean;
  timeRemaining: () => number;
}

interface IdleWorkHost {
  setTimeout: (callback: () => void, delay?: number) => number;
  clearTimeout: (id: number) => void;
  requestIdleCallback?: (
    callback: (deadline: IdleDeadlineLike) => void,
    options?: { timeout: number },
  ) => number;
  cancelIdleCallback?: (id: number) => void;
}

export interface IdleWorkOptions {
  delayMs?: number;
  timeoutMs?: number;
}

/** Defers non-visual work until after the current interaction and paint have settled. */
export function scheduleIdleWork(
  host: IdleWorkHost,
  work: () => void,
  { delayMs = 180, timeoutMs = 1_500 }: IdleWorkOptions = {},
): () => void {
  let idleId: number | undefined;
  let fallbackId: number | undefined;
  const delayId = host.setTimeout(() => {
    if (host.requestIdleCallback) {
      idleId = host.requestIdleCallback(work, { timeout: timeoutMs });
      return;
    }
    fallbackId = host.setTimeout(work, 0);
  }, delayMs);

  return () => {
    host.clearTimeout(delayId);
    if (idleId !== undefined) host.cancelIdleCallback?.(idleId);
    if (fallbackId !== undefined) host.clearTimeout(fallbackId);
  };
}
