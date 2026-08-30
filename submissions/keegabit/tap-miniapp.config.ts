import packageJson from "./package.json" with { type: "json" };
import tapContributions from "./tap-contributions.json" with { type: "json" };
import {
  defineTapMiniapp,
  packageContributionProvider,
} from "@theaiplatform/miniapp-sdk/authoring";
import { commandTargetBuilder } from "@theaiplatform/miniapp-sdk/lifecycle";

export default defineTapMiniapp({
  versionLabel: packageJson.version,
  presentation: {
    name: "Gridline DAW",
    slug: "gridline-daw",
    description:
      "An FL-style pattern DAW with instruments, effects, sequencing, mixer routing, and TAP agent tools.",
    categories: ["creativity", "media-and-entertainment"],
  },
  compatibility: { tapHost: ">=2.5.5" },
  targets: {
    desktop: {
      remoteName: "gridline_daw",
      exposes: {
        "./tap/lifecycle": { source: "./src/lifecycle.ts", runtime: "webview" },
        "./ui/desktop": { source: "./src/surface.tsx", runtime: "webview" },
      },
      builder: commandTargetBuilder({
        id: "rslib-desktop",
        command: "node",
        args: ["./node_modules/@rslib/core/bin/rslib.js", "build"],
      }),
    },
    quickjs: {
      remoteName: "gridline_daw_quickjs",
      exposes: {
        "./mcp/gridline-tools": { source: "./src/mcp-entry.ts", runtime: "quickjs" },
      },
      builder: commandTargetBuilder({
        id: "rslib-quickjs",
        command: "node",
        args: [
          "./node_modules/@rslib/core/bin/rslib.js",
          "build",
          "--config",
          "rslib.quickjs.config.ts",
        ],
      }),
    },
  },
  contributions: [
    {
      kind: "ui.surface",
      id: "gridline-daw",
      apiVersion: 1,
      targets: {
        desktop: { expose: "./ui/desktop", runtime: "webview" },
      },
      lifecycleScope: "mount",
      authorization: {
        allOf: ["gridline.view"],
        onDemand: ["channels.read"],
        effects: [{ kind: "storage", resources: ["gridline-projects"] }],
      },
      options: {
        displayName: "Gridline DAW",
        description: "Create drum loops, melodies, and compact multitrack songs.",
        placement: "workspace-left",
        scope: "workspace",
        instancePolicy: "per-workspace",
        persistence: "retained",
      },
    },
    ...tapContributions,
    packageContributionProvider(),
    {
      kind: "miniapp",
      id: "gridline-daw-app",
      apiVersion: 1,
      options: {
        contributionIds: [
          "gridline-daw",
          "gridline-tools",
          "gridline-get-project",
          "gridline-edit-project",
          "gridline-import-midi",
          "gridline-export-midi",
          "gridline-get-action-log",
        ],
      },
    },
  ],
  runtimePolicy: {
    checkpoint: "none",
    lifecycleExpose: "./tap/lifecycle",
  },
});
