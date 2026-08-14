// ─── Deterministic Court Engine ───────────────────────────────────────────────
// Pure TypeScript logic for structural operations.
// NO LLM calls here. AI handles semantic interpretation; code handles state.

import type {
  SeatId,
  CounselBrief,
  CounselSeat,
  CourtCase,
  CourtPhase,
  JurorDefinition,
  JurorSeat,
  JurorVerdict,
  JuryMode,
  CounselScore,
  JudgeVerdict,
  ProsecutionRecord,
  DefenderRecord,
} from './types.js';

// ─── Case Management ─────────────────────────────────────────────────────────

let caseCounter = 0;

export function nextCaseNumber(): number {
  return ++caseCounter;
}

export function createEmptyCase(question: string, juryMode: JuryMode): CourtCase {
  const jurors = getJurorPool(juryMode).slice(0, 3);
  return {
    caseNumber: nextCaseNumber(),
    question,
    juryMode,
    phase: 'intake',
    counsel: [
      { id: 'A', status: { phase: 'pending' }, modelOverride: 'anthropic/claude-fable-5', revealedModel: null },
      { id: 'B', status: { phase: 'pending' }, modelOverride: 'anthropic/claude-fable-5', revealedModel: null },
      { id: 'C', status: { phase: 'pending' }, modelOverride: 'anthropic/claude-fable-5', revealedModel: null },
    ],
    prosecutor: { phase: 'pending' },
    defender: { phase: 'pending' },
    jury: jurors.map(def => ({ definition: def, status: { phase: 'pending' } })),
    judge: { phase: 'pending' },
    modelsRevealed: false,
    convenedAt: Date.now(),
    running: false,
  };
}

// ─── Anonymization ───────────────────────────────────────────────────────────

/** Strip model identity and provider hints from brief text for blind judging. */
export function anonymizeBrief(brief: CounselBrief, seatId: SeatId): string {
  return `=== COUNSEL ${seatId} ===
POSITION: ${brief.position}
SHORT ANSWER: ${brief.shortAnswer}
CONFIDENCE: ${brief.confidence}/100

KEY CLAIMS:
${brief.keyClaims.map((c, i) => `  ${i + 1}. ${c.claim} (importance: ${c.importance}/100)\n     Support: ${c.support}`).join('\n')}

ASSUMPTIONS:
${brief.assumptions.map(a => `  - ${a}`).join('\n')}

UNCERTAINTIES:
${brief.uncertainties.map(u => `  - ${u}`).join('\n')}

RECOMMENDATION: ${brief.recommendation}`;
}

export function buildAnonymizedCaseRecord(courtCase: CourtCase): string {
  const parts: string[] = [];

  parts.push(`QUESTION: ${courtCase.question}\n`);

  // Counsel briefs
  for (const seat of courtCase.counsel) {
    if (seat.status.phase === 'complete') {
      parts.push(anonymizeBrief(seat.status.brief, seat.id));
    } else if (seat.status.phase === 'error') {
      parts.push(`=== COUNSEL ${seat.id} ===\n[INADMISSIBLE: ${courtLanguageForError(seat.status.errorKind)}]\n`);
    }
  }

  // Prosecutor objections (if complete)
  if (courtCase.prosecutor.phase === 'complete') {
    parts.push(formatProsecutionForRecord(courtCase.prosecutor.record));
  }

  // Defender rebuttal (if complete)
  if (courtCase.defender.phase === 'complete') {
    parts.push(formatDefenderForRecord(courtCase.defender.record));
  }

  return parts.join('\n\n');
}

function formatProsecutionForRecord(record: ProsecutionRecord): string {
  return `=== PROSECUTION RECORD ===
SHARED BLIND SPOT: ${record.sharedBlindSpot}
STRONGEST OBJECTION: ${record.strongestObjection}

OBJECTIONS:
${record.objections.map((o, i) => `  ${i + 1}. [${o.targetCounsel}] ${o.objection} (severity: ${o.severity}/100)\n     Claim attacked: ${o.claim}\n     Reason: ${o.reason}`).join('\n')}`;
}

