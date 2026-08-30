import { compileWamSequencerPlan } from "./wamSequencerCompiler";
import {
  type WamSequencerCompileRequest,
  type WamSequencerCompileResponse,
  wamSequencerPlanTransferables,
} from "./wamSequencerWorkerProtocol";

interface WamSequencerWorkerScope {
  onmessage: ((event: MessageEvent<WamSequencerCompileRequest>) => void) | null;
  postMessage(message: WamSequencerCompileResponse, transfer: Transferable[]): void;
}

const workerScope = self as unknown as WamSequencerWorkerScope;

workerScope.onmessage = ({ data }) => {
  if (data.type !== "compile-wam-sequencer") return;
  try {
    const plan = compileWamSequencerPlan(data.input);
    workerScope.postMessage(
      { id: data.id, plan, type: "wam-sequencer-compiled" },
      plan ? wamSequencerPlanTransferables(plan) : [],
    );
  } catch (error) {
    workerScope.postMessage(
      {
        id: data.id,
        message: error instanceof Error ? error.message : String(error),
        type: "wam-sequencer-compile-error",
      },
      [],
    );
  }
};
