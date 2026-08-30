import { createRoot } from "react-dom/client";
import "../styles.css";
import "./testbench.css";
import { PlaylistTestbench } from "./PlaylistTestbench";

const root = document.getElementById("root");
if (!root) throw new Error("Playlist testbench root is missing.");
createRoot(root).render(<PlaylistTestbench />);
