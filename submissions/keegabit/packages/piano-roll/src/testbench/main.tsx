import { createRoot } from "react-dom/client";
import "../styles.css";
import "./testbench.css";
import { PianoRollTestbench } from "./PianoRollTestbench";

const root = document.getElementById("root");
if (!root) throw new Error("Piano Roll testbench root is missing.");
createRoot(root).render(<PianoRollTestbench />);
