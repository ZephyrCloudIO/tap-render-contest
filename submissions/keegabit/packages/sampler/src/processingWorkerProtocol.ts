import type { SamplerSettings } from "./types";

export interface SamplerProcessingRequest {
  readonly type: "process-sampler";
  readonly id: number;
  readonly channels: readonly ArrayBuffer[];
  readonly sampleRate: number;
  readonly settings: SamplerSettings;
}

export type SamplerProcessingResponse =
  | {
      readonly type: "sampler-processed";
      readonly id: number;
      readonly channels: readonly ArrayBuffer[];
      readonly sampleRate: number;
    }
  | {
      readonly type: "sampler-processing-error";
      readonly id: number;
      readonly message: string;
    };
