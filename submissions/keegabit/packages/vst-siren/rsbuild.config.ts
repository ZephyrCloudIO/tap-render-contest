import { defineConfig } from "@rsbuild/core";
import { pluginReact } from "@rsbuild/plugin-react";

export default defineConfig({
  plugins: [pluginReact()],
  source: {
    entry: {
      index: "./web/src/testbench/main.tsx",
    },
  },
  html: {
    title: "Siren · WAM2 Testbench",
  },
  server: {
    port: 4190,
    publicDir: {
      name: "./web/public",
      copyOnBuild: false,
    },
  },
  output: {
    copy: [
      {
        from: "./web/public",
        globOptions: { ignore: ["**/reference-assets/**"] },
      },
    ],
    distPath: {
      root: "web-dist",
    },
  },
});
