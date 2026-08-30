# Gridline DAW

Gridline is a browser-native pattern DAW for The AI Platform. It includes a channel rack, piano roll, playlist, mixer routing, instruments, WAM2 effects, MIDI import/export, offline audio rendering, persistent project storage, and package-owned music specialists and MCP tools.

## Build and validate

Requirements: Node.js 20 or newer and Corepack/pnpm.

```bash
pnpm install
pnpm typecheck
pnpm typecheck:tap
pnpm exec tap-miniapp-test scaffold --check
pnpm exec tap-miniapp-test doctor
pnpm exec tap-miniapp check
pnpm build
```

The assembled miniapp is written to `dist/`. Link or load that directory in The AI Platform.

No environment variables or external services are required for the local build. Gridline bundles its WAM2 plugins, transport sequencer, sampler, drum player, and playlist player into a same-origin AudioWorklet asset during development and production builds. This keeps audio compatible with TAP's Content Security Policy without granting `blob:` script execution.

## Develop

Run `pnpm dev`, then link `dist/` once from Miniapps settings in The AI Platform. Successful rebuilds refresh the linked-local package.
