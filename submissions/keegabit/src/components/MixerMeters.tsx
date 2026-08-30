import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import type { AudioEngine } from "../audioEngine";
import { recordComponentRender } from "../performanceInstrumentation";
import { MasterMeter } from "./MasterMeter";

interface StereoLevel {
  left: number;
  right: number;
}

interface MixerMeterSource {
  getMixerLevels: () => Record<string, number>;
  getMixerStereoLevels: () => Record<string, StereoLevel>;
}

type Listener = () => void;

export class MixerMeterStore {
  private readonly channelListeners = new Map<string, Set<Listener>>();
  private readonly channelLevels = new Map<string, number>();
  private readonly masterListeners = new Set<Listener>();
  private masterLevel: StereoLevel = { left: 0, right: 0 };

  constructor(private readonly source: MixerMeterSource) {}

  getChannelLevel = (channelId: string): number => this.channelLevels.get(channelId) ?? 0;

  getMasterLevel = (): StereoLevel => this.masterLevel;

  subscribeChannel = (channelId: string, listener: Listener): (() => void) => {
    const listeners = this.channelListeners.get(channelId) ?? new Set<Listener>();
    listeners.add(listener);
    this.channelListeners.set(channelId, listeners);
    return () => {
      listeners.delete(listener);
      if (!listeners.size) this.channelListeners.delete(channelId);
    };
  };

  subscribeMaster = (listener: Listener): (() => void) => {
    this.masterListeners.add(listener);
    return () => this.masterListeners.delete(listener);
  };

  sample(): void {
    const nextLevels = this.source.getMixerLevels();
    const channelIds = new Set([...this.channelLevels.keys(), ...Object.keys(nextLevels)]);
    for (const channelId of channelIds) {
      const nextLevel = nextLevels[channelId] ?? 0;
      if (Object.is(this.getChannelLevel(channelId), nextLevel)) continue;
      this.channelLevels.set(channelId, nextLevel);
      for (const listener of this.channelListeners.get(channelId) ?? []) listener();
    }

    const nextMaster = this.source.getMixerStereoLevels().master ?? { left: 0, right: 0 };
    if (
      Object.is(this.masterLevel.left, nextMaster.left) &&
      Object.is(this.masterLevel.right, nextMaster.right)
    ) {
      return;
    }
    this.masterLevel = nextMaster;
    for (const listener of this.masterListeners) listener();
  }

  start(): () => void {
    let frameId = 0;
    let lastUpdate = 0;
    const update = (timestamp: number) => {
      if (timestamp - lastUpdate >= 33) {
        this.sample();
        lastUpdate = timestamp;
      }
      frameId = window.requestAnimationFrame(update);
    };
    frameId = window.requestAnimationFrame(update);
    return () => window.cancelAnimationFrame(frameId);
  }
}

const MixerMeterContext = createContext<MixerMeterStore | null>(null);

export function MixerMeterProvider({
  audioEngine,
  children,
}: {
  audioEngine: AudioEngine;
  children: ReactNode;
}): React.JSX.Element {
  const store = useMemo(() => new MixerMeterStore(audioEngine), [audioEngine]);
  useEffect(() => store.start(), [store]);
  return <MixerMeterContext.Provider value={store}>{children}</MixerMeterContext.Provider>;
}

function useMixerMeterStore(): MixerMeterStore {
  const store = useContext(MixerMeterContext);
  if (!store) throw new Error("Mixer meters must be rendered inside MixerMeterProvider");
  return store;
}

function useChannelLevel(channelId: string): number {
  const store = useMixerMeterStore();
  const subscribe = useCallback(
    (listener: Listener) => store.subscribeChannel(channelId, listener),
    [channelId, store],
  );
  const getSnapshot = useCallback(() => store.getChannelLevel(channelId), [channelId, store]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function MixerLevelMeter({
  channelId,
  channelName,
}: {
  channelId: string;
  channelName: string;
}): React.JSX.Element {
  recordComponentRender("MixerLevelMeter");
  const level = useChannelLevel(channelId);
  return (
    // biome-ignore lint/a11y/useSemanticElements: A native meter cannot render the custom vertical fill used by the mixer.
    <div
      className="mixer-level-meter"
      role="meter"
      aria-label={`${channelName} audio level`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(level * 100)}
    >
      <span className="mixer-level-meter-fill" style={{ height: `${level * 100}%` }} />
    </div>
  );
}

export function ConnectedMasterMeter(): React.JSX.Element {
  const store = useMixerMeterStore();
  const level = useSyncExternalStore(
    store.subscribeMaster,
    store.getMasterLevel,
    store.getMasterLevel,
  );
  return <MasterMeter leftLevel={level.left} rightLevel={level.right} />;
}
