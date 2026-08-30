import { initializeWamHost } from "@webaudiomodules/sdk";
import { useCallback, useEffect, useRef, useState } from "react";
import ReverbWebAudioModule from "../wam/ReverbWebAudioModule";

type Status = "loading" | "offline" | "ready" | "error";

export function App(): React.JSX.Element {
  const guiHost = useRef<HTMLDivElement>(null);
  const context = useRef<AudioContext | null>(null);
  const plugin = useRef<ReverbWebAudioModule | null>(null);
  const source = useRef<OscillatorNode | null>(null);
  const gui = useRef<HTMLElement | null>(null);
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    let cancelled = false;
    const initialize = async () => {
      try {
        const audioContext = new AudioContext({ latencyHint: "interactive" });
        context.current = audioContext;
        const [groupId] = await initializeWamHost(audioContext);
        const instance = new ReverbWebAudioModule(groupId, audioContext);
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
        setStatus("offline");
      } catch (error) {
        console.error("Unable to initialize Gridline Reverb WAM2 testbench", error);
        setStatus("error");
      }
    };
    void initialize();
    return () => {
      cancelled = true;
      source.current?.stop();
      if (plugin.current && gui.current) plugin.current.destroyGui(gui.current);
      plugin.current?.audioNode.destroy();
      void context.current?.close();
    };
  }, []);

  const startAudio = useCallback(async () => {
    if (!context.current || !plugin.current || status === "error") return;
    await context.current.resume();
    setStatus("ready");
  }, [status]);

  const excite = useCallback(async () => {
    await startAudio();
    const audioContext = context.current;
    const instance = plugin.current;
    if (!audioContext || !instance) return;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.value = 196;
    gain.gain.setValueAtTime(0.22, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.12);
    oscillator.connect(gain).connect(instance.audioNode);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.13);
    source.current = oscillator;
  }, [startAudio]);

  return (
    <main className="reverb-testbench">
      <header>
        <div>
          <span>WAM2 EFFECT TESTBENCH</span>
          <strong>Gridline Audio / Gridline Reverb</strong>
        </div>
        <div className="reverb-testbench__actions">
          <span data-status={status}>{status}</span>
          <button type="button" onClick={startAudio}>
            Start audio
          </button>
          <button type="button" onClick={excite}>
            Play test pulse
          </button>
        </div>
      </header>
      <div className="reverb-testbench__viewport" ref={guiHost} />
    </main>
  );
}
