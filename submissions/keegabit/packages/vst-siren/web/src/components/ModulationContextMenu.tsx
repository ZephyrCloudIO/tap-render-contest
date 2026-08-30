import { Classes, ContextMenuPopover, Menu, MenuDivider, MenuItem } from "@tap-daw/ui";
import {
  PARAMETER_CONTEXT_REQUEST_EVENT,
  type ParameterContextAction,
  type ParameterContextTarget,
} from "@tap-daw/vst-ui-kit";
import { type PropsWithChildren, useState } from "react";
import {
  MODULATION_SOURCES,
  modulationDestinationLabel,
  modulationSourceLabel,
} from "../modulation/modulationCatalog";
import { useSirenControls } from "../state/SirenControls";

export function ModulationContextMenu({ children }: PropsWithChildren): React.JSX.Element {
  const [localMenu, setLocalMenu] = useState<{
    label: string;
    destinationId: string;
    actions: readonly ParameterContextAction[];
    left: number;
    top: number;
  } | null>(null);
  const { routes, assignModulation, removeModulation, removeModulationsFor, resetValue } =
    useSirenControls();

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Delegation preserves the native semantics of each wrapped parameter control.
    <div
      className={`${Classes.DARK} siren-modulation-menu-host`}
      onContextMenu={(event) => {
        const element = (event.target as HTMLElement).closest<HTMLElement>("[data-parameter-id]");
        const destinationId = element?.dataset.parameterId;
        if (!destinationId) return;
        event.preventDefault();
        const assignedRoutes = routes.filter((route) => route.destinationId === destinationId);
        const pluginActions: ParameterContextAction[] = [
          ...assignedRoutes.map((route) => ({
            id: `siren.remove-modulation.${route.id}`,
            label: `Remove ${modulationSourceLabel(route.sourceId)}`,
            action: () => removeModulation(route.id),
          })),
          {
            id: "siren.remove-all-modulators",
            label: "Remove all modulators",
            disabled: assignedRoutes.length === 0,
            action: () => removeModulationsFor(destinationId),
          },
          {
            id: "siren.mod-source",
            label: "Mod source",
            children: MODULATION_SOURCES.filter((source) => source.id !== "none").map((source) => ({
              id: `siren.mod-source.${source.id}`,
              label: source.label,
              disabled: assignedRoutes.some((route) => route.sourceId === source.id),
              action: () => assignModulation(source.id, destinationId),
            })),
          },
        ];
        const handledByHost = !event.currentTarget.dispatchEvent(
          new CustomEvent<ParameterContextTarget>(PARAMETER_CONTEXT_REQUEST_EVENT, {
            bubbles: true,
            composed: true,
            cancelable: true,
            detail: {
              pluginId: "audio.gridline.siren",
              parameterId: destinationId,
              label: element.dataset.parameterLabel ?? modulationDestinationLabel(destinationId),
              clientX: event.clientX,
              clientY: event.clientY,
              pluginActions,
            },
          }),
        );
        if (!handledByHost) {
          setLocalMenu({
            label: element.dataset.parameterLabel ?? modulationDestinationLabel(destinationId),
            destinationId,
            actions: pluginActions,
            left: event.clientX,
            top: event.clientY,
          });
        }
      }}
    >
      {children}
      <ContextMenuPopover
        isOpen={localMenu !== null}
        isDarkTheme
        targetOffset={localMenu ? { left: localMenu.left, top: localMenu.top } : undefined}
        onClose={() => setLocalMenu(null)}
        popoverClassName="siren-blueprint-context-menu"
        content={
          localMenu ? (
            <Menu
              className="siren-modulation-menu"
              aria-label={`${localMenu.label} modulation menu`}
            >
              <MenuItem text={localMenu.label} disabled />
              <MenuDivider />
              <MenuItem
                text="Reset control"
                onClick={() => {
                  resetValue(localMenu.destinationId);
                  setLocalMenu(null);
                }}
              />
              {localMenu.actions.map((action) => (
                <MenuItem
                  key={action.id}
                  text={action.label}
                  disabled={action.disabled}
                  onClick={() => {
                    action.action?.();
                    if (!action.children) setLocalMenu(null);
                  }}
                >
                  {action.children?.map((child) => (
                    <MenuItem
                      key={child.id}
                      text={child.label}
                      disabled={child.disabled}
                      onClick={() => {
                        child.action?.();
                        setLocalMenu(null);
                      }}
                    />
                  ))}
                </MenuItem>
              ))}
            </Menu>
          ) : (
            <Menu />
          )
        }
      />
    </div>
  );
}
