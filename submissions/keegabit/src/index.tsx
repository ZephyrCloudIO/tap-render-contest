import "@blueprintjs/icons/lib/css/blueprint-icons.css";
import "@blueprintjs/core/lib/css/blueprint.css";
import { StrictMode } from "react";
import "@tap-daw/audio-graph/styles.css";
import "@tap-daw/piano-roll/styles.css";
import "@tap-daw/playlist/styles.css";
import "@tap-daw/ui/styles.css";
import "@tap-daw/vst-bus-compressor/styles.css";
import "@tap-daw/vst-delay/styles.css";
import "@tap-daw/vst-fracture/styles.css";
import "@tap-daw/vst-lp/styles.css";
import "@tap-daw/vst-monolite/styles.css";
import "@tap-daw/vst-reverb/styles.css";
import "@tap-daw/vst-ui-kit/styles.css";
import "@tap-daw/vst-siren/styles.css";
import "@tap-daw/vst-simple-synth/styles.css";
import "@tap-daw/vst-tape-machine/styles.css";
import "@tap-daw/vst-webler/styles.css";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AppAuthProvider, AuthControls, isClerkEnabled } from "./auth";
import { installAudioExportBenchmark } from "./performanceInstrumentation";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element.");

installAudioExportBenchmark();

createRoot(root).render(
  <StrictMode>
    <AppAuthProvider>
      <App authControls={<AuthControls enabled={isClerkEnabled} />} />
    </AppAuthProvider>
  </StrictMode>,
);
