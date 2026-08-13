# oscarmendozacode — TAP RenderATL Contest submission

A miniapp for [The AI Platform](https://theaiplatform.app), scaffolded with
[`create-tap-miniapp`](https://www.npmjs.com/package/create-tap-miniapp) and built on
[`@theaiplatform/miniapp-sdk`](https://www.npmjs.com/package/@theaiplatform/miniapp-sdk).

**Status: scaffolded starter.** It currently ships the capability-free starter surface —
a single `ui.surface` mounted in the `workspace-left` placement that renders the
host-provided identity (package ID, contribution ID, release ID). Feature work is in
progress; this README will be updated to describe the finished miniapp.

## What it contributes

| Contribution | Kind | Detail |
| --- | --- | --- |
| `oscarmendozacode-surface` | `ui.surface` | React surface, `workspace-left` placement, workspace scope, `per-workspace` instances, no persistence |
| `oscarmendozacode` | `miniapp` | Groups the surface above |

One `desktop` target on the `webview` runtime.

## Requirements

- Node.js 20+
- pnpm — pinned to the exact version in `packageManager` (`pnpm@10.33.1`). `tap-miniapp dev`
  refuses to run without an exact pin.
- The AI Platform desktop app, an account, and at least one workspace — only needed to
  load the miniapp and run the surface tests.

## Build

From this folder:

```bash
pnpm install
pnpm build
```

`pnpm build` runs `tap-miniapp build`, which assembles the portable package into `dist/`.

## Develop

```bash
pnpm dev
```

`tap-miniapp dev` is a build/watch loop, not a dev server — there is no port. Leave it
running while you work.

To see it on screen: in The AI Platform, open Miniapps settings and link this folder's
`dist/` directory once. Subsequent successful builds refresh the linked-local package
automatically.

## Verify

```bash
pnpm typecheck              # tsc --noEmit
pnpm exec tap-miniapp check # validate the descriptor without assembling
pnpm test                   # Test Lab suite via rstest
```

`pnpm typecheck` and `tap-miniapp check` pass standalone.

**`pnpm test` cannot pass outside The AI Platform.** Both suites under `tests/e2e/` are
Test Lab e2e tests and abort with:

```
TAP_MINIAPP_TEST_SESSION_FILE is missing. Start this suite from The AI Platform Miniapp Test Lab.
```

They require a live host session, which the SDK injects via that environment variable.
Run them from the Miniapp Test Lab in the desktop app, not from a bare shell. The
initializer notes the same thing on scaffold ("Surface tests were not run; run them in
The AI Platform Test Lab").

## Environment variables

None required. `TAP_MINIAPP_TEST_SESSION_FILE` is set by the Test Lab, not by you.

No secrets, tokens, or `.env` files are committed. Anything sensitive added later will go
through `sdk.credentials` / `sdk.session` and be documented here.

## Package identity

`packageId`, `publisherId`, and `organizationId` live in `tap-miniapp.config.ts` and are
permanent identities — they stay stable once this miniapp is published or installed.
Generated artifacts (`manifest.tap.json`, `dist/`, `.tap-build/`, integrity fields) are
derived by the SDK from that config and are never hand-edited.
