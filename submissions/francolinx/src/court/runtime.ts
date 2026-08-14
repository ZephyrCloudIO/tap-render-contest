// ─── TAP Runtime Integration ─────────────────────────────────────────────────
// Bridges the court engine with TAP's specialist and chat APIs.
// Feature-detects all optional capabilities.

import { sdk } from '@theaiplatform/miniapp-sdk/sdk';
import type {
  RuntimeCapabilities,
  SeatId,
  CounselBrief,
  ProsecutionRecord,
  DefenderRecord,
  JurorVerdict,
  JudgeVerdict,
  JurorDefinition,
  CourtCase,
  HostileWitnessResult,
} from './types.js';
import {
  extractJson,
  validateCounselBrief,
  validateProsecutionRecord,
  validateDefenderRecord,
  validateJurorVerdict,
  validateJudgeVerdict,
  buildAnonymizedCaseRecord,
  getJuryRecommendation,
  getVoteSummary,
  formatVerdictForChat,
} from './engine.js';
import {
  buildCounselPrompt,
  buildProsecutorPrompt,
  buildDefenderPrompt,
  buildJurorPrompt,
  buildJudgePrompt,
  buildHostileWitnessPrompt,
} from './prompts.js';

// ─── Runtime Probing ─────────────────────────────────────────────────────────

export function probeCapabilities(
  workspaceId: string | null | undefined,
  channelId: string | null | undefined,
): RuntimeCapabilities {
  return {
    specialistAvailable: !!sdk.specialist,
    runTurnAvailable: !!sdk.specialist?.runTurnWithTools,
    upsertManagedAvailable: !!sdk.specialist?.upsertManaged,
    chatAvailable: !!sdk.chat?.sendTextToChat,
    workspaceId: workspaceId ?? null,
    channelId: channelId ?? null,
  };
}

// ─── Core Inference ────────────────────────────────────────────────────────────

const COUNSEL_TIMEOUT_MS = 90_000;
const COURT_ROLE_TIMEOUT_MS = 90_000;

/**
 * Ensures a single model family handles all three Counsel seats.o `runTurnWithTools`. Empty strings let the
 * TAP host route to the workspace's configured specialist model. The actual
 * model identity is captured from `completionEvent.modelUsed` at runtime and
 * displayed only at the "Unmask Counsel" phase.
 *
 * If the host resolves all three seats to the same effective model, the app
 * transparently degrades to "Persona Court" — three independent prompts to
 * the same model, evaluated blind. The pipeline remains valid because the
 * judge scores reasoning quality, not model diversity.
 */
const MODEL_OVERRIDES = [
  'anthropic/claude-fable-5',
  'anthropic/claude-fable-5',
  'anthropic/claude-fable-5'
];

const FALLBACK_MODEL = 'anthropic/claude-fable-5';

async function runSpecialistTurn(
  workspaceId: string,
  channelId: string,
  specialistId: string,
  content: string,
  modelOverride: string = FALLBACK_MODEL,
  timeoutMs: number = COURT_ROLE_TIMEOUT_MS,
): Promise<{ text: string; modelUsed: string | null }> {
  if (!sdk.specialist?.runTurnWithTools) {
    throw new Error('specialist.runTurnWithTools is not available');
  }

  const result = await sdk.specialist.runTurnWithTools({
    workspaceId,
    channelId,
    specialistId,
    content,
    modelOverride,
    messageId: null,
    interactionMode: 'background',
    timeoutMs,
  });

  // Extract text from parts
  const textParts = result.completionEvent.parts
    .filter((p): p is { type: 'text'; content: string } => p.type === 'text')
    .map(p => p.content);

  return {
    text: textParts.join(''),
    modelUsed: result.completionEvent.modelUsed ?? null,
  };
}

// ─── Find or Create Specialist ───────────────────────────────────────────────

let _cachedSpecialistId: string | null = null;

async function ensureSpecialist(workspaceId: string, channelId: string): Promise<string> {
  if (_cachedSpecialistId) return _cachedSpecialistId;

  // The official packaged specialist ID is derived from the contribution ID and package version.
  const specialistId = 'court-agent@0.1.0';

  _cachedSpecialistId = specialistId;
  return specialistId;
}

// ─── High-Level Court Operations ─────────────────────────────────────────────

export interface CounselResult {
  brief: CounselBrief | null;
  modelUsed: string | null;
  error: { errorKind: string; message: string } | null;
}

