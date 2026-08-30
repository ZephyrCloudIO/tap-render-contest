import { TRANSPORT_EPSILON_STEPS } from "@tap-daw/audio-engine";

export interface WamSequencerCompilerInput {
  readonly audioItemOffsetSteps: Float64Array<ArrayBuffer>;
  readonly audioItemSourceLengthSteps: Float64Array<ArrayBuffer>;
  readonly audioItemStretch: Uint8Array<ArrayBuffer>;
  readonly audioItemTimelineLengthSteps: Float64Array<ArrayBuffer>;
  readonly cycleEndStep: number;
  readonly cycleStartStep: number;
  readonly eventEndSteps: Float64Array<ArrayBuffer>;
  readonly eventKinds: Uint8Array<ArrayBuffer>;
  readonly eventSteps: Float64Array<ArrayBuffer>;
  readonly initialStep: number;
  readonly notePitches: Uint8Array<ArrayBuffer>;
  readonly noteVelocities: Uint8Array<ArrayBuffer>;
  readonly payloadIndices: Uint32Array<ArrayBuffer>;
  readonly playlistTargetIndex: number;
  readonly repeatCycle: boolean;
  readonly sampleRate: number;
  readonly scopeCount: number;
  readonly scopeIndices: Uint32Array<ArrayBuffer>;
  readonly secondsPerStep: number;
  readonly swing: number;
  readonly targetByTrackIndex: Int32Array<ArrayBuffer>;
  readonly targetKinds: Uint8Array<ArrayBuffer>;
  readonly targetInstanceIds: readonly string[];
  readonly transportFrameOffsets?: Float64Array<ArrayBuffer>;
  readonly trackIndices: Uint32Array<ArrayBuffer>;
}

export interface WamSequencerPlan {
  readonly cycleDurationFrames: number;
  readonly data1: Uint32Array<ArrayBuffer>;
  readonly data2: Uint8Array<ArrayBuffer>;
  readonly eventCount: number;
  readonly eventEndFrames: Float64Array<ArrayBuffer>;
  readonly eventFrames: Float64Array<ArrayBuffer>;
  readonly eventSourceOffsets: Float64Array<ArrayBuffer>;
  readonly initialContinuationData1: Uint32Array<ArrayBuffer>;
  readonly initialContinuationData2: Uint8Array<ArrayBuffer>;
  readonly initialContinuationCount: number;
  readonly initialContinuationEndFrames: Float64Array<ArrayBuffer>;
  readonly initialContinuationSourceOffsets: Float64Array<ArrayBuffer>;
  readonly initialContinuationTargets: Uint32Array<ArrayBuffer>;
  readonly initialCycleOffsetFrames: number;
  readonly repeatCycle: boolean;
  readonly targetIndices: Uint32Array<ArrayBuffer>;
  readonly targetKinds: Uint8Array<ArrayBuffer>;
  readonly targetInstanceIds: readonly string[];
}

function timingUnitsAt(step: number, swing: number): number {
  const integerStep = Math.floor(step);
  const pairs = Math.floor(integerStep / 2);
  const pairUnits = 2 + swing;
  const oddRemainder = integerStep % 2;
  const fractional = step - integerStep;
  return pairs * pairUnits + oddRemainder + fractional * (oddRemainder === 1 ? 1 + swing : 1);
}

function interpolatedFrameOffset(offsets: Float64Array<ArrayBuffer>, step: number): number {
  const bounded = Math.max(0, Math.min(offsets.length - 1, step));
  const leftIndex = Math.floor(bounded);
  const rightIndex = Math.min(offsets.length - 1, leftIndex + 1);
  const progress = bounded - leftIndex;
  return offsets[leftIndex] + (offsets[rightIndex] - offsets[leftIndex]) * progress;
}

