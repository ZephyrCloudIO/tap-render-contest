import { useLayoutEffect, useRef, useState } from "react";

interface ScrollbarGeometry {
  thumbLeft: number;
  thumbWidth: number;
  thumbTravel: number;
  scrollRange: number;
}

type ScrollbarGesture =
  | {
      kind: "move";
      pointerId: number;
      startX: number;
      lastX: number;
      startScrollLeft: number;
      startScrollRange: number;
      startThumbTravel: number;
      reachedEnd: boolean;
      extending: boolean;
    }
  | {
      kind: "resize";
      pointerId: number;
      startX: number;
      startThumbWidth: number;
      edge: "left" | "right";
    };

export interface PlaylistScrollbarProps {
  scrollLeft: number;
  viewportWidth: number;
  contentWidth: number;
  canExtend: boolean;
  canRetract: boolean;
  onScrollLeft: (scrollLeft: number) => void;
  onExtendAtEnd: (pointerDelta: number) => void;
  onRetractFromEnd: (pointerDelta: number) => void;
  onResizeViewport: (thumbWidth: number, trackWidth: number, edge: "left" | "right") => void;
}

const MINIMUM_THUMB_WIDTH = 36;
const EDGE_HIT_WIDTH = 9;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function geometry(
  scrollLeft: number,
  viewportWidth: number,
  contentWidth: number,
  trackWidth: number,
): ScrollbarGeometry {
  const safeTrackWidth = Math.max(0, trackWidth);
  const safeViewportWidth = Math.max(0, viewportWidth);
  const safeContentWidth = Math.max(safeViewportWidth, contentWidth);
  const scrollRange = Math.max(0, safeContentWidth - safeViewportWidth);
  const idealThumbWidth =
    safeContentWidth <= 0
      ? safeTrackWidth
      : (safeViewportWidth / safeContentWidth) * safeTrackWidth;
  const thumbWidth = clamp(
    idealThumbWidth,
    Math.min(MINIMUM_THUMB_WIDTH, safeTrackWidth),
    safeTrackWidth,
  );
  const thumbTravel = Math.max(0, safeTrackWidth - thumbWidth);
  const thumbLeft =
    scrollRange <= 0 || thumbTravel <= 0 ? 0 : clamp(scrollLeft / scrollRange, 0, 1) * thumbTravel;
  return { thumbLeft, thumbWidth, thumbTravel, scrollRange };
}

export function PlaylistScrollbar({
  scrollLeft,
  viewportWidth,
  contentWidth,
  canExtend,
  canRetract,
  onScrollLeft,
  onExtendAtEnd,
  onRetractFromEnd,
  onResizeViewport,
}: PlaylistScrollbarProps): React.JSX.Element {
  const trackRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<ScrollbarGesture | null>(null);
  const latestRef = useRef({ scrollLeft, viewportWidth, contentWidth });
  const [trackWidth, setTrackWidth] = useState(0);
  latestRef.current = { scrollLeft, viewportWidth, contentWidth };

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const measure = () => setTrackWidth(track.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => observer.disconnect();
  }, []);

  const currentGeometry = geometry(scrollLeft, viewportWidth, contentWidth, trackWidth);

  const beginDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    trackRef.current?.setPointerCapture(event.pointerId);
    const edge =
      event.clientX - (trackRef.current?.getBoundingClientRect().left ?? 0) <=
      currentGeometry.thumbLeft + EDGE_HIT_WIDTH
        ? "left"
        : event.clientX - (trackRef.current?.getBoundingClientRect().left ?? 0) >=
            currentGeometry.thumbLeft + currentGeometry.thumbWidth - EDGE_HIT_WIDTH
          ? "right"
          : null;
    gestureRef.current = edge
      ? {
          kind: "resize",
          pointerId: event.pointerId,
          startX: event.clientX,
          startThumbWidth: currentGeometry.thumbWidth,
          edge,
        }
      : {
          kind: "move",
          pointerId: event.pointerId,
          startX: event.clientX,
          lastX: event.clientX,
          startScrollLeft: scrollLeft,
          startScrollRange: currentGeometry.scrollRange,
          startThumbTravel: currentGeometry.thumbTravel,
          reachedEnd: currentGeometry.scrollRange - scrollLeft <= 1,
          extending: false,
        };
  };

  const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (gesture.kind === "resize") {
      const track = trackRef.current;
      if (!track) return;
      const delta = event.clientX - gesture.startX;
      const nextThumbWidth = clamp(
        gesture.startThumbWidth + (gesture.edge === "right" ? delta : -delta),
        Math.min(MINIMUM_THUMB_WIDTH, trackWidth),
        trackWidth,
      );
      onResizeViewport(nextThumbWidth, track.clientWidth, gesture.edge);
      return;
    }
    const pointerDelta = event.clientX - gesture.lastX;
    if (pointerDelta === 0) return;
    const latest = latestRef.current;
    if (pointerDelta > 0 && (gesture.extending || gesture.reachedEnd) && canExtend) {
      gesture.extending = true;
      gesture.lastX = event.clientX;
      onExtendAtEnd(pointerDelta);
      return;
    }
    if (pointerDelta < 0 && gesture.extending) {
      const latestGeometry = geometry(
        latest.scrollLeft,
        latest.viewportWidth,
        latest.contentWidth,
        trackWidth,
      );
      gesture.startX = gesture.lastX;
      gesture.startScrollLeft = latest.scrollLeft;
      gesture.startScrollRange = latestGeometry.scrollRange;
      gesture.startThumbTravel = latestGeometry.thumbTravel;
      gesture.reachedEnd = false;
      gesture.extending = false;
    }
    gesture.lastX = event.clientX;
    const totalPointerDelta = event.clientX - gesture.startX;
    const nextScrollLeft = clamp(
      gesture.startScrollLeft +
        (gesture.startThumbTravel > 0
          ? (totalPointerDelta / gesture.startThumbTravel) * gesture.startScrollRange
          : 0),
      0,
      gesture.startScrollRange,
    );
    gesture.reachedEnd = nextScrollLeft >= gesture.startScrollRange - 1;
    latestRef.current.scrollLeft = nextScrollLeft;
    onScrollLeft(nextScrollLeft);
    if (pointerDelta < 0 && canRetract) onRetractFromEnd(-pointerDelta);
  };

  const finishDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (gestureRef.current?.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  };

  return (
    <div
      ref={trackRef}
      className="gridline-playlist__horizontal-scrollbar"
      onPointerMove={moveDrag}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
    >
      <button
        type="button"
        className="gridline-playlist__horizontal-scrollbar-thumb"
        style={{ left: currentGeometry.thumbLeft, width: currentGeometry.thumbWidth }}
        aria-label="Playlist horizontal scroll"
        onPointerDown={beginDrag}
      >
        <span className="gridline-playlist__horizontal-scrollbar-edge is-left" />
        <span className="gridline-playlist__horizontal-scrollbar-edge is-right" />
      </button>
    </div>
  );
}
