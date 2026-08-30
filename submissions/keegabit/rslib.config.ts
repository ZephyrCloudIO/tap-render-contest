import { createRequire } from "node:module";
import { dirname } from "node:path";
import type { RsbuildPlugin } from "@rsbuild/core";
import { pluginReact } from "@rsbuild/plugin-react";
import { defineConfig } from "@rslib/core";
import { tapLifecycleTarget } from "@theaiplatform/miniapp-sdk/rspack";

const require = createRequire(import.meta.url);
const reactPackageRoot = dirname(require.resolve("react/package.json"));
const reactDomPackageRoot = dirname(require.resolve("react-dom/package.json"));

const singleReactRuntimePlugin: RsbuildPlugin = {
  name: "gridline-daw:single-react-runtime",
  setup(api) {
    api.modifyBundlerChain((chain) => {
      chain.resolve.alias.set("react", reactPackageRoot).set("react-dom", reactDomPackageRoot);
    });
  },
};

const desktop = tapLifecycleTarget();
desktop.output = {
  ...desktop.output,
  // TAP evaluates remoteEntry.mjs from a blob URL, so Rspack's automatic path
  // loses the versioned package directory. The generated tap.surface.html is
  // at the package root; package-relative target URLs resolve correctly there.
  assetPrefix: "./",
  sourceMap: false,
  minify: true,
};
desktop.plugins = [...(desktop.plugins ?? []), singleReactRuntimePlugin];

export default defineConfig({ plugins: [pluginReact()], lib: [desktop] });
