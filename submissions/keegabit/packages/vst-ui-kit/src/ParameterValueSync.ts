export const PARAMETER_VALUE_SYNC_EVENT = "gridline-parameter-value-sync";

export interface ParameterValueSyncDetail<ParameterId extends string = string> {
  values: Partial<Record<ParameterId, number>>;
}

/** Push host-originated parameter changes into an already-mounted plugin GUI. */
export function notifyParameterValueSync<ParameterId extends string>(
  target: EventTarget | null,
  values: Partial<Record<ParameterId, number>>,
): void {
  if (!target) return;
  target.dispatchEvent(
    new CustomEvent<ParameterValueSyncDetail<ParameterId>>(PARAMETER_VALUE_SYNC_EVENT, {
      detail: { values: { ...values } },
    }),
  );
}

/** Subscribe a plugin-owned GUI to host state, preset, reset, and automation changes. */
export function subscribeParameterValueSync<ParameterId extends string>(
  target: EventTarget,
  listener: (values: Partial<Record<ParameterId, number>>) => void,
): () => void {
  const handler = (event: Event) => {
    listener((event as CustomEvent<ParameterValueSyncDetail<ParameterId>>).detail?.values ?? {});
  };
  target.addEventListener(PARAMETER_VALUE_SYNC_EVENT, handler);
  return () => target.removeEventListener(PARAMETER_VALUE_SYNC_EVENT, handler);
}