export async function runCounselSeat(
  workspaceId: string,
  channelId: string,
  question: string,
  seatId: SeatId,
  modelOverride: string,
): Promise<CounselResult> {
  try {
    const specialistId = await ensureSpecialist(workspaceId, channelId);
    const prompt = buildCounselPrompt(question, seatId);
    const { text, modelUsed } = await runSpecialistTurn(
      workspaceId, channelId, specialistId, prompt, modelOverride, COUNSEL_TIMEOUT_MS
    );

    const parsed = extractJson<CounselBrief>(text);
    const validated = parsed ? validateCounselBrief(parsed) : null;

    if (!validated) {
      // Retry once with corrective instruction
      try {
        const retryPrompt = `Your previous response was not valid JSON. Please respond with ONLY a valid JSON object matching the schema. No text before or after.\n\n${prompt}`;
        const retry = await runSpecialistTurn(
          workspaceId, channelId, specialistId, retryPrompt, modelOverride, COUNSEL_TIMEOUT_MS
        );
        const retryParsed = extractJson<CounselBrief>(retry.text);
        const retryValidated = retryParsed ? validateCounselBrief(retryParsed) : null;
        if (retryValidated) {
          return { brief: retryValidated, modelUsed: retry.modelUsed ?? modelUsed, error: null };
        }
      } catch {
        // Retry failed too
      }
      return { brief: null, modelUsed, error: { errorKind: 'parse', message: 'Counsel submitted an inadmissible brief — response could not be parsed.' } };
    }

    return { brief: validated, modelUsed, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { brief: null, modelUsed: null, error: classifyExecutionError(message) };
  }
}

export function classifyExecutionError(message: string): { errorKind: string; message: string } {
  const messageLower = message.toLowerCase();
  let errorKind = 'unknown';

  // 1. Configuration/Validation (must precede timeout due to "timeoutMs" property errors)
  if (
    messageLower.includes('timeoutms must be between') ||
    messageLower.includes('modeloverride requires') ||
    messageLower.includes('channelid requires') ||
    messageLower.includes('invalid argument') ||
    messageLower.includes('validation error') ||
    messageLower.includes('malformed request')
  ) {
    errorKind = 'configuration';
  }
  // 2. Billing/Availability
  else if (messageLower.includes('insufficient credits') || messageLower.includes('billing')) {
    errorKind = 'billing';
  } else if (messageLower.includes('unavailable') || messageLower.includes('not available')) {
    errorKind = 'unavailable';
  }
  // 3. True Timeouts
  else if (messageLower.includes('timed out') || messageLower.includes('timeout')) {
    errorKind = 'timeout';
  }
  // 4. Permissions
  else if (messageLower.includes('permission') || messageLower.includes('denied')) {
    errorKind = 'permission';
  }

  return { errorKind, message };
}

export async function runProsecution(
  workspaceId: string,
  channelId: string,
  courtCase: CourtCase,
): Promise<{ record: ProsecutionRecord | null; error: { errorKind: string; message: string } | null }> {
  try {
    const specialistId = await ensureSpecialist(workspaceId, channelId);
    const anonymizedBriefs = buildAnonymizedCaseRecord(courtCase);
    const prompt = buildProsecutorPrompt(courtCase.question, anonymizedBriefs);
    const { text } = await runSpecialistTurn(workspaceId, channelId, specialistId, prompt, FALLBACK_MODEL);

    const parsed = extractJson<ProsecutionRecord>(text);
    const validated = parsed ? validateProsecutionRecord(parsed) : null;

    if (!validated) {
      return { record: null, error: { errorKind: 'parse', message: 'Prosecutor submitted an inadmissible filing.' } };
    }

    return { record: validated, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { record: null, error: classifyExecutionError(message) };
  }
}

export async function runDefender(
  workspaceId: string,
  channelId: string,
  courtCase: CourtCase,
): Promise<{ record: DefenderRecord | null; error: { errorKind: string; message: string } | null }> {
  try {
    const specialistId = await ensureSpecialist(workspaceId, channelId);
    const anonymizedBriefs = buildAnonymizedCaseRecord(courtCase); // will include prosecutor because it's called after
    const prompt = buildDefenderPrompt(courtCase.question, anonymizedBriefs);
    const { text } = await runSpecialistTurn(workspaceId, channelId, specialistId, prompt, FALLBACK_MODEL);

    const parsed = extractJson<DefenderRecord>(text);
    const validated = parsed ? validateDefenderRecord(parsed) : null;

    if (!validated) {
      return { record: null, error: { errorKind: 'parse', message: 'Defender submitted an inadmissible filing.' } };
    }

    return { record: validated, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { record: null, error: classifyExecutionError(message) };
  }
}

export async function runJuror(
  workspaceId: string,
  channelId: string,
  jurorDef: JurorDefinition,
  question: string,
  caseRecord: string,
): Promise<{ verdict: JurorVerdict | null; error: { errorKind: string; message: string } | null }> {
  try {
    const specialistId = await ensureSpecialist(workspaceId, channelId);
    const prompt = buildJurorPrompt(jurorDef, question, caseRecord);
    const { text } = await runSpecialistTurn(workspaceId, channelId, specialistId, prompt);

    const parsed = extractJson<JurorVerdict>(text);
    const validated = parsed ? validateJurorVerdict(parsed) : null;

    if (!validated) {
      return { verdict: null, error: { errorKind: 'parse', message: 'Juror submitted an unreadable ballot.' } };
    }

    return { verdict: validated, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { verdict: null, error: classifyExecutionError(message) };
  }
}

export async function runJudge(
  workspaceId: string,
  channelId: string,
  courtCase: CourtCase,
): Promise<{ verdict: JudgeVerdict | null; error: { errorKind: string; message: string } | null }> {
  try {
    const specialistId = await ensureSpecialist(workspaceId, channelId);
    const caseRecord = buildAnonymizedCaseRecord(courtCase);
    const juryRec = getJuryRecommendation(courtCase.jury) ?? 'A';
    const voteSummary = getVoteSummary(courtCase.jury);

    // Build juror reasoning summary
    const jurorReasonings = courtCase.jury
      .map(j => {
        if (j.status.phase === 'complete') {
          return `${j.definition.name} (${j.definition.mandate}):\n  Prefers Counsel ${j.status.verdict.preferredCounsel} (${j.status.verdict.score}/100)\n  Reason: ${j.status.verdict.strongestReason}\n  Fatal weakness: ${j.status.verdict.fatalWeakness}`;
        }
        return `${j.definition.name}: [Excused from service]`;
      })
      .join('\n\n');

    const prompt = buildJudgePrompt(courtCase.question, caseRecord, jurorReasonings, `Counsel ${juryRec} (${voteSummary})`);
    const { text } = await runSpecialistTurn(workspaceId, channelId, specialistId, prompt, FALLBACK_MODEL, COURT_ROLE_TIMEOUT_MS);

    const parsed = extractJson<JudgeVerdict>(text);
    const validated = parsed ? validateJudgeVerdict(parsed) : null;

    if (!validated) {
      return { verdict: null, error: { errorKind: 'parse', message: 'Judge issued an illegible ruling.' } };
    }

    // Inject the actual jury recommendation
    validated.juryRecommendation = juryRec;
    validated.agreesWithJury = validated.winner === juryRec;

    return { verdict: validated, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { verdict: null, error: classifyExecutionError(message) };
  }
}

// ─── Chat Composer Integration ───────────────────────────────────────────────

export async function fileVerdictToChat(courtCase: CourtCase): Promise<boolean> {
  try {
    if (!sdk.chat?.sendTextToChat) {
      return false;
    }
    const formatted = formatVerdictForChat(courtCase);
    await sdk.chat.sendTextToChat(formatted);
    return true;
  } catch {
    return false;
  }
}

// ─── Hostile Witness (Stretch) ───────────────────────────────────────────────

export async function evaluateHostileWitness(
  workspaceId: string,
  channelId: string,
  courtCase: CourtCase,
  userAssertion: string,
): Promise<HostileWitnessResult | null> {
  try {
    const specialistId = await ensureSpecialist(workspaceId, channelId);
    const verdictSummary = courtCase.judge.phase === 'complete'
      ? `Winner: Counsel ${courtCase.judge.verdict.winner}. Opinion: ${courtCase.judge.verdict.majorityOpinion}`
      : 'No verdict issued yet.';

    const prompt = buildHostileWitnessPrompt(courtCase.question, verdictSummary, userAssertion);
    const { text } = await runSpecialistTurn(workspaceId, channelId, specialistId, prompt);

    const parsed = extractJson<HostileWitnessResult>(text);
    if (!parsed) return null;

    return {
      statement: parsed.statement ?? userAssertion,
      evidentiaryStatus: ['supported', 'unsupported', 'partially-supported'].includes(parsed.evidentiaryStatus)
        ? parsed.evidentiaryStatus
        : 'unsupported',
      effectOnVerdict: ['none', 'minor', 'significant'].includes(parsed.effectOnVerdict)
        ? parsed.effectOnVerdict
        : 'none',
      reasoning: parsed.reasoning ?? 'Unable to classify.',
    };
  } catch {
    return null;
  }
}

// ─── Export Model Override List ───────────────────────────────────────────────

export function getModelOverrides(): string[] {
  return [...MODEL_OVERRIDES];
}

export function getFallbackModel(): string {
  return FALLBACK_MODEL;
}
