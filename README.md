# TAP RenderATL Contest

A build contest from [Zephyr](https://zephyr-cloud.io): ship the best miniapp
running inside [The AI Platform](https://theaiplatform.app) (TAP).

You scaffold with [`create-tap-miniapp`](https://www.npmjs.com/package/create-tap-miniapp),
then build it with
[`@theaiplatform/miniapp-sdk`](https://www.npmjs.com/package/@theaiplatform/miniapp-sdk) —
the SDK ships the `tap-miniapp` CLI, the build integration, the UI kit, and the test
harness. Submit by opening a pull request into this repository.

---

## Table of contents

- [Eligibility and deadline](#eligibility-and-deadline)
- [How to enter](#how-to-enter)
- [Submission rules](#submission-rules)
- [What is a TAP miniapp?](#what-is-a-tap-miniapp)
- [Prerequisites](#prerequisites)
- [Quickstart](#quickstart)
- [Loading your miniapp into TAP](#loading-your-miniapp-into-tap)
- [What the initializer generates](#what-the-initializer-generates)
- [The authoring config](#the-authoring-config)
- [Using the platform API](#using-the-platform-api)
- [Declaring authority](#declaring-authority)
- [Testing](#testing)
- [Publishing with Zephyr Cloud](#publishing-with-zephyr-cloud)
- [Judging criteria](#judging-criteria)
- [Reference](#reference)
- [Getting help](#getting-help)

---

## Eligibility and deadline

| | |
| --- | --- |
| **Who can enter** | RenderATL attendees only. If you are not attending RenderATL, you are not eligible. |
| **Deadline** | Submissions are accepted until **August 13th**. Anything opened or updated after that is not judged. |
| **Check in with us in person** | You must present yourself at the **Builder Lounge** or the **Zephyr/TAP booth in the Expo hall**. A PR alone is not a complete entry. |

Come find us in person — that is also the fastest way to get help, get unstuck, or have
someone look at your miniapp before you submit.

---

## How to enter

1. **Fork this repository** to your own GitHub account.
2. **Create one folder** inside [`submissions/`](./submissions) named exactly after your
   GitHub username — for example `submissions/octocat/`.
3. **Build your miniapp** inside that folder, and only inside that folder.
4. **Open a pull request** from your fork back to `main` on this repository.
5. Fill in the PR description: what the miniapp does, how to run it, and a short demo
   (screenshot, GIF, or video link).
6. **Come see us at RenderATL** — the Builder Lounge or the Zephyr/TAP booth in the Expo
   hall — before the August 13th deadline, so we can match your PR to you.

The PR plus the in-person check-in is your entry.

## Submission rules

These are hard requirements. A PR that breaks any of them is not a valid entry.

| Rule | Detail |
| --- | --- |
| **RenderATL attendees only** | See [Eligibility and deadline](#eligibility-and-deadline). Non-attendees are not eligible. |
| **In by August 13th** | The PR must be open by the deadline, and you must have checked in at the Builder Lounge or the Zephyr/TAP booth in the Expo hall. |
| **One submission per person** | If you open more than one PR, only the most recently updated one is judged. |
| **One folder, named after you** | Your work lives at `submissions/<your-github-username>/`. The folder name must match your GitHub handle exactly, lowercase. |
| **Touch nothing else** | Your PR must not add, modify, delete, or rename any file outside `submissions/<your-github-username>/`. That includes this `README.md`, [`AGENTS.md`](./AGENTS.md), CI config, and other contenders' folders. |
| **Your own work** | Third-party dependencies are fine and encouraged. Submitting someone else's miniapp is not. |
| **It has to build** | A reviewer must be able to `pnpm install && pnpm build` inside your folder and get a loadable package. |
| **Include a README** | `submissions/<your-github-username>/README.md` explaining what it does and how to run it. |

A PR that touches files outside your own folder will be asked to rebase, or closed.
See [`AGENTS.md`](./AGENTS.md) for the same constraints written for coding agents — if you
are working with Claude Code, OpenCode, Cursor, or similar, point it at that file.

> **Note on secrets:** never commit API keys, tokens, or `.env` files. Use
> `sdk.credentials` / `sdk.session` for anything sensitive, and document required
> environment variables in your README instead of committing values.

---

## What is a TAP miniapp?

A miniapp is a **descriptor-backed package** that TAP loads over Module Federation. It is
not an iframe widget and not a whole app you host yourself. You publish a package; the
host mounts the pieces you declared.

Three ideas do most of the work:

**1. A signed descriptor (`manifest.tap.json`).** Everything the host will project is
declared statically, ahead of time. Code cannot add undeclared contributions at runtime.
You author this indirectly through a typed TypeScript config, `tap-miniapp.config.ts`; the
SDK compiles it and owns the integrity and release fields.

**2. Contributions.** A contribution is one thing your package offers the host. There are
36 kinds; the ones you will likely reach for first:

| Kind | What it gives you |
| --- | --- |
| `ui.surface` | A mounted React surface in a host placement |
| `chat.block` | A custom renderer for structured output in chat |
| `specialist` | An AI specialist with a purpose, prompt, and routing tags |
| `tool` | A callable tool exposed to specialists |
| `mcp.server` / `mcp.tool` | MCP endpoints hosted by your package |
| `workflow` / `workflow.node` | Workflow building blocks |
| `local.service` | A packaged native binary the host launches and supervises |
| `permission.catalog` | The permission actions your package defines |

Surfaces land in a `placement`: `workspace-left`, `channel-apps`, `chat-right`, `route`,
`settings`, `dialog`, or `standalone-window`.

**3. Targets and runtimes.** One package can ship several execution targets — `desktop`,
`mobile`, `node`, `quickjs`, `worker`, `workflow-host` — each exposing entry modules bound
to a runtime (`webview`, `quickjs`, `worker`, `node`, `workflow-host`). The starter gives
you one `desktop` target on `webview`, which is the right place to begin.

Read [Manifest and targets](https://docs.theaiplatform.app/miniapps/manifest-and-targets)
and [Surfaces and lifecycle](https://docs.theaiplatform.app/miniapps/surfaces-and-lifecycle)
for the full model.

---

## Prerequisites

- **Node.js 20+**
- **pnpm**, pinned to an exact version. Generated projects pin `packageManager`, and
  `tap-miniapp dev` refuses to run without an exact `pnpm@x.y.z`.
- **The AI Platform desktop app**, plus an account and at least one workspace. See
  [Loading your miniapp into TAP](#loading-your-miniapp-into-tap).
- React 19 and TypeScript knowledge. The starter is React + TS.

---

## Quickstart

```bash
pnpm create tap-miniapp my-miniapp
cd my-miniapp
pnpm dev
```

`pnpm create tap-miniapp` generates the project, installs exact dependencies, validates the
typed authoring config, and assembles a portable package into `dist/`.

`pnpm dev` builds once, then watches and rebuilds into `dist/`. Leave it running while you
work — see [Loading your miniapp into TAP](#loading-your-miniapp-into-tap) for how to get
that output on screen.

Full walkthrough: [Quickstart](https://docs.theaiplatform.app/miniapps/quickstart).

### `create-tap-miniapp` options

Identities are generated for you when omitted. Pass them explicitly to reuse an existing
package identity:

```
pnpm create tap-miniapp <directory> [options]

Identity overrides (globally unique IDs are generated when omitted):
  --package-id <id>       Reuse an existing permanent package identity
  --publisher-id <id>     Reuse an existing publisher identity
  --organization-id <id>  Reuse an existing organization identity

Deterministic overrides:
  --namespace <value>
  --slug <value>
  --display-name <value>
  --description <value>
  --remote-name <value>
  --contribution-id <value>

Automation:
  --yes             Accept generated and derived values without confirmation
  --non-interactive Never prompt; fail when a required value is missing
  --json            Emit one machine-readable result; implies non-interactive
  --no-install      Create and scaffold files without installing or validating
  --help            Show this help
```

> Keep `packageId`, `publisherId`, and `organizationId` stable once you have published or
> installed the miniapp. They are permanent identities, not cosmetic names.

### The `tap-miniapp` CLI

The SDK ships two binaries, `tap-miniapp` and `tap-miniapp-test`.

```bash
pnpm exec tap-miniapp dev            # watch + rebuild loop
pnpm exec tap-miniapp dev --once     # one build, then exit
pnpm exec tap-miniapp build          # assemble the package
pnpm exec tap-miniapp check          # validate without assembling
pnpm exec tap-miniapp publish        # publish through the configured adapter
```

`tap-miniapp dev` is a build loop, not a dev server — there is no port. It runs your
project's own `build:miniapp` script, watches the project root, debounces changes, and
writes a new generation into `tapMiniapp.output`. The host picks it up. Add `--json` for
NDJSON events (`session.started`, `cycle.started`, `cycle.completed`, …) if you want to
drive it from tooling.

It also scaffolds contributions for you:

```bash
pnpm exec tap-miniapp create specialist \
  --id query-expert \
  --purpose "Analyze query results and explain the important details."

pnpm exec tap-miniapp create chat-block \
  --id query-report \
  --specialist query-expert \
  --primitive report          # table | report | notice
```

---

## Loading your miniapp into TAP

Building a package is only half of it. This is how you get your own miniapp running inside
The AI Platform so you can see it, and so a judge can too.

### 1. Install The AI Platform and sign in

Download the desktop app from [theaiplatform.app/download](https://theaiplatform.app/download),
which detects your platform automatically. Direct links:

| Platform | Artifact | Requirement |
| --- | --- | --- |
| macOS (Apple Silicon) | [`.dmg`](https://downloads.theaiplatform.app/release-artifacts/tap/prod/macos/the-ai-platform-macos-arm64.dmg) | macOS 14 (Sonoma) or later |
| Windows (x64) | [`.msi`](https://downloads.theaiplatform.app/release-artifacts/tap/prod/windows/the-ai-platform-windows-x64.msi) | Windows 10 or later |
| Linux (x86_64) | [AppImage](https://downloads.theaiplatform.app/release-artifacts/tap/prod/linux/the-ai-platform-linux-x64.appimage) | — |

Launch it, create your account, and sign in.

### 2. Make sure you have an active workspace

**This is not optional.** Miniapp settings require a signed-in user, and the installed
miniapp registry is workspace-scoped — with no workspace open you get
_"Open a workspace to inspect installed miniapps and their UI surfaces."_ instead of your
package. First-run setup walks you through creating one; if you skipped it, create or open a
workspace before continuing.

### 3. Open Miniapps settings

Miniapps live in your **user** settings, not workspace settings. Two ways in:

- Click your **avatar**, then **Profile** or **Preferences** — either lands you in
  **User settings** — and pick **Miniapps** from the settings sidebar.
- Or, from the workspace rail, click **Apps** and choose **Manage apps**, which opens the
  same screen directly.

The screen has three tabs: **Installed**, **Discover**, and **Custom**. Your own miniapp is
a custom package, so go to **Custom**.

### 4. Add your package

Under **Add a custom package** you can install from four sources. Custom packages always
install as **Untrusted** — that is expected for a contest entry.

**Local directory** — the normal loop while developing.

1. Choose the **Local directory** source.
2. Set **Package directory** to your built output, e.g. `my-miniapp/dist`. Use **Browse**,
   or drag the folder onto the drop zone.
3. Pick an **Installation scope**: your active workspace, or **Your account**.
4. Click **Discover packages**. TAP reads `manifest.tap.json` and lists what it found.
5. Select your package and click **Install package**.

**Zephyr** — for a package you published to Zephyr Cloud.

1. Choose the **Zephyr** source.
2. Paste your deployment or dashboard link into **Zephyr URL**. TAP resolves every miniapp
   in the linked micro-frontend graph and pins the right selector itself.
3. Choose an **Update policy**: **Pinned version**, **Update on next launch**, or **OTA**.
4. Click **Install package**.

The other two sources, **npm** and **Local ZIP**, work the same way if you would rather
distribute your entry that way.

> Point at the **assembled package directory** (`tapMiniapp.output`, `dist` by default) — not
> your project root, and not `.tap-build/`. Discovery looks for `manifest.tap.json`.

### 5. Grant its permissions

A freshly installed miniapp can be visible but inert until authority is granted. Nothing
you declared is granted implicitly.

1. Go to the **Installed** tab.
2. Find your miniapp and click **Details**.
3. On the **Overview** tab, find **Package permissions**.
4. Flip **Grant all** — it reads **All granted** once every eligible action is on. You can
   also grant individually; each action toggles between **Grant to me** and
   **Granted to you**.

You should see **Package permissions updated.** If an action stays denied, its scope is not
available in your current context — open the right workspace or channel and try again.
If the rail's **Apps** menu says **Installed apps need permissions.**, this step is what it
is asking for.

A miniapp with no `permission.catalog` shows _"This package declares no permission
catalog."_ — that is correct for the capability-free starter, and nothing needs granting.

### 6. Open it from the workspace

Go back to your workspace. A `workspace-left` surface is **pinned to the workspace rail
automatically** on install, so your miniapp appears as an icon in the left rail — click it.

If you do not see it, open the rail's **Apps** menu and look under **Workspace apps**, then
pin it.

Your icon comes from the contribution's `iconAssets`, falling back to the package-level
`presentation.iconAssets`. With neither, you get a generic window glyph. Icon URLs must be
host-brokered or loopback and end in `.png` or `.svg`; a hotlinked remote icon silently
falls back to the glyph.

**Placement decides where it shows up.** The starter uses `workspace-left`, which is why
it lands in the rail:

| `placement` | Where it appears |
| --- | --- |
| `workspace-left` | Left workspace rail icon, pinned on install |
| `route` | Rail-eligible, same as above |
| `chat-right` | A tab in the conversation's right side panel |
| `channel-apps` | Channel apps / toolbar; needs a `channel` contribution scope |
| `settings` | Listed under the package's registered capabilities, with an **Open** button |
| `standalone-window` | Currently treated like a rail surface |
| `dialog` | **Not rendered.** Avoid it for a contest entry. |

### 7. Iterate

With a linked local directory, leave `pnpm dev` running. TAP watches the directory
automatically — there is no watch switch to enable and no reinstall step. Your miniapp's
**Local development** card shows the state:

| Badge | Meaning | What to do |
| --- | --- | --- |
| **Watching** | Connected to local builds, healthy | Nothing |
| **Refreshing** | Applying a changed build | Wait |
| **Review required** | The build adds or broadens authority, or runs a local service | Click **Review changes**, then **Approve candidate and reload** |
| **Refresh failed** | Build broke; the previous good one is still live | Fix the build error |
| **Path unavailable** | The directory moved or is inaccessible | Click **Locate folder…** and re-select it |

A broken build never replaces a working one. Removing permissions or narrowing authority
activates on its own; new or broader authority always waits for your review.

Stuck? Try [Troubleshooting](https://docs.theaiplatform.app/miniapps/troubleshooting) and
`pnpm exec tap-miniapp-test doctor`.

---

## What the initializer generates

```
my-miniapp/
├── package.json               # pins pnpm + SDK exactly, declares tapMiniapp.output
├── pnpm-workspace.yaml
├── tap-miniapp.config.ts      # typed authoring config — your source of truth
├── rslib.config.ts            # Rslib/Rsbuild build for the desktop target
├── tsconfig.json
├── tsconfig.tap-test.json
├── tap.test.json              # Test Lab descriptor
├── rstest.tap.config.ts
├── src/
│   ├── lifecycle.ts           # exposed at ./tap/lifecycle
│   └── surface.tsx            # exposed at ./ui/desktop
└── tests/e2e/
    ├── starter-identity.tap.ts
    └── tap-surface.smoke.tap.ts
```

Scripts on the generated `package.json`:

```json
{
  "scripts": {
    "dev": "tap-miniapp dev",
    "build:target": "rslib build",
    "build:miniapp": "tap-miniapp build",
    "build": "pnpm run build:miniapp",
    "publish": "tap-miniapp publish",
    "test": "pnpm run test:tap",
    "test:tap": "rstest run --config rstest.tap.config.ts",
    "typecheck": "tsc --noEmit",
    "typecheck:tap": "tsc --project tsconfig.tap-test.json --noEmit"
  }
}
```

The build is **Rslib / Rsbuild**, not Vite. Your project owns `build:miniapp`; the SDK does
not embed a second bundler contract.

---

## The authoring config

`tap-miniapp.config.ts` is where you declare identity, presentation, targets, and
contributions. The starter looks like this:

```ts
import packageJson from './package.json' with { type: 'json' };
import {
  defineTapMiniapp,
  packageContributionProvider,
} from '@theaiplatform/miniapp-sdk/authoring';
import { commandTargetBuilder } from '@theaiplatform/miniapp-sdk/lifecycle';

export default defineTapMiniapp({
  release: { version: packageJson.version },
  identity: {
    packageId: 'tap_pkg_…',
    publisherId: 'publisher_…',
    organizationId: 'organization_…',
    namespace: 'my-miniapp',
    slug: 'my-miniapp',
  },
  presentation: {
    name: 'My Miniapp',
    description: 'A capability-free desktop miniapp for The AI Platform.',
    categories: ['productivity'],
  },
  compatibility: { tapHost: '>=0.1.0' },
  targets: {
    desktop: {
      remoteName: 'tap_my_miniapp_desktop',
      exposes: {
        './tap/lifecycle': { source: './src/lifecycle.ts', runtime: 'webview' },
        './ui/desktop': { source: './src/surface.tsx', runtime: 'webview' },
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
      id: 'my-miniapp-surface',
      apiVersion: 1,
      targets: { desktop: { expose: './ui/desktop', runtime: 'webview' } },
      lifecycleScope: 'mount',
      options: {
        displayName: 'My Miniapp',
        description: 'A capability-free desktop miniapp.',
        placement: 'workspace-left',
        scope: 'workspace',
        instancePolicy: 'per-workspace',
        persistence: 'none',
      },
    },
    {
      kind: 'miniapp',
      id: 'my-miniapp',
      apiVersion: 1,
      options: { contributionIds: ['my-miniapp-surface'] },
    },
    packageContributionProvider(),
  ],
  lifecycle: { checkpoint: 'none', lifecycleExpose: './tap/lifecycle' },
});
```

You do not write integrity hashes, release IDs, target locks, `compatibility.tapSdk`, or
the content digest — the SDK derives them at build time. Source descriptors carry `pending`
sentinels; published descriptors carry final values.

`presentation.categories` accepts up to three from a closed taxonomy: `productivity`,
`developer-tools`, `creativity`, `communication`, `data-and-analytics`, `business`,
`education`, `media-and-entertainment`, `utilities`, `other`.

Contribution IDs match `^[A-Za-z0-9_-]+$`. Dots are not valid separators.

---

## Using the platform API

Import the host-injected `sdk`. Do not import Tauri bindings, construct a transport, read
host globals, or post hand-written messages to the parent frame.

```ts
import { sdk } from '@theaiplatform/miniapp-sdk/sdk';
```

Always-present namespaces: `channels`, `projects`, `workflows`, `navigation`,
`authorization`, `chat`, `storage`, `session`, `presence`.

Optional namespaces — **feature-detect before use**, they depend on host and target:
`http`, `credentials`, `printing`, `terminal`, `services`, `notifications`, `tasks`,
`auth`, `vfs`, `specialist`, `mcp`, `codeIntel`, `trr`, `workspace`.

```ts
if (sdk.notifications) {
  await sdk.notifications.show({ title: 'Done', body: 'Export finished.' });
}
```

### Surfaces

A `ui.surface` expose default-exports a mount function. The host hands you a context:

```ts
import type {
  TapFederatedSurfaceMount,
  TapFederatedSurfaceMountContext,
} from '@theaiplatform/miniapp-sdk/surface';
import { resolvePackageAssetUrl } from '@theaiplatform/miniapp-sdk/surface';
```

`TapFederatedSurfaceMountContext` carries `packageId`, `releaseId`, `installationId`,
`contributionId`, `instanceId`, `hostOrigin`, `packageAssetBaseUrl`, optional `userId` /
`workspaceId` / `channelId` / `conversationId`, plus `events` (publish/subscribe),
`entropy.randomUUID()`, `hostAuthority`, and `owner`. Return a
`TapFederatedSurfaceMount` with an `unmount()`. Use `resolvePackageAssetUrl(context, path)`
for bundled assets rather than hardcoding URLs.

### UI and theming

The SDK ships a component library and appearance sync, so your miniapp looks native:

```tsx
import { Alert, Button, Card, H1, Textarea } from '@theaiplatform/miniapp-sdk/ui';
import { installMiniAppAppearanceSync } from '@theaiplatform/miniapp-sdk/web';
import '@theaiplatform/miniapp-sdk/ui/styles.css';
```

`installMiniAppAppearanceSync()` keeps theme (`light` / `dark`) and UI scale in step with
the host. There is also `@theaiplatform/miniapp-sdk/ui/markdown` and
`@theaiplatform/miniapp-sdk/ui/wasm` for Rust/wasm-bindgen surfaces.

### Entry points at a glance

| Import | Use |
| --- | --- |
| `@theaiplatform/miniapp-sdk` | Re-exports `config`, `mcp`, `sdk` |
| `.../sdk` | The host-injected `sdk` object |
| `.../surface` | Surface mount contract and asset URL resolution |
| `.../ui`, `.../ui/markdown`, `.../ui/wasm` | Component library |
| `.../web` | Theme, UI scale, `getPlatform()`, editor integration |
| `.../authoring` | `defineTapMiniapp`, contribution providers |
| `.../lifecycle` | `commandTargetBuilder`, build/check/publish programmatically |
| `.../rspack` | `tapLib`, `pluginTap`, package assembly and verification |
| `.../config` | `defineApp`, UI entrypoint and tool types |
| `.../mcp` | `defineMcpServer` |
| `.../testing/rstest`, `.../testing/rstest-config` | Test Lab harness |

Full API: [Platform API](https://docs.theaiplatform.app/miniapps/platform-api) ·
[SDK reference](https://docs.theaiplatform.app/miniapps/reference/sdk)

---

## Declaring authority

TAP is capability-gated. Every contribution can declare an `authorization` binding:

```jsonc
{
  "allOf":    [/* actions required for the host to project this contribution at all */],
  "onDemand": [/* actions the mounted surface may request at point of use */],
  "effects":  [{ "kind": "external-network", "resources": ["https://api.example.com"] }]
}
```

Declarations are **not grants**. Every call still evaluates current host policy. Check
before acting when the outcome matters:

```ts
const { allowed } = await sdk.authorization.check({
  actionId: 'example.export',
  autonomy: 'do', // 'listen' | 'plan' | 'do'
});
```

Effect kinds the host recognizes, and what needs them:

| Effect kind | Triggered by |
| --- | --- |
| `storage` | `sdk.storage.*` |
| `credentials` | `sdk.session.*`, credentialled HTTP |
| `presence` | `sdk.presence.*` |
| `external-network` | `sdk.http` requests, WebSockets |
| `embedded-frame` | Native embedded browser views |
| `physical-output` | `sdk.printing.*` |
| `terminal`, `filesystem-mount` | `sdk.terminal.v1.open` |
| `user-notification` | `sdk.notifications.show` |
| `local-service` | `sdk.services.v1.*` |
| `host-api` | Platform action catalog calls |

If your package defines its own actions, declare them in a `permission.catalog`
contribution. Each action needs `id`, `resource`, `scopes`, `directActors`,
`delegatedActors`, `autonomyCeiling`, `consent`, and `risk`:

```jsonc
{
  "id": "example.export",
  "resource": "export",
  "scopes": ["workspace"],
  "directActors": ["human"],
  "delegatedActors": ["specialist"],
  "autonomyCeiling": "do",
  "consent": "reusable",
  "risk": "consequential"
}
```

Closed enums: `ActorKind` `human | specialist` · `AutonomyLevel` `listen | plan | do` ·
`ConsentPolicy` `none | once | channel | reusable | fresh-decision` · `PermissionRisk`
`read | write | consequential | financial` · `ContributionScope`
`user | workspace | channel | conversation | project | resource`.

**Ask for the least authority you need.** Narrow, well-justified permissions read better to
judges than a package that requests everything.

---

## Testing

Miniapp end-to-end tests run inside the TAP **Test Lab**, driven by Rstest. The starter
wires this up for you.

```bash
pnpm test                            # rstest run --config rstest.tap.config.ts
pnpm exec tap-miniapp-test list      # enumerate tests
pnpm exec tap-miniapp-test matrix    # show the profile matrix
pnpm exec tap-miniapp-test doctor    # diagnose the test setup
pnpm exec tap-miniapp-test scaffold --check
```

`tap.test.json` declares profiles and a matrix. Profiles can deny authority so you can
prove your miniapp degrades gracefully — `permissionScenario` accepts `default`,
`all-denied`, `read-only`, `http-denied`, or `deny:<action-id>`. Capabilities are named
`action:<permission-action-id>` and `effect:<effect-kind>:<resource>`.

```ts
import { expect, test } from '@theaiplatform/miniapp-sdk/testing/rstest';
```

Details: [Testing](https://docs.theaiplatform.app/miniapps/testing)

---

## Publishing with Zephyr Cloud

Linking a local `dist/` directory is enough to enter the contest. If you want a real
release with live updates, publish through Zephyr Cloud.

Install the first-party publisher adapter and set the `publisher` field on your authoring
config:

```ts
import { zephyrPublisher } from '@zephyrcloudio/miniapp-zephyr-publisher';

export default defineTapMiniapp({
  // …
  publisher: zephyrPublisher({
    coordinates: {
      organization: 'my-org',
      project: 'my-project',
      application: 'my-miniapp',
    },
  }),
});
```

```bash
pnpm exec tap-miniapp publish
```

The adapter validates your Zephyr Cloud coordinates before authenticating, maps one verified
package to one TAP release envelope, and publishes every declared target. **It requires a
clean Git worktree by default.**

Zephyr Cloud docs: [docs.zephyr-cloud.io](https://docs.zephyr-cloud.io) ·
TAP side: [Deploy and live update](https://docs.theaiplatform.app/miniapps/deploy-and-live-update)

---

## Judging criteria

Entries are reviewed by the Zephyr team. Roughly equal weight across:

- **Usefulness** — does it solve a real problem for someone using TAP?
- **Platform fit** — does it use contributions, surfaces, specialists, and the platform API
  the way the model intends, rather than fighting it?
- **Craft** — UI quality, theme and scale handling, empty and error states, performance.
- **Authority hygiene** — least privilege, honest permission declarations, graceful
  degradation when authority is denied.
- **Reliability** — it builds clean, it has tests, it does not fall over.
- **Documentation** — a reviewer can understand and run it from your README.

Ambition is welcome, but a small miniapp that is finished and polished beats a large one
that is half-wired.

---

## Reference

**The AI Platform**

- [Miniapps documentation](https://docs.theaiplatform.app/miniapps/)
- [Quickstart](https://docs.theaiplatform.app/miniapps/quickstart)
- [Example miniapps](https://docs.theaiplatform.app/miniapps/examples/)
- [Manifest and targets](https://docs.theaiplatform.app/miniapps/manifest-and-targets)
- [Surfaces and lifecycle](https://docs.theaiplatform.app/miniapps/surfaces-and-lifecycle)
- [Platform API](https://docs.theaiplatform.app/miniapps/platform-api)
- [Web integration](https://docs.theaiplatform.app/miniapps/web-integration)
- [Headless targets](https://docs.theaiplatform.app/miniapps/headless-targets)
- [Build and Module Federation](https://docs.theaiplatform.app/miniapps/build-and-module-federation)
- [Local services](https://docs.theaiplatform.app/miniapps/local-services)
- [Deploy and live update](https://docs.theaiplatform.app/miniapps/deploy-and-live-update)
- [Testing](https://docs.theaiplatform.app/miniapps/testing)
- [Troubleshooting](https://docs.theaiplatform.app/miniapps/troubleshooting)
- [Upgrading](https://docs.theaiplatform.app/miniapps/upgrading)
- API reference: [sdk](https://docs.theaiplatform.app/miniapps/reference/sdk) ·
  [web](https://docs.theaiplatform.app/miniapps/reference/web) ·
  [ui](https://docs.theaiplatform.app/miniapps/reference/ui) ·
  [surface](https://docs.theaiplatform.app/miniapps/reference/surface) ·
  [config](https://docs.theaiplatform.app/miniapps/reference/config) ·
  [authoring](https://docs.theaiplatform.app/miniapps/reference/authoring) ·
  [lifecycle](https://docs.theaiplatform.app/miniapps/reference/lifecycle) ·
  [rspack](https://docs.theaiplatform.app/miniapps/reference/rspack) ·
  [config-schema](https://docs.theaiplatform.app/miniapps/reference/config-schema)
- Machine-readable docs: [`llms.txt`](https://docs.theaiplatform.app/llms.txt) ·
  [`llms-full.txt`](https://docs.theaiplatform.app/llms-full.txt)

**Zephyr Cloud**

- [zephyr-cloud.io](https://zephyr-cloud.io)
- [docs.zephyr-cloud.io](https://docs.zephyr-cloud.io)

**Packages**

- [`create-tap-miniapp`](https://www.npmjs.com/package/create-tap-miniapp) — the initializer
- [`@theaiplatform/miniapp-sdk`](https://www.npmjs.com/package/@theaiplatform/miniapp-sdk) —
  SDK, `tap-miniapp` and `tap-miniapp-test` CLIs, UI kit, manifest schema

The initializer and the SDK release in lockstep on the same exact version, and the
initializer exact-pins the SDK. Upgrade both together.

The Miniapp SDK is distributed under the
[The AI Platform Miniapp SDK Proprietary License Agreement](https://unpkg.com/@theaiplatform/miniapp-sdk@latest/LICENSE.md);
see also its
[third-party notices](https://unpkg.com/@theaiplatform/miniapp-sdk@latest/THIRD_PARTY_NOTICES.md).

---

## Getting help

- Stuck on the platform or the SDK? Start with
  [Troubleshooting](https://docs.theaiplatform.app/miniapps/troubleshooting), then
  `pnpm exec tap-miniapp-test doctor`.
- Stuck on the contest rules or your PR? Open an issue on this repository.

Good luck. Build something worth rendering.
