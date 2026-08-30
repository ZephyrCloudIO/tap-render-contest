import { defineConfig } from "@rsbuild/core";
import { pluginReact } from "@rsbuild/plugin-react";

export default defineConfig({
  plugins: [pluginReact()],
  source: {
    entry: {
      index: "./src/testbench/main.tsx",
    },
  },
  html: {
    title: "Gridline Piano Roll · Testbench",
  },
  server: {
    port: 4191,
  },
  output: {
    distPath: {
      root: "dist",
    },
  },
});
