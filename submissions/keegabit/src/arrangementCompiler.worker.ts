import {
  type ArrangementCompilationInput,
  compileArrangementEventData,
} from "./arrangementEvents";
import {
  arrangementEventTransferables,
  type ArrangementCompileRequest,
  type ArrangementCompileResponse,
} from "./arrangementCompilerWorkerProtocol";

interface ArrangementWorkerScope {
  onmessage: ((event: MessageEvent<ArrangementCompileRequest>) => void) | null;
  postMessage(message: ArrangementCompileResponse, transfer: Transferable[]): void;
}

const workerScope = self as unknown as ArrangementWorkerScope;

workerScope.onmessage = ({ data }) => {
  if (data.type !== "compile-arrangement") return;
  try {
    const input = JSON.parse(new TextDecoder().decode(data.input)) as ArrangementCompilationInput;
    const events = compileArrangementEventData(input);
    workerScope.postMessage(
      { events, id: data.id, type: "arrangement-compiled" },
      arrangementEventTransferables(events),
    );
  } catch (error) {
    workerScope.postMessage(
      {
        id: data.id,
        message: error instanceof Error ? error.message : String(error),
        type: "arrangement-compile-error",
      },
      [],
    );
  }
};
