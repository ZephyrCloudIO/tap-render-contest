import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface PipViewport {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PipCanvasSize {
  width: number;
  height: number;
}

export interface PipMinimapProps {
  viewport: PipViewport;
  fitActive?: boolean;
  top?: number;
  className?: string;
  ariaLabel?: string;
  renderCanvas: (context: CanvasRenderingContext2D, size: PipCanvasSize) => void;
  onViewportChange: (viewport: PipViewport) => void;
  onToggleFit?: () => void;
}

const PADDING = 7;
const MIN_VIEWPORT_SIZE = 0.025;

type PipResizeHandle =
  | "north"
  | "east"
  | "south"
  | "west"
  | "north-west"
  | "north-east"
  | "south-west"
  | "south-east";

type PipGesture =
  | {
      kind: "pan";
      pointerId: number;
      startX: number;
      startY: number;
      viewport: PipViewport;
    }
  | {
      kind: "resize";
      pointerId: number;
      startX: number;
      startY: number;
      viewport: PipViewport;
      handle: PipResizeHandle;
    };

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function panViewport(viewport: PipViewport, deltaX: number, deltaY: number): PipViewport {
  return {
    ...viewport,
    x: clamp(viewport.x + deltaX, 0, Math.max(0, 1 - viewport.width)),
    y: clamp(viewport.y + deltaY, 0, Math.max(0, 1 - viewport.height)),
  };
}

function normalizeViewport(viewport: PipViewport): PipViewport {
  const width = clamp(viewport.width, MIN_VIEWPORT_SIZE, 1);
  const height = clamp(viewport.height, MIN_VIEWPORT_SIZE, 1);
  return {
    x: clamp(viewport.x, 0, 1 - width),
    y: clamp(viewport.y, 0, 1 - height),
    width,
    height,
  };
}

function resizeViewport(
  viewport: PipViewport,
  handle: PipResizeHandle,
  deltaX: number,
  deltaY: number,
): PipViewport {
  const left = viewport.x;
  const right = viewport.x + viewport.width;
  const top = viewport.y;
  const bottom = viewport.y + viewport.height;
  const nextLeft = handle.endsWith("west")
    ? clamp(left + deltaX, 0, right - MIN_VIEWPORT_SIZE)
    : left;
  const nextRight = handle.endsWith("east")
    ? clamp(right + deltaX, left + MIN_VIEWPORT_SIZE, 1)
    : right;
  const nextTop = handle.startsWith("north")
    ? clamp(top + deltaY, 0, bottom - MIN_VIEWPORT_SIZE)
    : top;
  const nextBottom = handle.startsWith("south")
    ? clamp(bottom + deltaY, top + MIN_VIEWPORT_SIZE, 1)
    : bottom;
  return normalizeViewport({
    x: nextLeft,
    y: nextTop,
    width: nextRight - nextLeft,
    height: nextBottom - nextTop,
  });
}

function resizeHandleAt(
  clientX: number,
  clientY: number,
  root: DOMRect,
  viewport: PipViewport,
  innerWidth: number,
  innerHeight: number,
): PipResizeHandle | null {
  const x = clientX - root.left;
  const y = clientY - root.top;
  const left = PADDING + viewport.x * innerWidth;
  const right = left + viewport.width * innerWidth;
  const top = PADDING + viewport.y * innerHeight;
  const bottom = top + viewport.height * innerHeight;
  const tolerance = 10;
  const horizontal =
    Math.abs(x - left) <= tolerance ? "west" : Math.abs(x - right) <= tolerance ? "east" : null;
  const vertical =
    Math.abs(y - top) <= tolerance ? "north" : Math.abs(y - bottom) <= tolerance ? "south" : null;
  if (horizontal && vertical) return `${vertical}-${horizontal}` as PipResizeHandle;
  return horizontal ?? vertical;
}

function cursorForHandle(handle: PipResizeHandle | null): string {
  if (handle === "north-west" || handle === "south-east") return "nwse-resize";
  if (handle === "north-east" || handle === "south-west") return "nesw-resize";
  if (handle === "north" || handle === "south") return "ns-resize";
  if (handle === "east" || handle === "west") return "ew-resize";
  return "move";
}

export function PipMinimap({
  viewport,
  fitActive = false,
  top,
  className = "",
  ariaLabel = "Timeline overview",
  renderCanvas,
  onViewportChange,
  onToggleFit,
}: PipMinimapProps): React.JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gestureRef = useRef<PipGesture | null>(null);
  const [size, setSize] = useState<PipCanvasSize>({ width: 0, height: 0 });
  const [viewportCursor, setViewportCursor] = useState("move");
  const innerWidth = Math.max(1, size.width - PADDING * 2);
  const innerHeight = Math.max(1, size.height - PADDING * 2);
  const safeViewport = normalizeViewport(viewport);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => setSize({ width: root.clientWidth, height: root.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width <= 0 || size.height <= 0) return;
    const pixelRatio = Math.max(1, window.devicePixelRatio || 1);
    const pixelWidth = Math.max(1, Math.round(size.width * pixelRatio));
    const pixelHeight = Math.max(1, Math.round(size.height * pixelRatio));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, size.width, size.height);
    renderCanvas(context, size);
  }, [renderCanvas, size]);

  const beginGesture = (event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    rootRef.current?.setPointerCapture(event.pointerId);
    const root = rootRef.current?.getBoundingClientRect();
    const handle = root
      ? resizeHandleAt(event.clientX, event.clientY, root, safeViewport, innerWidth, innerHeight)
      : null;
    gestureRef.current = handle
      ? {
          kind: "resize",
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          viewport: safeViewport,
          handle,
        }
      : {
          kind: "pan",
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          viewport: safeViewport,
        };
  };

  const moveGesture = (event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const deltaX = (event.clientX - gesture.startX) / innerWidth;
    const deltaY = (event.clientY - gesture.startY) / innerHeight;
    if (gesture.kind === "pan") {
      onViewportChange(panViewport(gesture.viewport, deltaX, deltaY));
    } else {
      onViewportChange(resizeViewport(gesture.viewport, gesture.handle, deltaX, deltaY));
    }
  };

  const finishGesture = (event: React.PointerEvent<HTMLDivElement>) => {
    if (gestureRef.current?.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    rootRef.current?.releasePointerCapture(event.pointerId);
  };

  return (
    <div
      ref={rootRef}
      className={`gridline-pip ${className} ${fitActive ? "is-fit" : ""}`.trim()}
      style={{ top }}
      role="application"
      aria-label={ariaLabel}
      onPointerMove={moveGesture}
      onPointerUp={finishGesture}
      onPointerCancel={finishGesture}
    >
      <canvas ref={canvasRef} />
      <div
        className="gridline-pip__viewport"
        role="application"
        aria-label="Minimap viewport"
        style={{
          left: PADDING + safeViewport.x * innerWidth,
          top: PADDING + safeViewport.y * innerHeight,
          width: safeViewport.width * innerWidth,
          height: safeViewport.height * innerHeight,
          cursor: viewportCursor,
        }}
        onPointerDown={(event) => beginGesture(event)}
        onPointerMove={(event) => {
          if (gestureRef.current) return;
          const root = rootRef.current?.getBoundingClientRect();
          const handle = root
            ? resizeHandleAt(
                event.clientX,
                event.clientY,
                root,
                safeViewport,
                innerWidth,
                innerHeight,
              )
            : null;
          setViewportCursor(cursorForHandle(handle));
        }}
        onDoubleClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onToggleFit?.();
        }}
      />
    </div>
  );
}
