import type { CompiledArrangementEventData } from "./arrangementEvents";

export interface ArrangementCompileRequest {
  readonly id: number;
  readonly input: ArrayBuffer;
  readonly type: "compile-arrangement";
}

export type ArrangementCompileResponse =
  | {
      readonly events: CompiledArrangementEventData;
      readonly id: number;
      readonly type: "arrangement-compiled";
    }
  | {
      readonly id: number;
      readonly message: string;
      readonly type: "arrangement-compile-error";
    };

export function arrangementEventTransferables(
  events: CompiledArrangementEventData,
): ArrayBuffer[] {
  return [
    events.audioEventIndices.buffer,
    events.eventEndSteps.buffer,
    events.eventKinds.buffer,
    events.eventSteps.buffer,
    events.payloadIndices.buffer,
    events.scopeIndices.buffer,
    events.stepOffsets.buffer,
    events.trackIndices.buffer,
    events.trackPreparationEventIndices.buffer,
    events.trackPreparationMaxEndSteps.buffer,
    events.trackPreparationOffsets.buffer,
  ];
}
