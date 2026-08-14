# ⚖️ Model Court

**Don't trust one model. Put the answer on trial.**

Model Court is a TAP-native miniapp that turns an AI question into a structured deliberation. Instead of trusting one unchallenged response, multiple AI roles propose, attack, defend, evaluate, and judge the answer before the human makes the final decision.

**Council proposes → Prosecutor attacks → Defender responds → Jury advises → Judge reasons → Human decides.**

## How It Works

### 1. Council
Independent Counsel receive the original question without seeing one another's initial briefs.

### 2. Prosecutor
The Prosecutor attacks the strongest assumptions, contradictions, unsupported claims, and shared blind spots.

### 3. Defender
The Defender responds fairly.
It may:
- concede valid criticism
- identify prosecutorial overreach
- repair arguments where justified
- explain what remains standing

It should not blindly defend indefensible claims.

### 4. Jury
Jury diversity is perspective diversity rather than simply model diversity.
Balanced mode includes:
- Engineer
- Risk Officer
- End User

You can also use Startup, Chaos, and Custom modes depending on the context of the question.

### 5. Judge
The blind Judge sees the deliberative record and produces an independent judgment.
The Judge can:
- rank arguments
- consider the Jury
- disagree with the Jury
- preserve dissent
- state remaining uncertainty

### 6. Reveal
Only after deliberation are Counsel/model identities revealed.
Where applicable, Model Court uses TAP's `completionEvent.modelUsed` as runtime truth.

### 7. Human authority
The human retains final authority.
Model Court can prepare/file a verdict through TAP's composer, but does not silently send a decision on the user's behalf.

## Why The AI Platform?

Model Court is not simply a standalone chatbot UI. It uses TAP-native infrastructure:

- workspace-left miniapp surface
- packaged TAP specialist
- workspace channel resolution
- specialist/model invocation
- model routing
- host-native authorization
- TAP chat composer integration

*“TAP provides the courtroom infrastructure. Model Court provides the procedure.”*

## Permissions

Model Court declares the least authority necessary to operate its deliberative pipeline:

- `channels.list` (autonomy: `listen`) — Resolves the active workspace channel to properly route specialist invocations without hardcoding.
- `specialists.invoke` (autonomy: `do`) — Summons the packaged courtroom specialist agent to perform the LLM turns for each legal role.
- `chat.compose` (autonomy: `do`) — Prepares the final written verdict in the human user's chat composer, allowing them to review and file it.

## Build

```bash
cd submissions/francolinx
pnpm install
pnpm build
```

## Contest
Built for the [TAP RenderATL Hackathon](https://render.theaiplatform.app) by **francolinx**.

## Run in TAP

1. Run the build:

   ```bash
   pnpm install
   pnpm build
   ```

2. Open The AI Platform Desktop and an active workspace.
3. Go to **User Settings → Miniapps → Custom**.
4. Choose **Local directory**.
5. Select the generated `dist/` directory.
6. Discover and install Model Court.
7. Grant the declared permissions.
8. Open Model Court from the workspace rail.

Model inference requires access to a compatible model/provider through TAP.

## Validation

```bash
pnpm typecheck
pnpm build
pnpm exec tap-miniapp check
pnpm exec tap-miniapp-test doctor
```

## Demo

Watch the Model Court demo:

https://youtu.be/QHsd8sH7-mQ
