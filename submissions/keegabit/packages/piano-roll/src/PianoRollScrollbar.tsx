import { useLayoutEffect, useRef, useState } from "react";
import { horizontalScrollbarGeometry, scrollDeltaForThumbDelta } from "./scrollbar";

export interface PianoRollScrollbarProps {
  scrollLeft: number;
  viewportWidth: number;
  contentWidth: number;
  canExtend: boolean;
  canRetract: boolean;
  onScrollLeft: (scrollLeft: number) => void;
  onExtendAtEnd: (pointerDelta: number) => void;
  onRetractFromEnd: (pointerDelta: number) => void;
}

export function PianoRollScrollbar({
  scrollLeft,
  viewportWidth,
  contentWidth,
  canExtend,
  canRetract,
  onScrollLeft,
  onExtendAtEnd,
  onRetractFromEnd,
}: PianoRollScrollbarProps): React.JSX.Element {
  const trackRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<{
    pointerId: number;
    startX: number;
    lastX: number;
    startScrollLeft: number;
    startScrollRange: number;
    startThumbTravel: number;
    reachedEnd: boolean;
    extending: boolean;
  } | null>(null);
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

  const geometry = horizontalScrollbarGeometry(scrollLeft, viewportWidth, contentWidth, trackWidth);

  const beginDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    trackRef.current?.setPointerCapture(event.pointerId);
    const latest = latestRef.current;
    const startGeometry = horizontalScrollbarGeometry(
      latest.scrollLeft,
      latest.viewportWidth,
      latest.contentWidth,
      trackWidth,
    );
    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      lastX: event.clientX,
      startScrollLeft: latest.scrollLeft,
      startScrollRange: startGeometry.scrollRange,
      startThumbTravel: startGeometry.thumbTravel,
      reachedEnd: startGeometry.scrollRange - latest.scrollLeft <= 1,
      extending: false,
    };
  };

  const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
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
      const latestGeometry = horizontalScrollbarGeometry(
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
    const nextScrollLeft = Math.max(
      0,
      Math.min(
        gesture.startScrollRange,
        gesture.startScrollLeft +
          scrollDeltaForThumbDelta(totalPointerDelta, {
            scrollRange: gesture.startScrollRange,
            thumbTravel: gesture.startThumbTravel,
          }),
      ),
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
      className="gridline-piano-roll__horizontal-scrollbar"
      onPointerMove={moveDrag}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
    >
      <button
        type="button"
        className="gridline-piano-roll__horizontal-scrollbar-thumb"
        style={{ left: geometry.thumbLeft, width: geometry.thumbWidth }}
        onPointerDown={beginDrag}
      />
    </div>
  );
}
