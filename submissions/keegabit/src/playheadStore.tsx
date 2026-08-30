import { createContext, type ReactNode, useContext, useSyncExternalStore } from "react";

type PlayheadListener = () => void;

/**
 * A tiny external clock store. Audio scheduling can publish playhead movement
 * without forcing the application controller and every open window to rerender.
 */
export class PlayheadStore {
  private step = 0;
  private readonly listeners = new Set<PlayheadListener>();

  readonly getSnapshot = (): number => this.step;

  readonly subscribe = (listener: PlayheadListener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly set = (step: number): void => {
    if (Object.is(step, this.step)) return;
    this.step = step;
    for (const listener of this.listeners) listener();
  };
}

const PlayheadContext = createContext<PlayheadStore | null>(null);

export function PlayheadProvider({
  store,
  children,
}: {
  store: PlayheadStore;
  children: ReactNode;
}): React.JSX.Element {
  return <PlayheadContext.Provider value={store}>{children}</PlayheadContext.Provider>;
}

export function usePlayheadStep(): number {
  const store = useContext(PlayheadContext);
  if (!store) throw new Error("usePlayheadStep must be used inside PlayheadProvider");
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

export function formatPlayheadPosition(step: number): string {
  const stepsPerBar = 16;
  const ticksPerStep = 96;
  const safeStep = Math.max(0, Number.isFinite(step) ? step : 0);
  const wholeStep = Math.floor(safeStep);
  const bar = Math.floor(wholeStep / stepsPerBar) + 1;
  const stepInBar = (wholeStep % stepsPerBar) + 1;
  const tick = Math.min(
    ticksPerStep,
    Math.floor((safeStep - wholeStep) * ticksPerStep) + 1,
  );
  return `${bar}:${String(stepInBar).padStart(2, "0")}:${String(tick).padStart(2, "0")}`;
}
