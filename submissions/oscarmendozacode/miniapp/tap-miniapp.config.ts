import packageJson from './package.json' with { type: 'json' };
import {
  defineTapMiniapp,
  packageContributionProvider,
} from '@theaiplatform/miniapp-sdk/authoring';
import { commandTargetBuilder } from '@theaiplatform/miniapp-sdk/lifecycle';

export default defineTapMiniapp({
  release: { version: packageJson.version },
  identity: {
    packageId: "tap_pkg_3cb992a0b5cc4a2791d9a3b9f694ae83",
    publisherId: "publisher_635c7cb132ae40fa9044b1b8f506679b",
    organizationId: "organization_bbac93ba627b4553a1da3c2121b6de18",
    namespace: "tic-tac-toe",
    slug: "tic-tac-toe",
  },
  presentation: {
    name: "Tic Tac Toe",
    description: "A two-player tic tac toe board for The AI Platform. Requires no permissions.",
    categories: ['media-and-entertainment'],
  },
  compatibility: { tapHost: '>=0.1.0' },
  targets: {
    desktop: {
      remoteName: "tap_tic_tac_toe_desktop",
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
      id: "tic-tac-toe-surface",
      apiVersion: 1,
      targets: {
        desktop: { expose: './ui/desktop', runtime: 'webview' },
      },
      lifecycleScope: 'mount',
      options: {
        displayName: "Tic Tac Toe",
        description: "A two-player tic tac toe board.",
        placement: 'workspace-left',
        scope: 'workspace',
        instancePolicy: 'per-workspace',
        persistence: 'none',
      },
    },
    {
      kind: 'miniapp',
      id: "tic-tac-toe",
      apiVersion: 1,
      options: { contributionIds: ["tic-tac-toe-surface"] },
    },
    packageContributionProvider(),
  ],
  lifecycle: {
    checkpoint: 'none',
    lifecycleExpose: "./tap/lifecycle",
  },
});
