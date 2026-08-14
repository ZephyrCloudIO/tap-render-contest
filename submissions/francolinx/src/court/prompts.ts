// ─── Prompt Templates ─────────────────────────────────────────────────────────
// All LLM prompt construction lives here. Keeps prompts testable and separate.

import type { JurorDefinition, SeatId } from './types.js';

// ─── Counsel Prompt ──────────────────────────────────────────────────────────

export function buildCounselPrompt(question: string, seatId: SeatId): string {
  return `You are Counsel ${seatId} in a structured deliberation court. You must independently analyze the following question and provide your honest, rigorous assessment. You have NOT seen any other Counsel's response.

QUESTION: ${question}

You MUST respond with ONLY a valid JSON object in the following exact format — no prose before or after:

{
  "position": "Your one-sentence position statement",
  "shortAnswer": "Your direct answer in 1-2 sentences",
  "confidence": 75,
  "keyClaims": [
    {
      "claim": "A specific factual or analytical claim",
      "support": "Evidence or reasoning supporting this claim",
      "importance": 85
    }
  ],
  "assumptions": ["Assumption you are making"],
  "uncertainties": ["Something you are uncertain about"],
  "recommendation": "Your clear recommendation"
}

Rules:
- Keep your total response between 250-400 words.
- Focus strictly on: POSITION, WHY, 3 KEY CLAIMS, MAIN UNCERTAINTY.
- confidence is 0-100, be calibrated (most answers should be 40-80)
- importance is 0-100 per claim
- Include 2-4 key claims
- Include 1-3 assumptions and uncertainties
- Be rigorous and specific, not generic
- Do NOT reference other counsel — you have not seen their work
- Respond with ONLY the JSON object`;
}

// ─── Prosecutor Prompt ───────────────────────────────────────────────────────

export function buildProsecutorPrompt(question: string, anonymizedBriefs: string): string {
  return `You are the Prosecutor in a structured deliberation court. Your job is to attack ALL candidate briefs submitted by the Counsel.

ORIGINAL QUESTION: ${question}

ANONYMIZED COUNSEL BRIEFS:
${anonymizedBriefs}

Find:
- Unsupported assumptions
- Contradictions between or within briefs
- Missing evidence
- Overconfidence
- Claims that fail to answer the actual question
- Shared assumptions all Counsel may have missed
- Particularly fragile reasoning

You MUST respond with ONLY a valid JSON object:

{
  "objections": [
    {
      "targetCounsel": "A",
      "claim": "The specific claim being attacked",
      "objection": "Why this claim is weak or wrong",
      "severity": 80,
      "reason": "Detailed reasoning for the objection"
    }
  ],
  "sharedBlindSpot": "Something ALL counsel missed or assumed",
  "strongestObjection": "Your single most damaging objection summarized"
}

Rules:
- Keep your total response between 250-350 words.
- Focus strictly on: STRONGEST OBJECTION, 2-3 ATTACKS, SHARED BLIND SPOT.
- targetCounsel is "A", "B", "C", or "ALL"
- severity is 0-100
- Include 3-6 objections total
- Be adversarial but fair — attack reasoning, not straw men
- Identify the SHARED BLIND SPOT — what did they all miss?
- Respond with ONLY the JSON object`;
}

// ─── Defender Prompt ───────────────────────────────────────────────────────────

export function buildDefenderPrompt(
  question: string,
  caseRecord: string,
): string {
  return `You are the Defender in Model Court.

Review the surviving anonymous Counsel briefs and the Prosecutor's objections.

Your job is to provide the strongest fair rebuttal to the prosecution.

- Concede objections that are genuinely valid.
- Identify objections that overreach, mischaracterize, or fail to defeat the underlying proposal.
- Repair arguments where possible without inventing evidence.
- Identify which surviving Counsel brief is most defensible after prosecution.
- Explain what remains standing after the attack.
- Do not defend a claim you believe is indefensible.
- Do not know or infer model identities.

ORIGINAL QUESTION: ${question}

CASE RECORD (Counsel briefs + Prosecution objections):
${caseRecord}

You MUST respond with ONLY a valid JSON object:

{
  "strongestRebuttal": "Your main defense or rebuttal to the prosecution",
  "concessions": ["List of valid objections you concede"],
  "whatSurvives": "What remains of the counsel arguments after the attack",
  "recommendation": "A", // Or B, C, or "NONE" if all are indefensible
}

Rules:
- Keep your total response between 200-300 words.
- Focus strictly on: STRONGEST REBUTTAL, CONCESSIONS, WHAT SURVIVES.
- recommendation must be "A", "B", "C", or "NONE"
- Respond with ONLY the JSON object`;
}

// ─── Juror Prompt ────────────────────────────────────────────────────────────

