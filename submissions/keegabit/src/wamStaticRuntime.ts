export const GRIDLINE_WAM_GROUP_ID = "gridline-static-wam-host";
export const GRIDLINE_WAM_GROUP_KEY = "gridline-static-wam-host-key";

interface GridlineWamRuntime {
  readonly groupId: string;
  readonly groupKey: string;
  readonly moduleLoads: WeakMap<AudioWorklet, Promise<void>>;
  readonly moduleUrl: string;
}

declare global {
  // The patched WAM SDK reads this registry instead of constructing blob URLs.
  // eslint-disable-next-line no-var
  var __gridlineWamRuntime: GridlineWamRuntime | undefined;
}

globalThis.__gridlineWamRuntime ??= Object.freeze({
  groupId: GRIDLINE_WAM_GROUP_ID,
  groupKey: GRIDLINE_WAM_GROUP_KEY,
  moduleLoads: new WeakMap<AudioWorklet, Promise<void>>(),
  moduleUrl: new URL("./assets/gridline-wam-runtime.js", import.meta.url).href,
});
