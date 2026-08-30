import { defineConfig } from "@rsbuild/core";
import { pluginReact } from "@rsbuild/plugin-react";

export default defineConfig({
  plugins: [pluginReact()],
  source: { entry: { index: "./web/src/testbench/main.tsx" } },
  html: { title: "Webler · VST Testbench" },
  server: { port: 4191 },
  output: { distPath: { root: "web-dist" } },
});
