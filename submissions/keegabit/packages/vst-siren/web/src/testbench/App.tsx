import { VstTestbench } from "@tap-daw/testbench-vst";
import { initializeWamHost } from "@webaudiomodules/sdk";
import { useCallback, useEffect, useRef, useState } from "react";
import SirenWebAudioModule from "../wam/SirenWebAudioModule";

type TestbenchStatus = "offline" | "loading" | "ready" | "error";

export function App(): React.JSX.Element {
  const guiHost = useRef<HTMLDivElement>(null);
  const context = useRef<AudioContext | null>(null);
  const plugin = useRef<SirenWebAudioModule | null>(null);
  const gui = useRef<HTMLElement | null>(null);
  const [status, setStatus] = useState<TestbenchStatus>("loading");

  useEffect(() => {
    let cancelled = false;
    const initialize = async () => {
      try {
        const audioContext = new AudioContext({ latencyHint: "interactive" });
        context.current = audioContext;
        const [groupId] = await initializeWamHost(audioContext);
        const instance = new SirenWebAudioModule(groupId, audioContext);
        await instance.initialize();
        instance.audioNode.connect(audioContext.destination);
        const editor = await instance.createGui();
        if (cancelled) {
          instance.destroyGui(editor);
          instance.audioNode.destroy();
          await audioContext.close();
          return;
        }
        plugin.current = instance;
        gui.current = editor;
        guiHost.current?.replaceChildren(editor);
        setStatus(audioContext.state === "running" ? "ready" : "offline");
      } catch (error) {
        console.error("Unable to initialize Siren WAM2 testbench", error);
        setStatus("error");
      }
    };
    void initialize();
    return () => {
      cancelled = true;
      if (plugin.current && gui.current) plugin.current.destroyGui(gui.current);
      plugin.current?.audioNode.destroy();
      void context.current?.close();
      plugin.current = null;
      gui.current = null;
      context.current = null;
    };
  }, []);

  const startAudio = useCallback(async () => {
    if (!context.current || status === "error") return;
    await context.current.resume();
    setStatus("ready");
  }, [status]);

  const sendMidi = useCallback((statusByte: number, note: number, velocity: number) => {
    const instance = plugin.current;
    const audioContext = context.current;
    if (!instance || !audioContext) return;
    instance.audioNode.scheduleEvents({
      type: "wam-midi",
      time: audioContext.currentTime,
      data: { bytes: [statusByte, note, velocity] },
    });
  }, []);

  return (
    <VstTestbench
      title="Siren"
      vendor="Gridline Audio"
      status={status}
      onStartAudio={startAudio}
      onNoteOn={(note, velocity) => sendMidi(0x90, note, Math.round(velocity * 127))}
      onNoteOff={(note) => sendMidi(0x80, note, 0)}
    >
      <div className="siren-testbench__gui">
        {status === "loading" && (
          <div className="siren-testbench__loading">Preparing WAM2 audio module…</div>
        )}
        {status === "error" && (
          <div className="siren-testbench__loading">The WAM2 module could not be initialized.</div>
        )}
        <div ref={guiHost} />
      </div>
    </VstTestbench>
  );
}