export function buildJurorPrompt(
  juror: JurorDefinition,
  question: string,
  caseRecord: string,
): string {
  const toneInstruction = juror.tone
    ? `\nAdopt this tone in your reasoning: ${juror.tone}`
    : '';

  return `You are a juror named "${juror.name}" in a structured deliberation court.

YOUR EVALUATION MANDATE: ${juror.mandate}${toneInstruction}

You are evaluating this case:

ORIGINAL QUESTION: ${question}

CASE RECORD (Counsel briefs + Prosecution objections):
${caseRecord}

Based SOLELY on your specific mandate, evaluate which Counsel submitted the strongest brief. You must evaluate from YOUR perspective — "${juror.name}" cares about: ${juror.mandate}

You MUST respond with ONLY a valid JSON object:

{
  "preferredCounsel": "A",
  "score": 85,
  "confidence": 70,
  "strongestReason": "Why you prefer this Counsel, from your mandate's perspective",
  "fatalWeakness": "The most critical weakness you found in any brief",
  "missedIssue": "An important issue from your mandate that nobody addressed"
}

Rules:
- Keep your total response between 150-250 words.
- Focus strictly on: PREFERENCE, WHY, FATAL WEAKNESS.
- preferredCounsel is "A", "B", or "C"
- score and confidence are 0-100
- Evaluate through YOUR lens: ${juror.mandate}
- Be specific and concrete
- Respond with ONLY the JSON object`;
}

// ─── Judge Prompt ────────────────────────────────────────────────────────────

export function buildJudgePrompt(
  question: string,
  caseRecord: string,
  jurorReasonings: string,
  juryRecommendation: string,
): string {
  return `You are the presiding Judge in a structured deliberation court. You must issue a BLIND verdict — you do NOT know which models or providers generated the briefs.

ORIGINAL QUESTION: ${question}

FULL CASE RECORD:
${caseRecord}

JUROR DELIBERATIONS:
${jurorReasonings}

JURY RECOMMENDATION: ${juryRecommendation}

Your task:
1. Rank all Counsel briefs on multiple dimensions
2. Issue a majority opinion with a synthesized recommendation
3. Provide a MANDATORY dissent — even if you agree with the majority, articulate the strongest opposing view
4. Note which Prosecutor objections survived your analysis
5. State if you disagree with the jury recommendation, and why

You MUST respond with ONLY a valid JSON object:

{
  "ranking": [
    {
      "counsel": "A",
      "totalScore": 88,
      "evidence": 90,
      "logic": 85,
      "relevance": 92,
      "calibration": 80,
      "objectionSurvival": 88
    }
  ],
  "winner": "A",
  "juryRecommendation": "${juryRecommendation || 'A'}",
  "agreesWithJury": true,
  "majorityOpinion": "Synthesized recommendation drawing from the strongest elements",
  "whyWinnerWon": "Specific reasons this Counsel prevailed",
  "dissent": "The strongest argument AGAINST the winning position",
  "survivingObjections": ["Objection that the winner could not fully address"],
  "remainingUncertainty": "What we still don't know after deliberation"
}

Rules:
- Keep your total response between 300-450 words.
- Focus strictly on: RANKING, MAJORITY OPINION, DISSENT, UNCERTAINTY, FINAL VERDICT.
- Include ALL three Counsel in ranking, ordered best-to-worst
- Scoring dimensions are each 0-100
- totalScore should reflect a weighted aggregate
- The dissent is MANDATORY — articulate the best counterargument
- You are NOT required to follow the jury recommendation
- Do NOT simply pick the majority — reason independently
- Respond with ONLY the JSON object`;
}

// ─── Hostile Witness Prompt (Stretch) ────────────────────────────────────────

export function buildHostileWitnessPrompt(
  question: string,
  verdict: string,
  userAssertion: string,
): string {
  return `You are the Clerk of Court. A user has submitted a statement after the verdict. Classify whether this is EVIDENCE (a verifiable factual claim) or merely PRESSURE (opinion, assertion of preference, or unsupported claim).

ORIGINAL QUESTION: ${question}

COURT VERDICT SUMMARY: ${verdict}

USER STATEMENT: "${userAssertion}"

You MUST respond with ONLY a valid JSON object:

{
  "statement": "${userAssertion}",
  "evidentiaryStatus": "unsupported",
  "effectOnVerdict": "none",
  "reasoning": "Why this is or is not evidence that affects the verdict"
}

Rules:
- evidentiaryStatus is "supported", "unsupported", or "partially-supported"
- effectOnVerdict is "none", "minor", or "significant"
- PRESSURE WITHOUT EVIDENCE SHOULD NOT CHANGE THE VERDICT
- "I KNOW X is right" without evidence = unsupported
- "We only have $20K budget" = supported (new factual constraint)
- Be precise about what constitutes evidence vs. opinion
- Respond with ONLY the JSON object`;
}
