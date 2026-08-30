import { useRef } from "react";

type HandlerShape<T> = {
  [Key in keyof T]: (...args: never[]) => unknown;
};

/**
 * Keeps a group of event callbacks referentially stable while always dispatching
 * to the handlers from the latest render. This lets memoized views skip unrelated
 * controller renders without retaining stale project state.
 */
export function useStableEventHandlers<T extends HandlerShape<T>>(handlers: T): T {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const stableHandlersRef = useRef<T | null>(null);
  if (!stableHandlersRef.current) {
    stableHandlersRef.current = Object.fromEntries(
      (Object.keys(handlers) as Array<keyof T>).map((key) => [
        key,
        (...args: unknown[]) => {
          const handler = handlersRef.current[key] as unknown as (
            ...currentArgs: unknown[]
          ) => unknown;
          return handler(...args);
        },
      ]),
    ) as unknown as T;
  }
  return stableHandlersRef.current;
}
