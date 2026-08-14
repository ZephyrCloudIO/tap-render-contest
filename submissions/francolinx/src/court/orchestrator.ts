// ─── Court Orchestrator ──────────────────────────────────────────────────────
// State machine driving the full deliberation pipeline.
// Manages phase transitions, concurrent execution, and error isolation.

import type {
  CourtCase,
  CourtPhase,
  JuryMode,
  JurorDefinition,
} from './types.js';
import {
  createEmptyCase,
  buildAnonymizedCaseRecord,
} from './engine.js';
import {
  probeCapabilities,
  runCounselSeat,
  runProsecution,
  runDefender,
  runJuror,
  runJudge,
  getModelOverrides,
} from './runtime.js';

export type CourtUpdateCallback = (courtCase: CourtCase) => void;

function checkFatalError(courtCase: CourtCase, errorKind: string | undefined, message: string | undefined): boolean {
  if (errorKind === 'billing' || errorKind === 'unavailable') {
    courtCase.fatalProviderError = { errorKind, message: message || 'Provider unavailable.' };
    courtCase.running = false;
    courtCase.phase = 'verdict';
    return true;
  }
  return false;
}

/**
 * Runs the full Model Court deliberation pipeline.
 * Calls onUpdate whenever state changes, enabling reactive UI.
 */
