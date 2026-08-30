import { Button, ButtonGroup, Tooltip } from "@blueprintjs/core";
import { useRef } from "react";

export interface WindowGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
  collapsed: boolean;
  zIndex: number;
}

interface FloatingWindowProps {
  id: string;
  title: string;
  subtitle?: string;
  geometry: WindowGeometry;
  minimumWidth?: number;
  minimumHeight?: number;
  contentAspectRatio?: number;
  className?: string;
  children: React.ReactNode;
  onChange: (id: string, patch: Partial<WindowGeometry>) => void;
  onFocus: (id: string) => void;
}

interface AspectLockedResizeOptions {
  startWidth: number;
  startHeight: number;
  deltaX: number;
  deltaY: number;
  minimumWidth: number;
  minimumHeight: number;
  maximumWidth: number;
  maximumHeight: number;
  contentAspectRatio: number;
}

export interface PluginEditorSize {
  width: number;
  height: number;
}

const WINDOW_BORDER_SIZE = 2;
const WINDOW_TITLEBAR_HEIGHT = 34;

export function windowHasFocus(
  geometry: WindowGeometry,
  windows: readonly WindowGeometry[],
): boolean {
  return (
    geometry.visible &&
    windows.every((candidate) => !candidate.visible || candidate.zIndex <= geometry.zIndex)
  );
}

/** Outer floating-window size for an edge-to-edge plugin editor, including only border and titlebar. */
export function pluginEditorWindowSize(
  editor: PluginEditorSize,
  maximumWidth = Number.POSITIVE_INFINITY,
  maximumHeight = Number.POSITIVE_INFINITY,
): Pick<WindowGeometry, "width" | "height"> {
  const scale = Math.max(
    0.01,
    Math.min(
      1,
      (maximumWidth - WINDOW_BORDER_SIZE) / editor.width,
      (maximumHeight - WINDOW_TITLEBAR_HEIGHT - WINDOW_BORDER_SIZE) / editor.height,
    ),
  );
  return {
    width: WINDOW_BORDER_SIZE + editor.width * scale,
    height: WINDOW_TITLEBAR_HEIGHT + WINDOW_BORDER_SIZE + editor.height * scale,
  };
}

/** Correct legacy/freeform geometry to the package-declared plugin editor ratio. */
export function fitWindowGeometryToEditor(
  geometry: WindowGeometry,
  editor: PluginEditorSize,
): WindowGeometry {
  const contentWidth = Math.max(1, geometry.width - WINDOW_BORDER_SIZE);
  return {
    ...geometry,
    width: WINDOW_BORDER_SIZE + contentWidth,
    height:
      WINDOW_TITLEBAR_HEIGHT + WINDOW_BORDER_SIZE + contentWidth / (editor.width / editor.height),
  };
}

export function aspectLockedWindowSize({
  startWidth,
  startHeight,
  deltaX,
  deltaY,
  minimumWidth,
  minimumHeight,
  maximumWidth,
  maximumHeight,
  contentAspectRatio,
}: AspectLockedResizeOptions): Pick<WindowGeometry, "width" | "height"> {
  const contentWidth = Math.max(1, startWidth - WINDOW_BORDER_SIZE);
  const contentHeight = contentWidth / contentAspectRatio;
  const horizontalScale = (contentWidth + deltaX) / contentWidth;
  const verticalScale =
    (Math.max(1, startHeight - WINDOW_TITLEBAR_HEIGHT - WINDOW_BORDER_SIZE) + deltaY) /
    contentHeight;
  const requestedScale =
    Math.abs(horizontalScale - 1) >= Math.abs(verticalScale - 1) ? horizontalScale : verticalScale;
  const minimumScale = Math.max(
    (minimumWidth - WINDOW_BORDER_SIZE) / contentWidth,
    (minimumHeight - WINDOW_TITLEBAR_HEIGHT - WINDOW_BORDER_SIZE) / contentHeight,
  );
  const maximumScale = Math.min(
    (maximumWidth - WINDOW_BORDER_SIZE) / contentWidth,
    (maximumHeight - WINDOW_TITLEBAR_HEIGHT - WINDOW_BORDER_SIZE) / contentHeight,
  );
  const scale = Math.max(minimumScale, Math.min(maximumScale, requestedScale));

  return {
    width: WINDOW_BORDER_SIZE + contentWidth * scale,
    height: WINDOW_TITLEBAR_HEIGHT + WINDOW_BORDER_SIZE + contentHeight * scale,
  };
}

