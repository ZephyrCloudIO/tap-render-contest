import { defineConfig } from "@rslib/core";
import { tapLifecycleTarget } from "@theaiplatform/miniapp-sdk/rspack";

const quickjs = tapLifecycleTarget();
quickjs.output = {
  ...quickjs.output,
  sourceMap: false,
  minify: true,
};

export default defineConfig({ lib: [quickjs] });
