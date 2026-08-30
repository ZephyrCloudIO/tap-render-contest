import type { WamSequencerCompilerInput, WamSequencerPlan } from "./wamSequencerCompiler";

export interface WamSequencerCompileRequest {
  readonly id: number;
  readonly input: WamSequencerCompilerInput;
  readonly type: "compile-wam-sequencer";
}

export type WamSequencerCompileResponse =
  | {
      readonly id: number;
      readonly plan: WamSequencerPlan | null;
      readonly type: "wam-sequencer-compiled";
    }
  | {
      readonly id: number;
      readonly message: string;
      readonly type: "wam-sequencer-compile-error";
    };

export function wamSequencerInputTransferables(input: WamSequencerCompilerInput): ArrayBuffer[] {
  return [
    input.audioItemOffsetSteps.buffer,
    input.audioItemSourceLengthSteps.buffer,
    input.audioItemStretch.buffer,
    input.audioItemTimelineLengthSteps.buffer,
    input.eventEndSteps.buffer,
    input.eventKinds.buffer,
    input.eventSteps.buffer,
    input.notePitches.buffer,
    input.noteVelocities.buffer,
    input.payloadIndices.buffer,
    input.scopeIndices.buffer,
    input.targetByTrackIndex.buffer,
    input.targetKinds.buffer,
    ...(input.transportFrameOffsets ? [input.transportFrameOffsets.buffer] : []),
    input.trackIndices.buffer,
  ];
}

export function wamSequencerPlanTransferables(plan: WamSequencerPlan): ArrayBuffer[] {
  return [
    plan.data1.buffer,
    plan.data2.buffer,
    plan.eventEndFrames.buffer,
    plan.eventFrames.buffer,
    plan.eventSourceOffsets.buffer,
    plan.initialContinuationData1.buffer,
    plan.initialContinuationData2.buffer,
    plan.initialContinuationEndFrames.buffer,
    plan.initialContinuationSourceOffsets.buffer,
    plan.initialContinuationTargets.buffer,
    plan.targetIndices.buffer,
    plan.targetKinds.buffer,
  ];
}