function formatDefenderForRecord(record: DefenderRecord): string {
  return `=== DEFENDER REBUTTAL ===
STRONGEST REBUTTAL: ${record.strongestRebuttal}
CONCESSIONS:
${record.concessions.map(c => `  - ${c}`).join('\n')}
WHAT SURVIVES: ${record.whatSurvives}
RECOMMENDATION: ${record.recommendation !== 'NONE' ? `Counsel ${record.recommendation}` : 'None'}`;
}

// ─── Vote Counting ───────────────────────────────────────────────────────────

export interface VoteCount {
  A: number;
  B: number;
  C: number;
}

export function countVotes(jurors: JurorSeat[]): VoteCount {
  const counts: VoteCount = { A: 0, B: 0, C: 0 };
  for (const juror of jurors) {
    if (juror.status.phase === 'complete') {
      counts[juror.status.verdict.preferredCounsel]++;
    }
  }
  return counts;
}

export function getJuryRecommendation(jurors: JurorSeat[]): SeatId | null {
  const votes = countVotes(jurors);
  const max = Math.max(votes.A, votes.B, votes.C);
  if (max === 0) return null;

  // In case of tie, pick the first in natural order
  if (votes.A === max) return 'A';
  if (votes.B === max) return 'B';
  return 'C';
}

export function getAverageJuryScore(jurors: JurorSeat[]): number {
  const completedJurors = jurors.filter(j => j.status.phase === 'complete');
  if (completedJurors.length === 0) return 0;
  const sum = completedJurors.reduce((acc, j) => {
    if (j.status.phase === 'complete') return acc + j.status.verdict.score;
    return acc;
  }, 0);
  return Math.round(sum / completedJurors.length);
}

export function getVoteSummary(jurors: JurorSeat[]): string {
  const votes = countVotes(jurors);
  const total = votes.A + votes.B + votes.C;
  const rec = getJuryRecommendation(jurors);
  if (!rec || total === 0) return 'No verdict';
  return `Counsel ${rec}, ${votes[rec]}–${total - votes[rec]}`;
}

// ─── Score Aggregation ───────────────────────────────────────────────────────

export function averageScores(scores: CounselScore[]): CounselScore | null {
  if (scores.length === 0) return null;
  const first = scores[0];
  return {
    counsel: first.counsel,
    totalScore: Math.round(scores.reduce((a, s) => a + s.totalScore, 0) / scores.length),
    evidence: Math.round(scores.reduce((a, s) => a + s.evidence, 0) / scores.length),
    logic: Math.round(scores.reduce((a, s) => a + s.logic, 0) / scores.length),
    relevance: Math.round(scores.reduce((a, s) => a + s.relevance, 0) / scores.length),
    calibration: Math.round(scores.reduce((a, s) => a + s.calibration, 0) / scores.length),
    objectionSurvival: Math.round(scores.reduce((a, s) => a + s.objectionSurvival, 0) / scores.length),
  };
}

// ─── Model Reveal ────────────────────────────────────────────────────────────

export interface ModelReveal {
  seatId: SeatId;
  label: string;
  modelUsed: string | null;
}

export function buildModelReveals(counsel: CounselSeat[]): ModelReveal[] {
  return counsel.map(seat => ({
    seatId: seat.id,
    label: `Counsel ${seat.id}`,
    modelUsed: seat.revealedModel,
  }));
}

// ─── Court Language for Errors ───────────────────────────────────────────────

export function courtLanguageForError(errorKind: string): string {
  switch (errorKind) {
    case 'timeout':
      return 'Counsel missed the filing deadline.';
    case 'billing':
      return 'Court adjourned — model provider unavailable.';
    case 'configuration':
      return 'Court cannot convene.';
    case 'parse':
      return 'Submitted an inadmissible brief — response could not be parsed.';
    case 'permission':
      return 'The Court lacks authority to summon this specialist.';
    case 'unavailable':
      return 'Specialist is unavailable at this time.';
    default:
      return 'Excused due to an unexpected error.';
  }
}

