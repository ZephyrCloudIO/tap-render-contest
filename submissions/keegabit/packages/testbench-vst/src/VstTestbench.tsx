import type { PropsWithChildren } from "react";
import { PianoKeyboard } from "./PianoKeyboard";

export interface VstTestbenchProps extends PropsWithChildren {
  title: string;
  vendor: string;
  status: "offline" | "loading" | "ready" | "error";
  onStartAudio: () => void;
  onNoteOn: (note: number, velocity: number) => void;
  onNoteOff: (note: number) => void;
}

export function VstTestbench({
  title,
  vendor,
  status,
  onStartAudio,
  onNoteOn,
  onNoteOff,
  children,
}: VstTestbenchProps): React.JSX.Element {
  return (
    <main className="vst-testbench">
      <header className="vst-testbench__bar">
        <div>
          <span>WAM2 TESTBENCH</span>
          <strong>
            {vendor} / {title}
          </strong>
        </div>
        <div className="vst-testbench__status" data-status={status}>
          <i /> {status}
        </div>
        <button type="button" onClick={onStartAudio}>
          {status === "ready" ? "Audio active" : "Start audio"}
        </button>
      </header>
      <div className="vst-testbench__viewport">{children}</div>
      <footer className="vst-testbench__keyboard">
        <div>
          <strong>Performance keyboard</strong>
          <span>Play with A–L and the black-key row W, E, T, Y, U, O, P</span>
        </div>
        <PianoKeyboard onNoteOn={onNoteOn} onNoteOff={onNoteOff} />
      </footer>
    </main>
  );
}
