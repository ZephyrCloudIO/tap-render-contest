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

`pnpm test` does **not** pass outside TAP, on a fresh scaffold or otherwise — see
[Known gaps and workarounds](#known-gaps-and-workarounds) below. `pnpm exec tap-miniapp check`
plus `tap-miniapp-test doctor` are the meaningful local signals.

## Known gaps and workarounds

Things that cost time on the way to a working miniapp, where the tooling's behaviour and the
documentation don't line up. Verified against `@theaiplatform/miniapp-sdk` **0.7.0** — check
whether they still apply before trusting a workaround.

### 1. `pnpm test` fails on a fresh scaffold, and that is expected

Straight after `pnpm create tap-miniapp`, before a line of your own code exists, `pnpm test`
fails both starter tests with:

```
TAP_MINIAPP_TEST_SESSION_FILE is missing. Start this suite from The AI Platform Miniapp Test Lab.
```

Nothing is broken. Miniapp e2e tests run inside the TAP **Test Lab**, which injects that
session file; there is no way to satisfy it from a plain terminal. The contest checklist asks
that "`pnpm test` passes, or the README explains precisely why a test is skipped", which reads
as though a local pass is achievable — it isn't.

**What to do instead.** Treat these as the local signals, and run the suite from the Test Lab
for a real pass:

```bash
pnpm exec tap-miniapp check          # descriptor validates
pnpm exec tap-miniapp-test doctor    # "ready for <version>"
pnpm exec tap-miniapp-test matrix    # profile resolves to your surface + target
pnpm typecheck && pnpm typecheck:tap # tests at least compile
```

### 2. Renaming a contribution silently breaks the test descriptor

This is the big one. `tap.test.json` is **generated**, and its profile IDs embed a hash
derived from the contribution ID and target — `<surface-id>-<target>-<hash>`. The generated
e2e tests then hardcode both the surface ID *and* that hash. Rename a contribution in
`tap-miniapp.config.ts` and all of it goes stale, pointing at a surface that no longer exists.

Two things make it easy to miss:

- `tap-miniapp-test scaffold --check` reports `preserved`, **not** drift. It does not detect
  the mismatch.
- `tap-miniapp-test scaffold` also refuses to overwrite an existing descriptor, so simply
  re-running it changes nothing.

**Workaround** — delete the descriptor so scaffold regenerates it, then diff to confirm only
the IDs moved:

```bash
cp tap.test.json /tmp/tap.test.json.bak
rm tap.test.json
pnpm exec tap-miniapp-test scaffold          # recreates it with the new IDs
pnpm exec tap-miniapp-test matrix            # note the new profile ID
diff /tmp/tap.test.json.bak tap.test.json    # everything else should be unchanged
```

Then update the hardcoded IDs in `tests/e2e/*.tap.ts` to the new profile ID from `matrix`.

Two traps inside that step:

- The generated smoke test writes its surface/target pair as a **literal** `\u0000` escape
  (`"<surface>\u0000<target>"`). Editors and tools that normalise escape sequences will fail
  to match it; `sed` on the raw bytes works.
- Starter tests that assert on the scaffold's own identity card (e.g. `starter-identity.tap.ts`
  checking `getByTestId('starter-surface')`) become meaningless once you replace the starter
  surface. Rewrite them against your own UI rather than patching the IDs.

Relatedly: `tap.test.json` is not on the "do not hand-edit generated artifacts" list in the
contest's `AGENTS.md`, even though it is generated. Treat it as generated.

### 3. The initializer's `.gitignore` is incomplete

The generated `.gitignore` covers only:

```
.tap-build
dist
node_modules
*.tsbuildinfo
```

Missing `.tap-package`, which the contest rules expect to be ignored, and `.turbo`, which the
build creates. Neither shows up in `git status` if it happens to be empty, so this can sit
unnoticed until something lands in one of them.

**Workaround** — add both up front:

```
.tap-build
.tap-package
.turbo
dist
node_modules
*.tsbuildinfo
```

### 4. The documented starter config and the real one differ

The contest README's example `tap-miniapp.config.ts` shows a `presentation.categories` entry,
but the generated config has no `categories` key at all. It is a valid optional field — up to
three values from a closed taxonomy (`productivity`, `developer-tools`, `creativity`,
`communication`, `data-and-analytics`, `business`, `education`, `media-and-entertainment`,
`utilities`, `other`) — you just have to add it yourself:

```ts
presentation: {
  name: 'My Miniapp',
  description: '…',
  categories: ['utilities'],
},
```

Also undocumented in the testing section: `tap-miniapp-test` has a `migrate` subcommand
(`--dry-run` supported) alongside `doctor`, `list`, `matrix`, and `scaffold`.

### 5. Styling: the shipped CSS is precompiled

`@theaiplatform/miniapp-sdk/ui/styles.css` is a **precompiled** bundle. Arbitrary Tailwind
utility classes are not guaranteed to be present in it, so a class like `grid-cols-3` may
simply do nothing. Either use `@theaiplatform/miniapp-sdk/ui/tailwind.css` with your own
Tailwind v4 build, or keep layout in inline styles and let SDK components carry the visual
identity. Take colour from components and tokens rather than hard-coding it, so
`installMiniAppAppearanceSync()` can drive light and dark.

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
