import packageJson from './package.json' with { type: 'json' };
import {
  defineTapMiniapp,
  packageContributionProvider,
} from '@theaiplatform/miniapp-sdk/authoring';
import { commandTargetBuilder } from '@theaiplatform/miniapp-sdk/lifecycle';

export default defineTapMiniapp({
  release: { version: packageJson.version },
  identity: {
    packageId: "tap_pkg_61164116f00d4ebc9ff9ed0ae5f536a4",
    publisherId: "publisher_550e15cb9d164bcaae203f5c16c70c4c",
    organizationId: "organization_cc7b7539f83d43c7aa131351c26de5cb",
    namespace: "model-court",
    slug: "model-court",
  },
  presentation: {
    name: "Model Court",
    description: "Structured multi-model deliberation with adversarial prosecution, jury evaluation, and blind judging.",
    categories: ['productivity', 'developer-tools'],
  },
  compatibility: { tapHost: '>=0.1.0' },
  targets: {
    desktop: {
      remoteName: "tap_model_court_desktop",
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
      kind: 'permission.catalog',
      id: 'model-court-permissions',
      apiVersion: 1,
      options: {
        actions: [
          {
            id: 'specialists.invoke',
            resource: 'specialists',
            scopes: ['workspace'],
            directActors: ['human', 'specialist'],
            delegatedActors: ['specialist'],
            autonomyCeiling: 'do',
            consent: 'reusable',
            risk: 'consequential',
          },
          {
            id: 'chat.compose',
            resource: 'chat',
            scopes: ['workspace'],
            directActors: ['human', 'specialist'],
            delegatedActors: ['specialist'],
            autonomyCeiling: 'do',
            consent: 'reusable',
            risk: 'write',
          },
          {
            id: 'channels.list',
            resource: 'channels',
            scopes: ['workspace'],
            directActors: ['human', 'specialist'],
            delegatedActors: ['specialist'],
            autonomyCeiling: 'listen',
            consent: 'reusable',
            risk: 'read',
          },
        ],
      },
    },
    {
      kind: 'ui.surface',
      id: "model-court-surface",
      apiVersion: 1,
      authorization: {
        onDemand: ['specialists.invoke', 'chat.compose', 'channels.list'],
      },
      targets: {
        desktop: { expose: './ui/desktop', runtime: 'webview' },
      },
      lifecycleScope: 'mount',
      options: {
        displayName: "Model Court",
        description: "Structured multi-model deliberation with adversarial prosecution, jury evaluation, and blind judging.",
        placement: 'workspace-left',
        scope: 'workspace',
        instancePolicy: 'per-workspace',
        persistence: 'none',
      },
    },
    {
      kind: 'miniapp',
      id: "model-court",
      apiVersion: 1,
      options: { contributionIds: ["model-court-surface", "model-court-permissions", "court-agent"] },
    },
    packageContributionProvider(),
  ],
  lifecycle: {
    checkpoint: 'none',
    lifecycleExpose: "./tap/lifecycle",
  },
});
