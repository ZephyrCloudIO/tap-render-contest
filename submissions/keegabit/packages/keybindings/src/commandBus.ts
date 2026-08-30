import type { CommandIntent, IntentListener } from "./types";

/**
 * A tiny synchronous command bus shared by every input adapter. It intentionally
 * has no knowledge of React, audio, persistence, or command implementation.
 */
export class CommandBus {
  private readonly listeners = new Set<IntentListener>();

  subscribe(listener: IntentListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispatch(intent: CommandIntent): void {
    for (const listener of this.listeners) listener(intent);
  }
}
