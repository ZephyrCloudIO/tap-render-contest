import packageJson from './package.json' with { type: 'json' };
import {
  defineTapMiniapp,
  packageContributionProvider,
} from '@theaiplatform/miniapp-sdk/authoring';
import { commandTargetBuilder } from '@theaiplatform/miniapp-sdk/lifecycle';

export default defineTapMiniapp({
  release: { version: packageJson.version },
  identity: {
    packageId: "tap_pkg_fc0a0488b8d74f14b4df71640b5e5829",
    publisherId: "publisher_a802ba1c640945fba678bff7a05ce30f",
    organizationId: "organization_90cdec9944364e04adb7ee005a9e7b50",
    namespace: "oscarmendozacode",
    slug: "snake",
  },
  presentation: {
    name: "Snake",
    description: "A keyboard-driven Snake game that runs entirely inside the workspace panel.",
  },
  compatibility: { tapHost: '>=0.1.0' },
  targets: {
    desktop: {
      remoteName: "tap_oscarmendozacode_desktop",
      exposes: {
        './tap/lifecycle': {
          source: './src/lifecycle.ts',
          runtime: 'webview',
        },
        './ui/desktop': {
          source: './src/surface.tsx',
          runtime: 'webview',
        },
      },
      builder: commandTargetBuilder({
        id: 'rslib',
        command: 'pnpm',
        args: ['run', 'build:target'],
      }),
    },
  },
  contributions: [
    {
      kind: 'ui.surface',
      id: "oscarmendozacode-surface",
      apiVersion: 1,
      targets: {
        desktop: { expose: './ui/desktop', runtime: 'webview' },
      },
      lifecycleScope: 'mount',
      options: {
        displayName: "Snake",
        description: "A keyboard-driven Snake game that runs entirely inside the workspace panel.",
        placement: 'workspace-left',
        scope: 'workspace',
        instancePolicy: 'per-workspace',
        persistence: 'none',
      },
    },
    {
      kind: 'miniapp',
      id: "oscarmendozacode",
      apiVersion: 1,
      options: { contributionIds: ["oscarmendozacode-surface"] },
    },
    packageContributionProvider(),
  ],
  lifecycle: {
    checkpoint: 'none',
    lifecycleExpose: "./tap/lifecycle",
  },
});
