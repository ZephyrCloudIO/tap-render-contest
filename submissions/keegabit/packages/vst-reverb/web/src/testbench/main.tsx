import "@tap-daw/vst-ui-kit/styles.css";
import "../styles.css";
import { createRoot } from "react-dom/client";
import { App } from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("Gridline Reverb testbench root is missing.");
createRoot(root).render(<App />);