export function courtLanguageForJurorError(errorKind: string): string {
  switch (errorKind) {
    case 'timeout':
      return 'Juror excused from service — deliberation timed out.';
    case 'parse':
      return 'Juror submitted an unreadable ballot.';
    default:
      return 'Juror excused from service.';
  }
}

export function courtLanguageForPhase(phase: CourtPhase): string {
  switch (phase) {
    case 'intake': return 'Case Intake';
    case 'seating-council': return 'Seating the Council...';
    case 'opening-briefs': return 'Opening Briefs';
    case 'prosecution': return 'Prosecution';
    case 'defender': return 'Defender Rebuttal';
    case 'jury-deliberating': return 'The Jury is Deliberating...';
    case 'jury-returned': return 'The Jury Has Returned';
    case 'judge-deliberating': return 'Judge Deliberating...';
    case 'verdict': return '🔨 Verdict';
    case 'reveal': return 'Unmask the Counsel';
  }
}

// ─── Jury Pools ──────────────────────────────────────────────────────────────

const BALANCED_POOL: JurorDefinition[] = [
  { name: 'Engineer', mandate: 'Evaluate feasibility, technical assumptions, and whether the solution can actually work.' },
  { name: 'Risk Officer', mandate: 'Identify failure modes, downside risk, irreversibility, and blast radius.' },
  { name: 'End User', mandate: 'Assess human utility, practical consequences, and usability.' },
  { name: 'Skeptic', mandate: 'Identify shared assumptions all counsel take for granted and flag weak evidence.' },
  { name: 'Economist', mandate: 'Analyze incentives, tradeoffs, and opportunity cost.' },
];

const STARTUP_POOL: JurorDefinition[] = [
  { name: 'VC', mandate: 'Evaluate market size, scalability, defensibility, and return potential.' },
  { name: 'Founder', mandate: 'Assess strategic coherence, speed-to-market, and survival likelihood.' },
  { name: 'Operator', mandate: 'Judge execution difficulty, dependencies, and resource requirements.' },
  { name: 'Customer', mandate: 'Evaluate willingness to adopt/pay and actual delivered value.' },
  { name: 'Competitor', mandate: 'Attack defensibility and explain how an incumbent or competitor wins.' },
];

const CHAOS_POOL: JurorDefinition[] = [
  { name: 'Hacker', mandate: 'Break the proposal. Exploit every weakness. Find the fatal exploit.', tone: 'mischievous' },
  { name: 'Lawyer', mandate: 'Find ambiguity, liability exposure, and hidden obligations nobody mentioned.', tone: 'dry, precise' },
  { name: 'Grandma', mandate: 'Apply plain-language common sense. Ask obvious human questions everyone forgot.', tone: 'warm, blunt' },
  { name: '10-Year-Old', mandate: 'Expose needless complexity. Ask painfully simple questions that nobody can answer.', tone: 'curious, relentless' },
  { name: 'Cynic', mandate: 'Expose ulterior motives and incentives. Explain why the optimistic story will fail.', tone: 'sardonic' },
];

export function getJurorPool(mode: JuryMode): JurorDefinition[] {
  switch (mode) {
    case 'balanced': return [...BALANCED_POOL];
    case 'startup': return [...STARTUP_POOL];
    case 'chaos': return [...CHAOS_POOL];
    case 'custom': return [];
  }
}

export function getDefaultJurorCount(): number {
  return 3;
}

export function getMaxJurorCount(): number {
  return 5;
}

// ─── JSON Parsing Helpers ────────────────────────────────────────────────────

/** Attempt to parse JSON from a model response that might have markdown fences. */
export function extractJson<T>(raw: string): T | null {
  // Try direct parse
  try {
    return JSON.parse(raw) as T;
  } catch {
    // ignore
  }

  // Try extracting from markdown code fence
  const fenceMatch = raw.match(/```(?:json)?\s*\n?([\s\S]*?)\n?\s*```/);
  if (fenceMatch?.[1]) {
    try {
      return JSON.parse(fenceMatch[1]) as T;
    } catch {
      // ignore
    }
  }

  // Try finding the first { ... } or [ ... ] block
  const braceMatch = raw.match(/(\{[\s\S]*\})/);
  if (braceMatch?.[1]) {
    try {
      return JSON.parse(braceMatch[1]) as T;
    } catch {
      // ignore
    }
  }

  return null;
}

