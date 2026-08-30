import { Classes, ContextMenuPopover, Menu, MenuDivider, MenuItem } from "@tap-daw/ui";
import { type PropsWithChildren, useEffect, useRef, useState } from "react";
import { modulationDestinationLabel, modulationSourceLabel } from "../modulation/modulationCatalog";
import { useSirenControls } from "../state/SirenControls";

interface MenuState {
  sourceId: string;
  left: number;
  top: number;
}

export function LfoSourceContextMenu({ children }: PropsWithChildren): React.JSX.Element {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const { routes, updateModulation, removeModulationsFrom, setModulationsBypassedFrom } =
    useSirenControls();
  const sourceRoutes = menu ? routes.filter((route) => route.sourceId === menu.sourceId) : [];
  const allBypassed = sourceRoutes.length > 0 && sourceRoutes.every((route) => route.bypassed);

  useEffect(() => {
    if (!menu) return;
    const frame = requestAnimationFrame(() =>
      previousFocus.current?.focus({ preventScroll: true }),
    );
    return () => cancelAnimationFrame(frame);
  }, [menu]);

  const close = () => {
    setMenu(null);
    queueMicrotask(() => previousFocus.current?.focus({ preventScroll: true }));
  };

  const content = menu ? (
    <Menu
      className="siren-modulation-menu siren-lfo-source-menu"
      aria-label={`${modulationSourceLabel(menu.sourceId)} destination menu`}
    >
      {sourceRoutes.length === 0 && <MenuItem text="No destinations assigned" disabled />}
      {sourceRoutes.map((route) => (
        <MenuItem
          key={route.id}
          text={`${route.bypassed ? "Enable" : "Bypass"}: ${modulationDestinationLabel(route.destinationId)}`}
          onClick={() => {
            updateModulation(route.id, { bypassed: !route.bypassed });
            close();
          }}
        />
      ))}
      <MenuItem
        text={allBypassed ? "Enable All Destinations" : "Bypass All Destinations"}
        disabled={sourceRoutes.length === 0}
        onClick={() => {
          setModulationsBypassedFrom(menu.sourceId, !allBypassed);
          close();
        }}
      />
      <MenuDivider />
      <MenuItem
        text="Remove All Destinations"
        intent="danger"
        disabled={sourceRoutes.length === 0}
        onClick={() => {
          removeModulationsFrom(menu.sourceId);
          close();
        }}
      />
    </Menu>
  ) : (
    <Menu />
  );

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Delegation targets explicit LFO source regions and tabs.
    <div
      className={`${Classes.DARK} siren-lfo-source-menu-host`}
      onPointerDownCapture={(event) => {
        if (event.button === 2)
          previousFocus.current = document.activeElement as HTMLElement | null;
      }}
      onContextMenu={(event) => {
        const element = (event.target as HTMLElement).closest<HTMLElement>(
          "[data-modulation-source-id]",
        );
        const sourceId = element?.dataset.modulationSourceId;
        if (!sourceId) return;
        event.preventDefault();
        event.stopPropagation();
        setMenu({ sourceId, left: event.clientX, top: event.clientY });
      }}
    >
      {children}
      <ContextMenuPopover
        isOpen={menu !== null}
        isDarkTheme
        content={content}
        targetOffset={menu ? { left: menu.left, top: menu.top } : undefined}
        onClose={close}
        popoverClassName="siren-blueprint-context-menu"
      />
    </div>
  );
}
