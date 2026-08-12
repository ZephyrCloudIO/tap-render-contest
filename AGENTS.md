# AGENTS.md

Instructions for coding agents working in this repository.

This repository hosts the **TAP RenderATL Contest** from Zephyr. Contenders build a
miniapp for The AI Platform (TAP) and submit it as a pull request. If you are an agent
helping a contender, the rules below are **hard constraints**, not suggestions. Violating
them invalidates the submission.

---

## 1. Scope of work — the only rule that really matters

You may create, modify, and delete files **only** inside:

```
submissions/<github-username>/
```

where `<github-username>` is the contender's own GitHub username, lowercase, matching their
handle exactly.

**Everything else in this repository is off limits.** Do not touch, and do not stage:

- `README.md`
- `AGENTS.md` (this file)
- `submissions/.gitkeep`
- Any other contender's folder under `submissions/`
- `.github/` — workflows, issue templates, CODEOWNERS, anything
- Any repository-root config: `.gitignore`, `.editorconfig`, `LICENSE`, lockfiles,
  `package.json`, `pnpm-workspace.yaml`, or similar
- Any file you did not create inside the contender's own submission folder

If a task appears to require changing a file outside the submission folder, **stop and tell
the user.** Do not do it. Do not do it "temporarily". Do not do it and revert it later.

### Before you commit

Verify the change set touches nothing outside the submission folder:

```bash
git status --porcelain
git diff --stat HEAD
```

Every path must begin with `submissions/<github-username>/`. If any path does not, unstage
it and fix the working tree before committing.

---

## 2. One submission per person

- Exactly **one** folder per contender, and exactly **one** pull request.
- Do not create additional submission folders under any name.
- Do not modify or "improve" another contender's submission for any reason, including
  fixing an obvious bug in their code.
- If more than one PR exists from the same person, only the most recently updated one is
  judged.

---

## 3. Repository layout you must respect

```
.
├── AGENTS.md          # do not modify
├── README.md          # do not modify
└── submissions/
    ├── .gitkeep       # do not modify or delete
    └── <username>/    # the only place you may write
```

Inside the submission folder, the layout is the contender's own. A submission must include:

- A working miniapp project (see §4)
- `README.md` — what it does, how to build it, how to run it, and any required environment
  variables

---

## 4. Building the miniapp

Scaffold with the official initializer rather than hand-rolling a project:

```bash
cd submissions/<github-username>
pnpm create tap-miniapp <project-name>
```

Then follow the toolchain as documented:

```bash
pnpm dev                      # tap-miniapp dev — watch and rebuild
pnpm build                    # assemble the package into dist/
pnpm test                     # Test Lab suite via rstest
pnpm typecheck
pnpm exec tap-miniapp check   # validate the descriptor
```

Technical rules:

- **Node.js 20+.** `packageManager` must stay pinned to an exact `pnpm@x.y.z`;
  `tap-miniapp dev` fails otherwise.
- Import the SDK from `@theaiplatform/miniapp-sdk` and its documented subpaths only.
- Use the host-injected `sdk` from `@theaiplatform/miniapp-sdk/sdk`. **Never** import Tauri
  bindings, construct a host transport, read host globals, or `postMessage` hand-written
  payloads to the parent frame.
- Do **not** use `@zephyrcloudio/app-sdk` or other `@zephyrcloudio/*` internal packages.
  They are private and not part of the public authoring surface. The one exception is
  `@zephyrcloudio/miniapp-zephyr-publisher`, if the contender chooses to publish via Zephyr
  Cloud.
- Feature-detect optional `sdk` namespaces (`http`, `terminal`, `printing`, `notifications`,
  `services`, `credentials`, `vfs`, `mcp`, …) before calling them.
- Do not hand-edit generated artifacts: `manifest.tap.json`, `dist/`, `.tap-build/`,
  `.tap-package/`, `mf-manifest.json`, `tap.package.lock.json`, or any integrity/digest
  field. Author `tap-miniapp.config.ts` and let the SDK derive them.
- Keep build output out of Git. Ensure the project's `.gitignore` covers `dist`,
  `.tap-build`, `.tap-package`, `node_modules`, and `*.tsbuildinfo`. The initializer sets
  this up.
- Declare **least authority**. Only request permission actions and runtime effects the
  miniapp actually uses, and make sure it degrades gracefully when authority is denied.

---

## 5. Security

- **Never commit secrets.** No API keys, tokens, credentials, `.env` files, or private
  certificates. Use `sdk.credentials` and `sdk.session`, and document required variables in
  the submission README instead.
- Do not add install hooks, postinstall scripts, or obfuscated code.
- Do not exfiltrate data from the host or the reviewer's machine.

---

## 6. Git and pull request hygiene

- Work on a branch in the contender's **fork**. Open the PR against `main` on the upstream
  repository.
- Never force-push over shared history, and never rewrite commits that are not yours.
- Do not merge, rebase onto, or modify other branches.
- Commit messages: short, imperative, describing the change.
- The PR description must state what the miniapp does, how to run it, and include a demo
  (screenshot, GIF, or video link).
- If CI flags files changed outside the submission folder, fix the branch. Do not disable,
  edit, or work around CI.

---

## 7. Verification checklist

Run through this before declaring the work done:

- [ ] `git status --porcelain` shows only paths under `submissions/<github-username>/`
- [ ] Exactly one submission folder exists for this contender
- [ ] `pnpm install && pnpm build` succeeds from a clean checkout of the folder
- [ ] `pnpm typecheck` passes
- [ ] `pnpm test` passes, or the README explains precisely why a test is skipped
- [ ] `pnpm exec tap-miniapp check` passes
- [ ] No secrets, `.env` files, `dist/`, or `node_modules/` committed
- [ ] Declared permissions match what the code actually uses
- [ ] `submissions/<github-username>/README.md` explains what it is and how to run it

---

## 8. Reference

- Contest rules: [`README.md`](./README.md)
- Miniapps documentation: <https://docs.theaiplatform.app/miniapps/>
- Quickstart: <https://docs.theaiplatform.app/miniapps/quickstart>
- Manifest and targets: <https://docs.theaiplatform.app/miniapps/manifest-and-targets>
- Platform API: <https://docs.theaiplatform.app/miniapps/platform-api>
- Testing: <https://docs.theaiplatform.app/miniapps/testing>
- Troubleshooting: <https://docs.theaiplatform.app/miniapps/troubleshooting>
- Machine-readable docs: <https://docs.theaiplatform.app/llms-full.txt>
- Zephyr Cloud: <https://zephyr-cloud.io> · <https://docs.zephyr-cloud.io>

When the documentation and this file disagree on TAP specifics, prefer the documentation and
flag the discrepancy to the user. When the documentation and this file disagree on **contest
rules**, this file wins.
