export interface EventRange {
  readonly startIndex: number;
  readonly endIndex: number;
}

/** Finds a half-open event range in an ascending typed-array timeline. */
export function findEventRange(
  eventSteps: Float64Array<ArrayBuffer>,
  startStep: number,
  endStep: number,
): EventRange {
  if (!Number.isFinite(startStep) || !Number.isFinite(endStep) || endStep < startStep) {
    throw new RangeError("Event range must contain finite ascending bounds");
  }
  return {
    startIndex: lowerBound(eventSteps, startStep),
    endIndex: lowerBound(eventSteps, endStep),
  };
}

function lowerBound(values: Float64Array<ArrayBuffer>, target: number): number {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const middle = low + ((high - low) >> 1);
    if (values[middle] < target) low = middle + 1;
    else high = middle;
  }
  return low;
}
