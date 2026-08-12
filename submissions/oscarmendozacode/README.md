# TAP Miniapp Workspace

Each miniapp lives in its own subfolder here. This file covers what applies to all of them —
prerequisites, the build and run loop, how to verify, and the conventions every miniapp in
this workspace follows. Per-miniapp detail (what it does, its contributions, permissions, and
identity) belongs in that subfolder's own `README.md`.

```
<workspace>/
├── README.md            # this file
└── <miniapp-folder>/    # one folder per miniapp
    ├── README.md        # what this miniapp does, how to run it, its permissions
    ├── tap-miniapp.config.ts
    ├── src/
    └── tests/e2e/
```

## Prerequisites

The same for every miniapp here:

- **Node.js 20+**
- **pnpm** — each project pins an exact version via `packageManager`, and `tap-miniapp dev`
  refuses to run without one. Run pnpm through the project rather than overriding the pin.
- **[The AI Platform desktop app](https://theaiplatform.app)**

## Create a miniapp

Scaffold with the official initializer rather than hand-rolling a project:

```bash
pnpm create tap-miniapp <miniapp-folder>
```

Pass `--publisher-id` / `--organization-id` to reuse an existing publisher or organization
identity. `packageId`, `publisherId`, and `organizationId` are permanent identities, not
cosmetic names — keep them stable once a miniapp has been published or installed.

## Build

```bash
cd <miniapp-folder>
pnpm install
pnpm build
```

## Run it in TAP

```bash
cd <miniapp-folder>
pnpm dev
```

Leave that running, then link it once:

1. In TAP, open **Settings → Miniapps**
2. Add a **Local Directory** source pointing at `<miniapp-folder>/dist`
3. Open the miniapp from the workspace navigation

Link the **`dist`** directory, not the project root — the host reads the built descriptor.
TAP watches linked directories automatically, so edits to `src/` land without a relink or
reinstall. Linking is one-time per miniapp.

`pnpm dev` is a build loop, not a dev server; there is no port. Installations report as
**Refreshing**, **Active**, **Review required**, **Failed**, or **Path unavailable**.
Narrowing authority reactivates automatically; new or broader authority needs review first.

## Verify

```bash
cd <miniapp-folder>
pnpm typecheck
pnpm typecheck:tap
pnpm exec tap-miniapp check          # validates the descriptor
pnpm exec tap-miniapp-test doctor
pnpm test                            # Test Lab only — see below
```

**`pnpm test` outside TAP.** The e2e suites fail with `TAP_MINIAPP_TEST_SESSION_FILE is
missing`. This is by design, not a broken suite — miniapp e2e tests run inside the TAP
**Test Lab**, which supplies that session file. `tap-miniapp-test doctor` reporting *ready*
and `tap-miniapp-test matrix` resolving a profile are the meaningful local signals. Run the
suites from the Test Lab to execute them for real.

## Conventions

- **Least authority.** Declare only the permission actions and runtime effects the code
  actually uses, and degrade gracefully when authority is denied. Every miniapp's README
  states its permissions explicitly, including when the answer is *none*.
- **No secrets, ever.** Nothing sensitive is committed. Anything credentialled goes through
  `sdk.credentials` / `sdk.session`, and required environment variables are documented by name
  only in the relevant README.
- **Generated artifacts are not hand-edited.** `manifest.tap.json`, `dist/`, `.tap-build/`,
  `.tap-package/`, `mf-manifest.json`, and `tap.test.json` are derived from
  `tap-miniapp.config.ts` by the SDK. When a contribution is renamed, regenerate the test
  descriptor with `pnpm exec tap-miniapp-test scaffold` rather than patching it by hand — the
  profile IDs contain a derived hash.
- **Documented API surface only.** `@theaiplatform/miniapp-sdk` and its documented subpaths.
  Use the host-injected `sdk` from `@theaiplatform/miniapp-sdk/sdk`; no Tauri bindings, no
  host globals, no hand-written `postMessage`, no private `@zephyrcloudio/*` packages.
- **Feature-detect optional `sdk` namespaces** (`http`, `terminal`, `printing`,
  `notifications`, `services`, `credentials`, `vfs`, `mcp`, …) before calling them — they
  depend on host and target.
- **Theme and scale come from the host.** Call `installMiniAppAppearanceSync()` and take
  colour from SDK components and tokens rather than hard-coding it, so light and dark both
  work.
- **Build output stays out of Git.** Each project's `.gitignore` covers `dist`, `.tap-build`,
  `.tap-package`, `.turbo`, `node_modules`, and `*.tsbuildinfo`.

## Reference

- [Miniapps documentation](https://docs.theaiplatform.app/miniapps/)
- [Quickstart](https://docs.theaiplatform.app/miniapps/quickstart)
- [Manifest and targets](https://docs.theaiplatform.app/miniapps/manifest-and-targets)
- [Platform API](https://docs.theaiplatform.app/miniapps/platform-api)
- [Testing](https://docs.theaiplatform.app/miniapps/testing)
- [Troubleshooting](https://docs.theaiplatform.app/miniapps/troubleshooting)