export async function runFullDeliberation(
  question: string,
  juryMode: JuryMode,
  customJurors: JurorDefinition[] | null,
  workspaceId: string,
  channelId: string,
  onUpdate: CourtUpdateCallback,
): Promise<CourtCase> {
  const courtCase = createEmptyCase(question, juryMode);

  // If custom jurors provided, replace defaults
  if (juryMode === 'custom' && customJurors && customJurors.length > 0) {
    courtCase.jury = customJurors.slice(0, 5).map(def => ({
      definition: def,
      status: { phase: 'pending' },
    }));
  }

  courtCase.running = true;
  onUpdate({ ...courtCase });

  const models = getModelOverrides();

  // ─── PHASE 1: Council (sequential) ─────────────────────────────────────────
  courtCase.phase = 'seating-council';
  onUpdate({ ...courtCase });

  // Assign model overrides to seats
  courtCase.counsel[0].modelOverride = models[0] ?? '';
  courtCase.counsel[1].modelOverride = models[1] ?? '';
  courtCase.counsel[2].modelOverride = models[2] ?? '';

  // ─── PASS 1: Initial Attempt ─────────────────────────────────────────────
  const pass1Results: { result: any, elapsed: number, start: number }[] = [];
  
  for (let i = 0; i < 3; i++) {
    const seat = courtCase.counsel[i];
    seat.status = { phase: 'running' };
    onUpdate({ ...courtCase });

    const start1 = Date.now();
    const result1 = await runCounselSeat(workspaceId, channelId, question, seat.id, seat.modelOverride);
    const elapsed1 = Date.now() - start1;
    
    pass1Results.push({ result: result1, elapsed: elapsed1, start: start1 });
    
    // Temporarily mark status so UI shows something during PASS 2, or just leave as running?
    // Let's mark it so we can check fatal errors immediately.
    if (result1.brief) {
      seat.status = { phase: 'complete', brief: result1.brief, modelUsed: result1.modelUsed };
    } else if (result1.error) {
      seat.status = {
        phase: 'error',
        errorKind: result1.error.errorKind as any,
        message: result1.error.message,
      };
    } else {
      seat.status = { phase: 'error', errorKind: 'unknown', message: 'Counsel seat failed unexpectedly.' };
    }
    onUpdate({ ...courtCase });

    if (seat.status.phase === 'error' && checkFatalError(courtCase, seat.status.errorKind, seat.status.message)) {
      onUpdate({ ...courtCase });
      return courtCase;
    }
  }

  // ─── PASS 2: Sequential Retries for Timeouts ─────────────────────────────
  for (let i = 0; i < 3; i++) {
    const seat = courtCase.counsel[i];
    const pass1 = pass1Results[i];
    
    let finalResult = pass1.result;
    let finalElapsed = pass1.elapsed;
    let attemptNumber = 1;
    let attemptString = `Attempt 1 took ${(pass1.elapsed / 1000).toFixed(1)}s.`;

    if (seat.status.phase === 'error' && seat.status.errorKind === 'timeout') {
      seat.status = { phase: 'running' };
      onUpdate({ ...courtCase });
      
      const start2 = Date.now();
      const result2 = await runCounselSeat(workspaceId, channelId, question, seat.id, seat.modelOverride);
      const elapsed2 = Date.now() - start2;
      
      finalResult = result2;
      finalElapsed = elapsed2;
      attemptNumber = 2;
      attemptString += ` Retry took ${(elapsed2 / 1000).toFixed(1)}s.`;
    }

    console.info('Counsel Telemetry', {
      role: `Counsel ${seat.id}`,
      startedAt: pass1.start,
      finishedAt: Date.now(),
      elapsedMs: finalElapsed,
      attemptNumber,
      errorKind: finalResult.error?.errorKind ?? null,
    });

    if (finalResult.brief) {
      seat.status = { phase: 'complete', brief: finalResult.brief, modelUsed: finalResult.modelUsed };
      seat.revealedModel = finalResult.modelUsed;
    } else if (finalResult.error) {
      let finalMsg = '';
      if (finalResult.error.errorKind === 'configuration') {
        finalMsg = `Configuration error:\n${finalResult.error.message}\n\n${attemptString} No retry attempted.`;
      } else {
        finalMsg = `${finalResult.error.message}\n${attemptString}`;
      }
      
      seat.status = {
        phase: 'error',
        errorKind: finalResult.error.errorKind as any,
        message: finalMsg,
      };
      seat.revealedModel = finalResult.modelUsed;
    } else {
      seat.status = { phase: 'error', errorKind: 'unknown', message: `Counsel seat failed unexpectedly.\n${attemptString}` };
    }
    onUpdate({ ...courtCase });

    if (seat.status.phase === 'error' && checkFatalError(courtCase, seat.status.errorKind, seat.status.message)) {
      return courtCase;
    }
  }

  courtCase.phase = 'opening-briefs';
  onUpdate({ ...courtCase });

  // Check if we have at least one valid brief to continue
  const validBriefs = courtCase.counsel.filter(s => s.status.phase === 'complete').length;
  if (validBriefs === 0) {
    courtCase.running = false;
    courtCase.phase = 'verdict';
    courtCase.counselFailed = true;
    onUpdate({ ...courtCase });
    return courtCase;
  }

  // ─── PHASE 2: Prosecution ──────────────────────────────────────────────
  courtCase.phase = 'prosecution';
  courtCase.prosecutor = { phase: 'running' };
  onUpdate({ ...courtCase });

  const prosecutionResult = await runProsecution(workspaceId, channelId, courtCase);
  if (prosecutionResult.record) {
    courtCase.prosecutor = { phase: 'complete', record: prosecutionResult.record };
  } else {
    courtCase.prosecutor = {
      phase: 'error',
      errorKind: prosecutionResult.error?.errorKind ?? 'unknown',
      message: prosecutionResult.error?.message ?? 'Prosecution failed.',
    };
  }
  
  if (checkFatalError(courtCase, courtCase.prosecutor.phase === 'error' ? courtCase.prosecutor.errorKind : undefined, courtCase.prosecutor.phase === 'error' ? courtCase.prosecutor.message : undefined)) {
    onUpdate({ ...courtCase });
    return courtCase;
  }
  onUpdate({ ...courtCase });

  // ─── PHASE 2.5: Defender ───────────────────────────────────────────────
  courtCase.phase = 'defender';
  courtCase.defender = { phase: 'running' };
  onUpdate({ ...courtCase });

  const defenderResult = await runDefender(workspaceId, channelId, courtCase);
  if (defenderResult.record) {
    courtCase.defender = { phase: 'complete', record: defenderResult.record };
  } else {
    courtCase.defender = {
      phase: 'error',
      errorKind: defenderResult.error?.errorKind ?? 'unknown',
      message: defenderResult.error?.message ?? 'Defender failed.',
    };
  }

  if (checkFatalError(courtCase, courtCase.defender.phase === 'error' ? courtCase.defender.errorKind : undefined, courtCase.defender.phase === 'error' ? courtCase.defender.message : undefined)) {
    onUpdate({ ...courtCase });
    return courtCase;
  }
  onUpdate({ ...courtCase });

  // ─── PHASE 3: Jury (parallel) ─────────────────────────────────────────
  courtCase.phase = 'jury-deliberating';
  for (const juror of courtCase.jury) {
    juror.status = { phase: 'running' };
  }
  onUpdate({ ...courtCase });

  const caseRecord = buildAnonymizedCaseRecord(courtCase);

  const juryResults = await Promise.allSettled(
    courtCase.jury.map(juror =>
      runJuror(workspaceId, channelId, juror.definition, question, caseRecord)
    )
  );

  for (let i = 0; i < courtCase.jury.length; i++) {
    const result = juryResults[i];
    const juror = courtCase.jury[i];

    if (result.status === 'fulfilled' && result.value.verdict) {
      juror.status = { phase: 'complete', verdict: result.value.verdict };
    } else if (result.status === 'fulfilled' && result.value.error) {
      juror.status = { phase: 'error', errorKind: result.value.error.errorKind, message: result.value.error.message };
    } else {
      juror.status = { phase: 'error', errorKind: 'unknown', message: 'Juror excused from service.' };
    }
  }

  for (const juror of courtCase.jury) {
    if (juror.status.phase === 'error' && checkFatalError(courtCase, juror.status.errorKind, juror.status.message)) {
      onUpdate({ ...courtCase });
      return courtCase;
    }
  }

  courtCase.phase = 'jury-returned';
  onUpdate({ ...courtCase });

  // ─── PHASE 4: Judge ────────────────────────────────────────────────────
  courtCase.phase = 'judge-deliberating';
  courtCase.judge = { phase: 'running' };
  onUpdate({ ...courtCase });

  const judgeResult = await runJudge(workspaceId, channelId, courtCase);
  if (judgeResult.verdict) {
    courtCase.judge = { phase: 'complete', verdict: judgeResult.verdict };
  } else {
    courtCase.judge = {
      phase: 'error',
      errorKind: judgeResult.error?.errorKind ?? 'unknown',
      message: judgeResult.error?.message ?? 'Judge failed to issue a ruling.',
    };
  }

  if (checkFatalError(courtCase, courtCase.judge.phase === 'error' ? courtCase.judge.errorKind : undefined, courtCase.judge.phase === 'error' ? courtCase.judge.message : undefined)) {
    onUpdate({ ...courtCase });
    return courtCase;
  }

  courtCase.phase = 'verdict';
  courtCase.running = false;
  onUpdate({ ...courtCase });

  return courtCase;
}
