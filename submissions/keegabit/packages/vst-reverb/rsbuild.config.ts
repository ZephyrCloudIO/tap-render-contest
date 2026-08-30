import { defineConfig } from "@rsbuild/core";
import { pluginReact } from "@rsbuild/plugin-react";

export default defineConfig({
  plugins: [pluginReact()],
  source: { entry: { index: "./web/src/testbench/main.tsx" } },
  html: { title: "Gridline Reverb · WAM2 Testbench" },
  server: { port: 4191, publicDir: { name: "./web/public", copyOnBuild: false } },
  output: { copy: [{ from: "./web/public" }], distPath: { root: "web-dist" } },
});
