import { clamp } from "./geometry";

const LEFT_NOTE_DRAG_SCROLL_MULTIPLIER = 4;

export interface HorizontalScrollbarGeometry {
  thumbLeft: number;
  thumbWidth: number;
  thumbTravel: number;
  scrollRange: number;
}

export function horizontalScrollbarGeometry(
  scrollLeft: number,
  viewportWidth: number,
  contentWidth: number,
  trackWidth: number,
  minimumThumbWidth = 36,
): HorizontalScrollbarGeometry {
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
    Math.min(minimumThumbWidth, safeTrackWidth),
    safeTrackWidth,
  );
  const thumbTravel = Math.max(0, safeTrackWidth - thumbWidth);
  const thumbLeft =
    scrollRange <= 0 || thumbTravel <= 0 ? 0 : clamp(scrollLeft / scrollRange, 0, 1) * thumbTravel;
  return { thumbLeft, thumbWidth, thumbTravel, scrollRange };
}

export function scrollDeltaForThumbDelta(
  pointerDelta: number,
  geometry: Pick<HorizontalScrollbarGeometry, "scrollRange" | "thumbTravel">,
): number {
  if (geometry.thumbTravel <= 0 || geometry.scrollRange <= 0) return 0;
  return (pointerDelta / geometry.thumbTravel) * geometry.scrollRange;
}

export function timelineGrowthForScrollbarDrag(
  pointerDelta: number,
  stepsPerBar: number,
  pixelsPerBar = 96,
): number {
  if (pointerDelta <= 0 || stepsPerBar <= 0 || pixelsPerBar <= 0) return 0;
  return (pointerDelta / pixelsPerBar) * stepsPerBar;
}

export function retractedTimelineEnd(
  currentEnd: number,
  automaticEnd: number,
  visibleRightStep: number,
  pointerDelta: number,
  stepsPerBar: number,
): number {
  const shrink = timelineGrowthForScrollbarDrag(pointerDelta, stepsPerBar);
  return Math.max(automaticEnd, visibleRightStep, currentEnd - shrink);
}

export function elasticHorizonEdgeSpeed(overflowPixels: number): number {
  if (overflowPixels <= 0) return 0;
  return clamp(24 + overflowPixels * 0.75, 24, 120);
}

export function noteDragEdgeVelocity(
  pointerX: number,
  viewportWidth: number,
  leftInset: number,
  activationZone = 16,
): number {
  const leftDepth = leftInset + activationZone - pointerX;
  if (leftDepth > 0) {
    return -elasticHorizonEdgeSpeed(leftDepth) * LEFT_NOTE_DRAG_SCROLL_MULTIPLIER;
  }
  const rightDepth = pointerX - (viewportWidth - activationZone);
  if (rightDepth > 0) return elasticHorizonEdgeSpeed(rightDepth);
  return 0;
}

export function noteDragVerticalEdgeVelocity(
  pointerY: number,
  viewportHeight: number,
  topInset: number,
  activationZone = 16,
): number {
  const topDepth = topInset + activationZone - pointerY;
  if (topDepth > 0) return -elasticHorizonEdgeSpeed(topDepth);
  const bottomDepth = pointerY - (viewportHeight - activationZone);
  if (bottomDepth > 0) return elasticHorizonEdgeSpeed(bottomDepth);
  return 0;
}
