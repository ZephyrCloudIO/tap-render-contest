import "@tap-daw/ui/blueprint.css";
import "@tap-daw/ui/styles.css";
import "@tap-daw/vst-ui-kit/styles.css";
import "@tap-daw/testbench-vst/styles.css";
import "../styles.css";
import { createRoot } from "react-dom/client";
import { App } from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("Siren testbench root is missing.");
createRoot(root).render(<App />);
