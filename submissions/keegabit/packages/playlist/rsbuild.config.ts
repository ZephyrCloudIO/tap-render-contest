import { defineConfig } from "@rsbuild/core";
import { pluginReact } from "@rsbuild/plugin-react";

export default defineConfig({
  plugins: [pluginReact()],
  source: { entry: { index: "./src/testbench/main.tsx" } },
  html: { title: "Gridline Playlist · Testbench" },
  server: { port: 4192 },
  output: { distPath: { root: "dist" } },
});
