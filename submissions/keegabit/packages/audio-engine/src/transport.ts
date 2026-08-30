export const TRANSPORT_EPSILON_STEPS = 1e-7;

export interface TransportRange {
  readonly startStep: number;
  readonly endStep: number;
}

export interface TransportSegment {
  readonly startAt: number;
  readonly endAt: number;
  readonly startStep: number;
  readonly endStep: number;
  readonly cycleStart: boolean;
}

export interface TransportScheduleOptions extends TransportRange {
  readonly now: number;
  readonly lookaheadSeconds: number;
  readonly secondsPerStep: number;
  readonly secondsPerStepAtStep?: (step: number) => number;
  readonly swing: number;
  readonly onIntegerStep?: (step: number, at: number) => void;
  readonly onSegment?: (segment: TransportSegment) => void;
  readonly onLoopBoundary?: (at: number) => void;
  readonly maximumSegments?: number;
}

export interface TransportScheduleResult {
  readonly position: number;
  readonly scheduledStep: number;
  readonly segmentsScheduled: number;
}

/** Monotonic ownership token used to invalidate asynchronous playback startup and callbacks. */
export class TransportOwnership {
  private generation = 0;

  begin(): number {
    this.generation += 1;
    return this.generation;
  }

  invalidate(): void {
    this.generation += 1;
  }

  isCurrent(generation: number | undefined): boolean {
    return generation === undefined || generation === this.generation;
  }
}

/**
 * Exact audio-clock transport timeline shared by real-time playback and visual position reads.
 * The class owns no timer and performs no Web Audio or UI work.
 */
export class TransportTimeline {
  private currentStep = 0;
  private nextStepAt = 0;
  private segments: TransportSegment[] = [];
  private segmentHead = 0;
  private nextSegmentStartsCycle = true;

  reset(fromStep: number, startsAt: number): void {
    assertFinite("fromStep", fromStep);
    assertFinite("startsAt", startsAt);
    this.currentStep = fromStep;
    this.nextStepAt = startsAt;
    this.segments = [];
    this.segmentHead = 0;
    this.nextSegmentStartsCycle = true;
  }

  clear(): void {
    this.segments = [];
    this.segmentHead = 0;
    this.nextSegmentStartsCycle = true;
  }

  scheduleUntil(options: TransportScheduleOptions): TransportScheduleResult {
    const {
      now,
      lookaheadSeconds,
      secondsPerStep,
      secondsPerStepAtStep,
      startStep,
      endStep,
      onIntegerStep,
      onSegment,
      onLoopBoundary,
      swing,
      maximumSegments = 65_536,
    } = options;
    assertFinite("now", now);
    assertPositive("lookaheadSeconds", lookaheadSeconds);
    assertPositive("secondsPerStep", secondsPerStep);
    assertFinite("startStep", startStep);
    assertFinite("endStep", endStep);
    assertFinite("swing", swing);
    if (endStep - startStep <= TRANSPORT_EPSILON_STEPS) {
      throw new RangeError("Transport endStep must be greater than startStep");
    }
    if (!Number.isSafeInteger(maximumSegments) || maximumSegments <= 0) {
      throw new RangeError("maximumSegments must be a positive safe integer");
    }

    if (
      this.currentStep < startStep - TRANSPORT_EPSILON_STEPS ||
      this.currentStep >= endStep - TRANSPORT_EPSILON_STEPS
    ) {
      this.currentStep = startStep;
    }

    const scheduleThrough = now + lookaheadSeconds;
    let segmentsScheduled = 0;
    while (this.nextStepAt < scheduleThrough) {
      if (segmentsScheduled >= maximumSegments) {
        throw new RangeError("Transport scheduling exceeded the bounded segment budget");
      }
      const position = this.currentStep;
      const nearestStep = Math.round(position);
      if (Math.abs(position - nearestStep) < TRANSPORT_EPSILON_STEPS) {
        onIntegerStep?.(nearestStep, this.nextStepAt);
      }

      const containingStep = Math.floor(position + TRANSPORT_EPSILON_STEPS);
      const nextPosition = Math.min(containingStep + 1, endStep);
      const durationSteps = nextPosition - position;
      if (durationSteps <= TRANSPORT_EPSILON_STEPS) {
        throw new RangeError("Transport produced a zero-length scheduling segment");
      }
      const segmentSecondsPerStep = secondsPerStepAtStep?.(containingStep) ?? secondsPerStep;
      assertPositive("secondsPerStepAtStep result", segmentSecondsPerStep);
      const swingScale = containingStep % 2 === 1 ? Math.max(0, 1 + swing) : 1;
      const segmentEndAt = this.nextStepAt + durationSteps * segmentSecondsPerStep * swingScale;
      if (segmentEndAt <= this.nextStepAt) {
        throw new RangeError("Transport timing must advance the audio clock");
      }
      const segment: TransportSegment = {
        startAt: this.nextStepAt,
        endAt: segmentEndAt,
        startStep: position,
        endStep: nextPosition,
        cycleStart: this.nextSegmentStartsCycle,
      };
      this.segments.push(segment);
      onSegment?.(segment);
      this.nextSegmentStartsCycle = false;
      this.nextStepAt = segmentEndAt;
      this.currentStep = nextPosition;
      segmentsScheduled += 1;

      if (this.currentStep >= endStep - TRANSPORT_EPSILON_STEPS) {
        onLoopBoundary?.(this.nextStepAt);
        this.currentStep = startStep;
        this.nextSegmentStartsCycle = true;
      }
    }

    this.prune(now);
    return {
      position: this.positionAt(now, this.currentStep),
      scheduledStep: this.currentStep,
      segmentsScheduled,
    };
  }

  positionAt(now: number, fallbackStep: number): number {
    assertFinite("now", now);
    assertFinite("fallbackStep", fallbackStep);
    for (let index = this.segmentHead; index < this.segments.length; index += 1) {
      const segment = this.segments[index];
      if (now < segment.startAt) return segment.startStep;
      if (now < segment.endAt) {
        const progress = Math.max(
          0,
          Math.min(1, (now - segment.startAt) / (segment.endAt - segment.startAt)),
        );
        const position = segment.startStep + (segment.endStep - segment.startStep) * progress;
        // Near the end of a very short segment, floating-point interpolation can round an
        // in-range value up to the exclusive endpoint. Keep the visible/pause position inside
        // the active segment until the audio clock actually advances to the following segment.
        return Math.min(position, segment.endStep - TRANSPORT_EPSILON_STEPS);
      }
    }
    // If the main thread is delayed beyond the queued horizon, hold the scheduler's wrapped
    // frontier. Returning the final segment's end would expose the exclusive loop boundary for
    // one frame and make an ultra-short loop's playhead appear to jump outside its selection.
    return this.currentStep;
  }

  private prune(now: number): void {
    while (
      this.segmentHead < this.segments.length &&
      this.segments[this.segmentHead].endAt <= now
    ) {
      this.segmentHead += 1;
    }
    if (this.segmentHead < 256) return;
    this.segments.splice(0, this.segmentHead);
    this.segmentHead = 0;
  }
}

function assertFinite(name: string, value: number): void {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`);
}

function assertPositive(name: string, value: number): void {
  assertFinite(name, value);
  if (value <= 0) throw new RangeError(`${name} must be greater than zero`);
}
