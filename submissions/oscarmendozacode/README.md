# Snake — TAP RenderATL Contest submission

A playable Snake game that lives in The AI Platform's left workspace panel.
Steer with the arrow keys or WASD, space to pause. Eating food grows the snake,
speeds it up, and raises the score; walls and your own tail end the run. Your
best score persists for the session.

Built with [`create-tap-miniapp`](https://www.npmjs.com/package/create-tap-miniapp)
and [`@theaiplatform/miniapp-sdk`](https://www.npmjs.com/package/@theaiplatform/miniapp-sdk).

## How it plays

| Input | Action |
| --- | --- |
| `↑` `↓` `←` `→` or `W` `A` `S` `D` | Steer |
| `Space` / `Enter` | Pause and resume |
| On-screen arrow pad | Steer without a keyboard |
| Start / Pause / Reset buttons | Run control |

Click the board once to give it keyboard focus. The board owns its own
`keydown` handler rather than listening on `window`, so the miniapp never
swallows arrow keys while you are working elsewhere in the host.

## What it contributes

| Contribution | Kind | Detail |
| --- | --- | --- |
| `oscarmendozacode-surface` | `ui.surface` | React surface, `workspace-left` placement, workspace scope, `per-workspace` instances, no persistence |
| `oscarmendozacode` | `miniapp` | Groups the surface above |

One `desktop` target on the `webview` runtime.

**Authority: none.** The game requests no permission actions, no runtime
effects, no origins, and no credential slots. It is entirely local — no
network, no storage, no host services. The only host API it touches beyond
mounting is `context.entropy`, and it degrades to `Math.random` when that is
absent.

## Layout

```
src/
├── game/
│   ├── engine.ts       # pure game logic — no React, no DOM, no host APIs
│   └── SnakeGame.tsx   # React surface built on the SDK UI kit
├── lifecycle.ts        # lifecycle plugin
└── surface.tsx         # mount / unmount entry point
tests/
├── unit/               # runs in a plain shell (rstest.config.ts)
└── e2e/                # Test Lab suites (rstest.tap.config.ts)
```

The engine is deliberately free of React and DOM so the rules — turn buffering,
collisions, growth, win state — are unit-testable without a host.

Randomness is injected rather than read from `Math.random` directly. The
surface derives its stream from `context.entropy.randomUUID()`, which Test Lab
seeds from the profile, so a mounted game replays identically under test.

## Requirements

- Node.js 20+
- pnpm — pinned to the exact version in `packageManager` (`pnpm@10.33.1`).
  `tap-miniapp dev` refuses to run without an exact pin.
- The AI Platform desktop app, an account, and at least one workspace — only
  needed to play it in the host and to run the Test Lab suites.

## Build

From this folder:

```bash
pnpm install
pnpm build
```

`pnpm build` runs `tap-miniapp build`, which assembles the portable package
into `dist/`.

## Play it in The AI Platform

```bash
pnpm dev
```

`tap-miniapp dev` is a build/watch loop, not a dev server — there is no port.
Leave it running, then in The AI Platform open Miniapps settings and link this
folder's `dist/` directory once. Later builds refresh the linked-local package
automatically. Snake appears in the left workspace panel.

## Verify

```bash
pnpm typecheck              # src + unit tests
pnpm test                   # 32 unit and render tests
pnpm exec tap-miniapp check # validate the descriptor
pnpm build
```

All four pass in a plain shell, with no host running.

`pnpm test` maps to `test:unit`, which covers the engine rules and a
server-rendered pass over the surface. The generated Test Lab suites under
`tests/e2e/` are a separate script:

```bash
pnpm run test:tap
```

**`test:tap` cannot pass outside The AI Platform.** It aborts with
`TAP_MINIAPP_TEST_SESSION_FILE is missing` because those suites need a live
host session that the SDK injects. Run them from the Miniapp Test Lab in the
desktop app.

## Environment variables

None required. `TAP_MINIAPP_TEST_SESSION_FILE` is set by the Test Lab, not by
you. No secrets, tokens, or `.env` files are committed.

## Package identity

`packageId`, `publisherId`, and `organizationId` live in `tap-miniapp.config.ts`
and are permanent identities — they stay stable once this miniapp is published
or installed. Generated artifacts (`manifest.tap.json`, `dist/`, `.tap-build/`,
integrity fields) are derived by the SDK from that config and are never
hand-edited.