/** Validate that a parsed brief has the required structure. */
export function validateCounselBrief(obj: unknown): CounselBrief | null {
  if (!obj || typeof obj !== 'object') return null;
  const o = obj as Record<string, unknown>;
  if (typeof o.position !== 'string') return null;
  if (typeof o.shortAnswer !== 'string') return null;
  if (typeof o.confidence !== 'number') return null;
  if (!Array.isArray(o.keyClaims)) return null;
  if (!Array.isArray(o.assumptions)) return null;
  if (!Array.isArray(o.uncertainties)) return null;
  if (typeof o.recommendation !== 'string') return null;

  return {
    position: o.position,
    shortAnswer: o.shortAnswer,
    confidence: Math.max(0, Math.min(100, Math.round(o.confidence as number))),
    keyClaims: (o.keyClaims as unknown[]).filter(isValidClaim).slice(0, 5),
    assumptions: (o.assumptions as unknown[]).filter(s => typeof s === 'string').slice(0, 5) as string[],
    uncertainties: (o.uncertainties as unknown[]).filter(s => typeof s === 'string').slice(0, 5) as string[],
    recommendation: o.recommendation,
  };
}

function isValidClaim(c: unknown): c is { claim: string; support: string; importance: number } {
  if (!c || typeof c !== 'object') return false;
  const o = c as Record<string, unknown>;
  return typeof o.claim === 'string' && typeof o.support === 'string' && typeof o.importance === 'number';
}

export function validateProsecutionRecord(obj: unknown): ProsecutionRecord | null {
  if (!obj || typeof obj !== 'object') return null;
  const o = obj as Record<string, unknown>;
  if (!Array.isArray(o.objections)) return null;
  if (typeof o.sharedBlindSpot !== 'string') return null;
  if (typeof o.strongestObjection !== 'string') return null;

  const validTargets = ['A', 'B', 'C', 'ALL'] as const;
  return {
    objections: (o.objections as unknown[]).filter(isValidObjection).slice(0, 8).map(obj => ({
      ...obj,
      targetCounsel: (validTargets.includes(obj.targetCounsel as typeof validTargets[number])
        ? obj.targetCounsel
        : 'ALL') as SeatId | 'ALL',
    })),
    sharedBlindSpot: o.sharedBlindSpot as string,
    strongestObjection: o.strongestObjection as string,
  };
}

function isValidObjection(o: unknown): o is { targetCounsel: string; claim: string; objection: string; severity: number; reason: string } {
  if (!o || typeof o !== 'object') return false;
  const obj = o as Record<string, unknown>;
  return typeof obj.targetCounsel === 'string' && typeof obj.claim === 'string' && typeof obj.objection === 'string' && typeof obj.severity === 'number' && typeof obj.reason === 'string';
}

export function validateDefenderRecord(obj: unknown): DefenderRecord | null {
  if (!obj || typeof obj !== 'object') return null;
  const o = obj as Record<string, unknown>;
  if (typeof o.strongestRebuttal !== 'string') return null;
  if (!Array.isArray(o.concessions)) return null;
  if (typeof o.whatSurvives !== 'string') return null;
  
  const validRecs = ['A', 'B', 'C', 'NONE'] as const;
  return {
    strongestRebuttal: o.strongestRebuttal,
    concessions: (o.concessions as unknown[]).filter(c => typeof c === 'string') as string[],
    whatSurvives: o.whatSurvives,
    recommendation: (validRecs.includes(o.recommendation as typeof validRecs[number]) ? o.recommendation : 'NONE') as SeatId | 'NONE',
  };
}

