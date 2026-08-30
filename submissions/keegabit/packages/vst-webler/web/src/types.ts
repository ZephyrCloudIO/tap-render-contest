import type { WeblerParameterId } from "../../contract/src/generated";

export interface SerializedWeblerState {
  schemaVersion: 1;
  parameters: Record<string, number>;
  presetId?: string;
}

export interface WeblerDiagnostic {
  code: "initialization-failed" | "event-overflow" | "processor-error";
  message: string;
}

export interface WeblerInstrument {
  readonly instanceId: string;
  readonly output: AudioNode;
  readonly ready: Promise<void>;
  noteOn(noteId: string, pitch: number, velocity: number, when: number): void;
  noteOff(noteId: string, when: number): void;
  setPortamento(startPitch: number, seconds: number, when: number): void;
  setParameter(id: WeblerParameterId, value: number, when?: number): void;
  setTransport(bpm: number, playing: boolean, beatPosition: number, when: number): void;
  getState(): SerializedWeblerState;
  setState(state: SerializedWeblerState): void;
  allNotesOff(when?: number): void;
  clearScheduledEvents(when?: number): Promise<void>;
  reset(): void;
  destroy(): void;
  onDiagnostic?: (diagnostic: WeblerDiagnostic) => void;
}

export type WeblerWorkletMessage =
  | { type: "noteOn"; noteId: number; pitch: number; velocity: number; time: number }
  | { type: "noteOff"; noteId: number; time: number }
  | { type: "portamento"; startPitch: number; seconds: number; time: number }
  | { type: "parameter"; id: string; index: number; value: number; time: number }
  | { type: "transport"; bpm: number; playing: boolean; beatPosition: number; time: number }
  | { type: "allNotesOff"; time: number }
  | { type: "clearEvents"; requestId: number }
  | { type: "setState"; values: Array<[number, number]> }
  | { type: "reset" }
  | { type: "destroy" };
