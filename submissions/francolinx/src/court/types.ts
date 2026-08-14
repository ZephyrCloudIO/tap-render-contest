// ─── Model Court Type System ──────────────────────────────────────────────────
// All structured data shapes for the deliberation pipeline.

/** A single claim made by a Counsel in their brief. */
export interface CounselClaim {
  claim: string;
  support: string;
  importance: number; // 0–100
}

/** Structured brief returned by each Counsel seat. */
export interface CounselBrief {
  position: string;
  shortAnswer: string;
  confidence: number; // 0–100
  keyClaims: CounselClaim[];
  assumptions: string[];
  uncertainties: string[];
  recommendation: string;
}

/** The state of a single Counsel seat. */
export type SeatId = 'A' | 'B' | 'C';

export type SeatStatus =
  | { phase: 'pending' }
  | { phase: 'running' }
  | { phase: 'complete'; brief: CounselBrief; modelUsed: string | null }
  | { phase: 'error'; errorKind: 'timeout' | 'parse' | 'permission' | 'unavailable' | 'billing' | 'unknown'; message: string };

export interface CounselSeat {
  id: SeatId;
  status: SeatStatus;
  modelOverride: string;
  /** The actual model identity reported by TAP. Hidden until reveal. */
  revealedModel: string | null;
}

/** A single prosecution objection. */
export interface ProsecutorObjection {
  targetCounsel: SeatId | 'ALL';
  claim: string;
  objection: string;
  severity: number; // 0–100
  reason: string;
}

/** Structured prosecution output. */
export interface ProsecutionRecord {
  objections: ProsecutorObjection[];
  sharedBlindSpot: string;
  strongestObjection: string;
}

export type ProsecutorStatus =
  | { phase: 'pending' }
  | { phase: 'running' }
  | { phase: 'complete'; record: ProsecutionRecord }
  | { phase: 'error'; errorKind: string; message: string };

/** Structured defender rebuttal output. */
export interface DefenderRecord {
  strongestRebuttal: string;
  concessions: string[];
  whatSurvives: string;
  recommendation: SeatId | 'NONE';
}

export type DefenderStatus =
  | { phase: 'pending' }
  | { phase: 'running' }
  | { phase: 'complete'; record: DefenderRecord }
  | { phase: 'error'; errorKind: string; message: string };

/** A juror's evaluation mandate. */
export interface JurorDefinition {
  name: string;
  mandate: string;
  tone?: string;
}

/** Structured juror verdict. */
export interface JurorVerdict {
  preferredCounsel: SeatId;
  score: number; // 0–100
  confidence: number; // 0–100
  strongestReason: string;
  fatalWeakness: string;
  missedIssue: string;
}

export type JurorStatus =
  | { phase: 'pending' }
  | { phase: 'running' }
  | { phase: 'complete'; verdict: JurorVerdict }
  | { phase: 'error'; errorKind: string; message: string };

export interface JurorSeat {
  definition: JurorDefinition;
  status: JurorStatus;
}

/** Jury modes. */
export type JuryMode = 'balanced' | 'startup' | 'chaos' | 'custom';

/** Scoring dimensions for the Judge. */
export interface CounselScore {
  counsel: SeatId;
  totalScore: number;
  evidence: number;
  logic: number;
  relevance: number;
  calibration: number;
  objectionSurvival: number;
}

/** The blind Judge's verdict. */
export interface JudgeVerdict {
  ranking: CounselScore[];
  winner: SeatId;
  juryRecommendation: SeatId;
  agreesWithJury: boolean;
  majorityOpinion: string;
  whyWinnerWon: string;
  dissent: string;
  survivingObjections: string[];
  remainingUncertainty: string;
}

export type JudgeStatus =
  | { phase: 'pending' }
  | { phase: 'running' }
  | { phase: 'complete'; verdict: JudgeVerdict }
  | { phase: 'error'; errorKind: string; message: string };

/** The overall court phase progression. */
export type CourtPhase =
  | 'intake'
  | 'seating-council'
  | 'opening-briefs'
  | 'prosecution'
  | 'defender'
  | 'jury-deliberating'
  | 'jury-returned'
  | 'judge-deliberating'
  | 'verdict'
  | 'reveal';

/** Full court case state. */
export interface CourtCase {
  caseNumber: number;
  question: string;
  juryMode: JuryMode;
  phase: CourtPhase;
  counsel: [CounselSeat, CounselSeat, CounselSeat];
  prosecutor: ProsecutorStatus;
  defender: DefenderStatus;
  jury: JurorSeat[];
  judge: JudgeStatus;
  /** Revealed after verdict */
  modelsRevealed: boolean;
  /** Global circuit breaker state for fatal provider errors. */
  fatalProviderError?: { errorKind: string; message: string };
  /** Set to true if 0 Counsel submitted valid briefs. */
  counselFailed?: boolean;
  /** Timestamp when court was convened */
  convenedAt: number;
  /** Is there a deliberation in progress? Prevents double-click. */
  running: boolean;
}

/** Capabilities detected at runtime. */
export interface RuntimeCapabilities {
  specialistAvailable: boolean;
  runTurnAvailable: boolean;
  upsertManagedAvailable: boolean;
  chatAvailable: boolean;
  workspaceId: string | null;
  channelId: string | null;
}

/** Hostile witness stretch feature. */
export interface HostileWitnessResult {
  statement: string;
  evidentiaryStatus: 'supported' | 'unsupported' | 'partially-supported';
  effectOnVerdict: 'none' | 'minor' | 'significant';
  reasoning: string;
}
