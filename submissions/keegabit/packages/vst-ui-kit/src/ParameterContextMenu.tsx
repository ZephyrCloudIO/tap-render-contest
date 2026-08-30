import { type PropsWithChildren, useRef } from "react";
import type { ParameterContextAction } from "./ParameterActions";

export const PARAMETER_CONTEXT_REQUEST_EVENT = "gridline-parameter-context-request";

export interface ParameterContextTarget {
  pluginId?: string;
  parameterId: string;
  label: string;
  clientX: number;
  clientY: number;
  /** Plugin-domain actions (for example modulation routing) merged after host-owned commands. */
  pluginActions?: readonly ParameterContextAction[];
}

export interface ParameterContextMenuProps extends PropsWithChildren {
  pluginId?: string;
  onRequest?: (target: ParameterContextTarget) => void;
}

/** Stable right-click boundary. The host owns menu actions; plugins expose target data. */
export function ParameterContextMenu({
  pluginId,
  onRequest,
  children,
}: ParameterContextMenuProps): React.JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: This wrapper delegates right-clicks from its interactive parameter controls.
    <div
      ref={rootRef}
      onContextMenu={(event) => {
        const element = (event.target as HTMLElement).closest<HTMLElement>("[data-parameter-id]");
        const parameterId = element?.dataset.parameterId;
        if (!parameterId) return;
        event.preventDefault();
        const nextTarget = {
          pluginId,
          parameterId,
          label: element.dataset.parameterLabel ?? parameterId,
          clientX: event.clientX,
          clientY: event.clientY,
        };
        onRequest?.(nextTarget);
        rootRef.current?.dispatchEvent(
          new CustomEvent<ParameterContextTarget>(PARAMETER_CONTEXT_REQUEST_EVENT, {
            bubbles: true,
            composed: true,
            cancelable: true,
            detail: nextTarget,
          }),
        );
      }}
      data-parameter-context-root="true"
    >
      {children}
    </div>
  );
}