export function FloatingWindow({
  id,
  title,
  subtitle,
  geometry,
  minimumWidth = 320,
  minimumHeight = 180,
  contentAspectRatio,
  className = "",
  children,
  onChange,
  onFocus,
}: FloatingWindowProps): React.JSX.Element | null {
  const frame = useRef<HTMLElement>(null);
  if (!geometry.visible) return null;

  const beginMove = (event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as Element).closest("button, input, select")) return;
    event.preventDefault();
    event.stopPropagation();
    onFocus(id);
    const element = frame.current;
    if (!element) return;
    const originX = event.clientX;
    const originY = event.clientY;
    const startX = geometry.x;
    const startY = geometry.y;
    const parent = element.parentElement?.getBoundingClientRect();
    let nextX = startX;
    let nextY = startY;
    const move = (pointerEvent: PointerEvent) => {
      const maxX = Math.max(0, (parent?.width ?? window.innerWidth) - 120);
      const maxY = Math.max(0, (parent?.height ?? window.innerHeight) - 34);
      nextX = Math.max(0, Math.min(maxX, startX + pointerEvent.clientX - originX));
      nextY = Math.max(0, Math.min(maxY, startY + pointerEvent.clientY - originY));
      element.style.transform = `translate3d(${nextX - startX}px, ${nextY - startY}px, 0)`;
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      onChange(id, { x: nextX, y: nextY });
      window.requestAnimationFrame(() => {
        element.style.transform = "";
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };

  const beginResize = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onFocus(id);
    const element = frame.current;
    if (!element) return;
    const originX = event.clientX;
    const originY = event.clientY;
    const startWidth = geometry.width;
    const startHeight = geometry.height;
    const parent = element.parentElement?.getBoundingClientRect();
    let nextWidth = startWidth;
    let nextHeight = startHeight;
    const move = (pointerEvent: PointerEvent) => {
      const maximumWidth = (parent?.width ?? window.innerWidth) - geometry.x;
      const maximumHeight = (parent?.height ?? window.innerHeight) - geometry.y;
      if (contentAspectRatio) {
        const nextSize = aspectLockedWindowSize({
          startWidth,
          startHeight,
          deltaX: pointerEvent.clientX - originX,
          deltaY: pointerEvent.clientY - originY,
          minimumWidth,
          minimumHeight,
          maximumWidth,
          maximumHeight,
          contentAspectRatio,
        });
        nextWidth = nextSize.width;
        nextHeight = nextSize.height;
      } else {
        nextWidth = Math.max(
          minimumWidth,
          Math.min(maximumWidth, startWidth + pointerEvent.clientX - originX),
        );
        nextHeight = Math.max(
          minimumHeight,
          Math.min(maximumHeight, startHeight + pointerEvent.clientY - originY),
        );
      }
      element.style.width = `${nextWidth}px`;
      element.style.height = `${nextHeight}px`;
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      onChange(id, { width: nextWidth, height: nextHeight });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };

  return (
    <section
      ref={frame}
      className={`floating-window ${geometry.collapsed ? "is-collapsed" : ""} ${className}`}
      style={{
        left: geometry.x,
        top: geometry.y,
        width: geometry.width,
        height: geometry.collapsed ? 34 : geometry.height,
        zIndex: geometry.zIndex,
      }}
      onPointerDown={() => onFocus(id)}
      aria-label={title}
    >
      <header className="floating-window-titlebar" onPointerDown={beginMove}>
        <span className="window-grip" aria-hidden="true">
          ⠿
        </span>
        <strong>{title}</strong>
        {subtitle && <span>{subtitle}</span>}
        <ButtonGroup minimal>
          <Tooltip content={geometry.collapsed ? "Expand" : "Collapse"}>
            <Button
              small
              icon={geometry.collapsed ? "chevron-down" : "minus"}
              aria-label={`${geometry.collapsed ? "Expand" : "Collapse"} ${title}`}
              onClick={() => onChange(id, { collapsed: !geometry.collapsed })}
            />
          </Tooltip>
          <Tooltip content="Hide window">
            <Button
              small
              icon="cross"
              aria-label={`Hide ${title}`}
              onClick={() => onChange(id, { visible: false })}
            />
          </Tooltip>
        </ButtonGroup>
      </header>
      {!geometry.collapsed && <div className="floating-window-body">{children}</div>}
      {!geometry.collapsed && (
        <button
          type="button"
          className="floating-window-resize"
          aria-label={`Resize ${title}`}
          onPointerDown={beginResize}
        />
      )}
    </section>
  );
}