/** Compiles transferable arrangement buffers without reading browser or project state. */
export function compileWamSequencerPlan(input: WamSequencerCompilerInput): WamSequencerPlan | null {
  if (
    input.targetInstanceIds.length === 0 ||
    !Number.isFinite(input.sampleRate) ||
    input.sampleRate <= 0 ||
    input.cycleEndStep - input.cycleStartStep <= TRANSPORT_EPSILON_STEPS
  ) {
    return null;
  }
  const framesPerTimingUnit = input.secondsPerStep * input.sampleRate;
  const transportFrameOffsets = input.transportFrameOffsets;
  const frameAt = transportFrameOffsets
    ? ((cycleStartFrame: number) => (step: number) =>
        Math.max(
          0,
          Math.round(interpolatedFrameOffset(transportFrameOffsets, step) - cycleStartFrame),
        ))(interpolatedFrameOffset(transportFrameOffsets, input.cycleStartStep))
    : input.swing === 0
      ? (step: number) =>
          Math.max(0, Math.round((step - input.cycleStartStep) * framesPerTimingUnit))
      : (
          (cycleStartUnits: number) => (step: number) =>
            Math.max(
              0,
              Math.round(
                (timingUnitsAt(step, input.swing) - cycleStartUnits) * framesPerTimingUnit,
              ),
            )
        )(timingUnitsAt(input.cycleStartStep, input.swing));
  const cycleDurationFrames = frameAt(input.cycleEndStep);
  if (cycleDurationFrames <= 0) return null;

  const releaseStepByScope = new Float64Array(input.scopeCount);
  releaseStepByScope.fill(Number.POSITIVE_INFINITY);
  for (let eventIndex = 0; eventIndex < input.eventSteps.length; eventIndex += 1) {
    if (input.eventKinds[eventIndex] !== 3) continue;
    const scopeIndex = input.scopeIndices[eventIndex];
    releaseStepByScope[scopeIndex] = Math.min(
      releaseStepByScope[scopeIndex],
      input.eventSteps[eventIndex] + 1,
    );
  }

  const capacity = input.eventSteps.length;
  const eventFrames = new Float64Array(capacity);
  const eventEndFrames = new Float64Array(capacity);
  const eventSourceOffsets = new Float64Array(capacity);
  const targetIndices = new Uint32Array(capacity);
  const data1 = new Uint32Array(capacity);
  const data2 = new Uint8Array(capacity);
  const needsInitialContinuations =
    input.initialStep > input.cycleStartStep + TRANSPORT_EPSILON_STEPS;
  const initialContinuationTargets = new Uint32Array(needsInitialContinuations ? capacity : 0);
  const initialContinuationData1 = new Uint32Array(needsInitialContinuations ? capacity : 0);
  const initialContinuationData2 = new Uint8Array(needsInitialContinuations ? capacity : 0);
  const initialContinuationEndFrames = new Float64Array(needsInitialContinuations ? capacity : 0);
  const initialContinuationSourceOffsets = new Float64Array(
    needsInitialContinuations ? capacity : 0,
  );
  const audioSourceOffset = (itemIndex: number, elapsedSteps: number): number => {
    if (input.audioItemStretch[itemIndex] === 1) {
      return (
        Math.max(0, elapsedSteps) /
        Math.max(TRANSPORT_EPSILON_STEPS, input.audioItemTimelineLengthSteps[itemIndex])
      );
    }
    return (
      (input.audioItemOffsetSteps[itemIndex] + Math.max(0, elapsedSteps)) /
      Math.max(TRANSPORT_EPSILON_STEPS, input.audioItemSourceLengthSteps[itemIndex])
    );
  };
  let eventCursor = 0;
  let continuationCursor = 0;
  for (let eventIndex = 0; eventIndex < input.eventSteps.length; eventIndex += 1) {
    const arrangementKind = input.eventKinds[eventIndex];
    const isAudioArrangementEvent = arrangementKind === 2;
    const targetIndex = isAudioArrangementEvent
      ? input.playlistTargetIndex
      : input.targetByTrackIndex[input.trackIndices[eventIndex]];
    if (targetIndex < 0) continue;
    const targetKind = input.targetKinds[targetIndex];
    const isNote = arrangementKind === 0 && (targetKind === 0 || targetKind === 1);
    const isDrum = arrangementKind === 1 && targetKind === 2;
    const isAudio = arrangementKind === 2 && targetKind === 3;
    if (!isNote && !isDrum && !isAudio) continue;
    const eventStart = input.eventSteps[eventIndex];
    const eventEnd =
      isNote || isAudio
        ? Math.min(
            input.eventEndSteps[eventIndex],
            isNote ? releaseStepByScope[input.scopeIndices[eventIndex]] : Number.POSITIVE_INFINITY,
          )
        : eventStart;
    if (
      ((isNote || isAudio) && eventEnd <= input.cycleStartStep + TRANSPORT_EPSILON_STEPS) ||
      eventStart >= input.cycleEndStep - TRANSPORT_EPSILON_STEPS
    ) {
      continue;
    }
    const audibleStart = Math.max(eventStart, input.cycleStartStep);
    const audibleEnd = isNote || isAudio ? Math.min(eventEnd, input.cycleEndStep) : audibleStart;
    if ((isNote || isAudio) && audibleEnd - audibleStart <= TRANSPORT_EPSILON_STEPS) {
      continue;
    }
    const noteIndex = input.payloadIndices[eventIndex];
    if (isNote && noteIndex >= input.notePitches.length) continue;
    if (isAudio && noteIndex >= input.audioItemOffsetSteps.length) continue;
    const data1Value = isNote ? input.notePitches[noteIndex] : noteIndex;
    const data2Value = isNote ? input.noteVelocities[noteIndex] : 127;
    const endFrame = frameAt(audibleEnd);
    eventFrames[eventCursor] = frameAt(audibleStart);
    eventEndFrames[eventCursor] = endFrame;
    eventSourceOffsets[eventCursor] = isAudio
      ? audioSourceOffset(noteIndex, audibleStart - eventStart)
      : 0;
    targetIndices[eventCursor] = targetIndex;
    data1[eventCursor] = data1Value;
    data2[eventCursor] = data2Value;
    eventCursor += 1;
    if (
      (isNote || isAudio) &&
      audibleStart < input.initialStep - TRANSPORT_EPSILON_STEPS &&
      audibleEnd > input.initialStep + TRANSPORT_EPSILON_STEPS
    ) {
      initialContinuationTargets[continuationCursor] = targetIndex;
      initialContinuationData1[continuationCursor] = data1Value;
      initialContinuationData2[continuationCursor] = data2Value;
      initialContinuationEndFrames[continuationCursor] = endFrame;
      initialContinuationSourceOffsets[continuationCursor] = isAudio
        ? audioSourceOffset(noteIndex, input.initialStep - eventStart)
        : 0;
      continuationCursor += 1;
    }
  }

  return {
    cycleDurationFrames,
    data1,
    data2,
    eventCount: eventCursor,
    eventEndFrames,
    eventFrames,
    eventSourceOffsets,
    initialContinuationCount: continuationCursor,
    initialContinuationData1,
    initialContinuationData2,
    initialContinuationEndFrames,
    initialContinuationSourceOffsets,
    initialContinuationTargets,
    initialCycleOffsetFrames: frameAt(input.initialStep),
    repeatCycle: input.repeatCycle,
    targetIndices,
    targetKinds: input.targetKinds,
    targetInstanceIds: input.targetInstanceIds,
  };
}
