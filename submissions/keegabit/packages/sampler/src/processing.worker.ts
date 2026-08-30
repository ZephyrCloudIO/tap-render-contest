import { processSamplerChannels } from "./processing";
import type {
  SamplerProcessingRequest,
  SamplerProcessingResponse,
} from "./processingWorkerProtocol";

interface SamplerWorkerScope {
  onmessage: ((event: MessageEvent<SamplerProcessingRequest>) => void) | null;
  postMessage(message: SamplerProcessingResponse, transfer: Transferable[]): void;
}

const workerScope = self as unknown as SamplerWorkerScope;

workerScope.onmessage = ({ data }) => {
  if (data.type !== "process-sampler") return;
  try {
    const processed = processSamplerChannels(
      {
        channels: data.channels.map((channel) => new Float32Array(channel)),
        sampleRate: data.sampleRate,
      },
      data.settings,
    );
    const channels = processed.channels.map((channel) => channel.buffer as ArrayBuffer);
    workerScope.postMessage(
      {
        type: "sampler-processed",
        id: data.id,
        channels,
        sampleRate: processed.sampleRate,
      },
      channels,
    );
  } catch (error) {
    workerScope.postMessage(
      {
        type: "sampler-processing-error",
        id: data.id,
        message: error instanceof Error ? error.message : String(error),
      },
      [],
    );
  }
};