export function validateJurorVerdict(obj: unknown): JurorVerdict | null {
  if (!obj || typeof obj !== 'object') return null;
  const o = obj as Record<string, unknown>;
  if (!['A', 'B', 'C'].includes(o.preferredCounsel as string)) return null;
  if (typeof o.score !== 'number') return null;
  if (typeof o.confidence !== 'number') return null;
  if (typeof o.strongestReason !== 'string') return null;
  if (typeof o.fatalWeakness !== 'string') return null;
  if (typeof o.missedIssue !== 'string') return null;

  return {
    preferredCounsel: o.preferredCounsel as SeatId,
    score: Math.max(0, Math.min(100, Math.round(o.score as number))),
    confidence: Math.max(0, Math.min(100, Math.round(o.confidence as number))),
    strongestReason: o.strongestReason,
    fatalWeakness: o.fatalWeakness,
    missedIssue: o.missedIssue,
  };
}

export function validateJudgeVerdict(obj: unknown): JudgeVerdict | null {
  if (!obj || typeof obj !== 'object') return null;
  const o = obj as Record<string, unknown>;
  if (!Array.isArray(o.ranking)) return null;
  if (!['A', 'B', 'C'].includes(o.winner as string)) return null;
  if (typeof o.majorityOpinion !== 'string') return null;
  if (typeof o.dissent !== 'string') return null;

  return {
    ranking: (o.ranking as unknown[]).filter(isValidCounselScore).slice(0, 3),
    winner: o.winner as SeatId,
    juryRecommendation: (['A', 'B', 'C'].includes(o.juryRecommendation as string) ? o.juryRecommendation : 'A') as SeatId,
    agreesWithJury: typeof o.agreesWithJury === 'boolean' ? o.agreesWithJury : true,
    majorityOpinion: o.majorityOpinion,
    whyWinnerWon: typeof o.whyWinnerWon === 'string' ? o.whyWinnerWon : '',
    dissent: o.dissent,
    survivingObjections: Array.isArray(o.survivingObjections) ? (o.survivingObjections as unknown[]).filter(s => typeof s === 'string') as string[] : [],
    remainingUncertainty: typeof o.remainingUncertainty === 'string' ? o.remainingUncertainty : '',
  };
}

function isValidCounselScore(o: unknown): o is CounselScore {
  if (!o || typeof o !== 'object') return false;
  const obj = o as Record<string, unknown>;
  return ['A', 'B', 'C'].includes(obj.counsel as string) && typeof obj.totalScore === 'number';
}

// ─── Formatted Verdict for Chat Composer ─────────────────────────────────────

export function formatVerdictForChat(courtCase: CourtCase): string {
  const lines: string[] = [];
  lines.push(`⚖️ MODEL COURT — CASE #${String(courtCase.caseNumber).padStart(4, '0')}`);
  lines.push(`"${courtCase.question}"\n`);

  if (courtCase.judge.phase === 'complete') {
    const v = courtCase.judge.verdict;
    lines.push(`🔨 VERDICT: Counsel ${v.winner} prevails (${v.ranking.find(r => r.counsel === v.winner)?.totalScore ?? '?'}/100)`);
    lines.push('');
    lines.push(`MAJORITY OPINION: ${v.majorityOpinion}`);
    lines.push('');
    lines.push(`DISSENT: ${v.dissent}`);
    lines.push('');

    if (!v.agreesWithJury) {
      lines.push(`⚠️ JURY DISAGREEMENT: The jury recommended Counsel ${v.juryRecommendation}, but the Court chose Counsel ${v.winner}.`);
      lines.push('');
    }

    // Model reveals
    if (courtCase.modelsRevealed) {
      lines.push('🎭 UNMASKED COUNSEL:');
      for (const seat of courtCase.counsel) {
        const model = seat.revealedModel ?? 'Unknown';
        lines.push(`  Counsel ${seat.id} → ${model}`);
      }
    }
  }

  lines.push('');
  lines.push(`Jury Mode: ${courtCase.juryMode} | Deliberation mode: structured blind`);
  lines.push('— Model Court for TAP');

  return lines.join('\n');
}
