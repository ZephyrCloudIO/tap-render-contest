// ─── Model Court Surface ─────────────────────────────────────────────────────
// Main React UI for the TAP miniapp.

import type {
  TapFederatedSurfaceMount,
  TapFederatedSurfaceMountContext,
} from '@theaiplatform/miniapp-sdk/surface';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  H1,
  H2,
  H3,
  Textarea,
} from '@theaiplatform/miniapp-sdk/ui';
import '@theaiplatform/miniapp-sdk/ui/styles.css';
import { installMiniAppAppearanceSync } from '@theaiplatform/miniapp-sdk/web';
import { sdk } from '@theaiplatform/miniapp-sdk/sdk';
import { createRoot } from 'react-dom/client';
import React, { useState, useCallback, useRef, useEffect } from 'react';

import type {
  CourtCase,
  CourtPhase,
  JuryMode,
  JurorDefinition,
  SeatId,
  HostileWitnessResult,
} from './court/types.js';
import {
  courtLanguageForError,
  courtLanguageForJurorError,
  courtLanguageForPhase,
  countVotes,
  getJuryRecommendation,
  getVoteSummary,
  getJurorPool,
  getDefaultJurorCount,
  getMaxJurorCount,
} from './court/engine.js';
import {
  probeCapabilities,
  fileVerdictToChat,
  evaluateHostileWitness,
} from './court/runtime.js';
import { runFullDeliberation } from './court/orchestrator.js';

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = {
  container: {
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    margin: '0 auto',
    padding: '24px',
    paddingBottom: '80px',
    fontFamily: 'var(--tap-font-sans, system-ui, -apple-system, sans-serif)',
    height: '100%',
    overflowY: 'auto',
    overflowX: 'hidden',
  } as React.CSSProperties,
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '32px',
    borderBottom: '1px solid var(--tap-color-border, #333)',
    paddingBottom: '16px',
  } as React.CSSProperties,
  tagline: {
    fontSize: '14px',
    opacity: 0.7,
    fontStyle: 'italic',
    marginTop: '4px',
  } as React.CSSProperties,
  caseId: {
    fontFamily: 'var(--tap-font-mono, monospace)',
    fontSize: '13px',
    opacity: 0.6,
  } as React.CSSProperties,
  section: {
    marginBottom: '28px',
  } as React.CSSProperties,
  counselGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
    gap: '16px',
    marginBottom: '24px',
  } as React.CSSProperties,
  juryGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
    gap: '12px',
    marginBottom: '16px',
  } as React.CSSProperties,
  modeSelector: {
    display: 'flex',
    gap: '8px',
    marginBottom: '16px',
    flexWrap: 'wrap' as const,
  } as React.CSSProperties,
  scoreDimension: {
    display: 'flex',
    justifyContent: 'space-between',
    padding: '4px 0',
    fontSize: '13px',
  } as React.CSSProperties,
  scoreBar: {
    height: '4px',
    borderRadius: '2px',
    transition: 'width 0.6s ease',
  } as React.CSSProperties,
  phaseIndicator: {
    textAlign: 'center' as const,
    padding: '16px',
    fontSize: '16px',
    fontWeight: 600,
    letterSpacing: '0.05em',
    textTransform: 'uppercase' as const,
    marginBottom: '24px',
  } as React.CSSProperties,
  spinner: {
    display: 'inline-block',
    width: '16px',
    height: '16px',
    border: '2px solid var(--tap-color-border, #444)',
    borderTop: '2px solid var(--tap-color-primary, #3b82f6)',
    borderRadius: '50%',
    animation: 'mc-spin 0.8s linear infinite',
    marginRight: '8px',
    verticalAlign: 'middle',
  } as React.CSSProperties,
  revealCard: {
    textAlign: 'center' as const,
    padding: '8px',
    fontSize: '13px',
    borderRadius: '8px',
    transition: 'opacity 0.4s ease',
  } as React.CSSProperties,
  actionBar: {
    display: 'flex',
    gap: '12px',
    justifyContent: 'center',
    marginTop: '24px',
    flexWrap: 'wrap' as const,
  } as React.CSSProperties,
};

// ─── Animations (injected once) ──────────────────────────────────────────────

function injectGlobalStyles() {
  if (document.getElementById('mc-styles')) return;
  const style = document.createElement('style');
  style.id = 'mc-styles';
  style.textContent = `
    @keyframes mc-spin { to { transform: rotate(360deg); } }
    @keyframes mc-fadeIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    .mc-fade-in { animation: mc-fadeIn 0.4s ease forwards; }
    .mc-counsel-card { transition: box-shadow 0.3s ease, transform 0.2s ease; min-width: 0; max-width: 100%; }
    .mc-counsel-card:hover { transform: translateY(-2px); }
    .mc-counsel-card[data-winner="true"] { box-shadow: 0 0 0 2px var(--tap-color-primary, #3b82f6); }
    .mc-grid-child { min-width: 0; max-width: 100%; }
    .mc-error-text {
      overflow-wrap: anywhere;
      word-break: break-word;
      white-space: pre-wrap;
      min-width: 0;
    }
  `;
  document.head.appendChild(style);
}

// ─── Phase Indicator ─────────────────────────────────────────────────────────

function PhaseIndicator({ phase }: { phase: CourtPhase }) {
  const isActive = !['intake', 'verdict', 'reveal'].includes(phase);
  return (
    <div style={styles.phaseIndicator} className="mc-fade-in">
      {isActive && <span style={styles.spinner} />}
      {courtLanguageForPhase(phase)}
    </div>
  );
}

// ─── Counsel Card ────────────────────────────────────────────────────────────

function CounselCard({ seat, isWinner, revealed }: {
  seat: CourtCase['counsel'][0];
  isWinner: boolean;
  revealed: boolean;
}) {
  const { id, status, revealedModel } = seat;

  return (
    <Card className="mc-counsel-card mc-fade-in" data-winner={isWinner ? 'true' : undefined}>
      <CardHeader>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <CardTitle>Counsel {id}</CardTitle>
          {status.phase === 'complete' && (
            <Badge variant={isWinner ? 'default' : 'secondary'}>
              {status.brief.confidence}/100
            </Badge>
          )}
          {status.phase === 'running' && <Badge variant="outline">Deliberating...</Badge>}
          {status.phase === 'error' && <Badge variant="destructive">Error</Badge>}
        </div>
      </CardHeader>
      <CardContent>
        {status.phase === 'pending' && (
          <CardDescription>Awaiting summons</CardDescription>
        )}
        {status.phase === 'running' && (
          <CardDescription><span style={styles.spinner} /> Composing brief...</CardDescription>
        )}
        {status.phase === 'complete' && (
          <>
            <p style={{ fontWeight: 600, marginBottom: '8px' }}>{status.brief.position}</p>
            <CardDescription>{status.brief.shortAnswer}</CardDescription>
            <div style={{ marginTop: '12px' }}>
              <p style={{ fontSize: '12px', fontWeight: 600, marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.7 }}>
                Key Claims
              </p>
              {status.brief.keyClaims.slice(0, 3).map((c, i) => (
                <div key={i} style={{ fontSize: '13px', marginBottom: '6px', paddingLeft: '8px', borderLeft: '2px solid var(--tap-color-border, #333)' }}>
                  {c.claim}
                </div>
              ))}
            </div>
          </>
        )}
        {status.phase === 'error' && (
          <Alert variant="destructive">
            <p style={{ fontWeight: 600 }}>{courtLanguageForError(status.errorKind)}</p>
            {status.errorKind === 'unavailable' && (
              <p style={{ marginTop: '8px', fontSize: '13px' }}>Configure a compatible provider in TAP and retry.</p>
            )}
            <details style={{ marginTop: '12px' }}>
              <summary style={{ fontSize: '12px', cursor: 'pointer', opacity: 0.8 }}>Technical details</summary>
              <div className="mc-error-text" style={{ marginTop: '8px', fontSize: '11px', fontFamily: 'var(--tap-font-mono, monospace)', background: 'var(--tap-color-muted, rgba(255,255,255,0.05))', padding: '8px', borderRadius: '4px' }}>
                {status.message}
              </div>
            </details>
          </Alert>
        )}
        {revealed && (
          <div style={{ marginTop: '12px', paddingTop: '8px', borderTop: '1px solid var(--tap-color-border, #333)' }}>
            <p style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.1em', opacity: 0.5, marginBottom: '4px' }}>
              Model Identity
            </p>
            <p style={{ fontSize: '13px', fontFamily: 'var(--tap-font-mono, monospace)' }}>
              {revealedModel ?? 'Unknown'}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Prosecutor Section ──────────────────────────────────────────────────────

function ProsecutorSection({ prosecutor }: { prosecutor: CourtCase['prosecutor'] }) {
  if (prosecutor.phase === 'pending') return null;

  return (
    <div style={styles.section} className="mc-fade-in">
      <H3>⚔ Prosecutor</H3>
      {prosecutor.phase === 'running' && (
        <Card><CardContent><span style={styles.spinner} /> Examining the record...</CardContent></Card>
      )}
      {prosecutor.phase === 'complete' && (
        <Card>
          <CardContent>
            <div style={{ marginBottom: '12px' }}>
              <Badge variant="destructive">Strongest Objection</Badge>
              <p style={{ marginTop: '8px', fontWeight: 500 }}>{prosecutor.record.strongestObjection}</p>
            </div>
            <div style={{ marginBottom: '12px' }}>
              <Badge variant="outline">Shared Blind Spot</Badge>
              <p style={{ marginTop: '8px', fontStyle: 'italic' }}>{prosecutor.record.sharedBlindSpot}</p>
            </div>
            {prosecutor.record.objections.slice(0, 4).map((obj, i) => (
              <div key={i} style={{ padding: '8px 0', borderTop: '1px solid var(--tap-color-border, #333)', fontSize: '13px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontWeight: 600 }}>[Counsel {obj.targetCounsel}]</span>
                  <Badge variant="outline">{obj.severity}/100</Badge>
                </div>
                <p style={{ marginTop: '4px' }}>{obj.objection}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      {prosecutor.phase === 'error' && (
        <Alert variant="destructive">
          <p style={{ fontWeight: 600 }}>Prosecution suspended</p>
          <details style={{ marginTop: '12px' }}>
            <summary style={{ fontSize: '12px', cursor: 'pointer', opacity: 0.8 }}>Technical details</summary>
            <div className="mc-error-text" style={{ marginTop: '8px', fontSize: '11px', fontFamily: 'var(--tap-font-mono, monospace)', background: 'var(--tap-color-muted, rgba(255,255,255,0.05))', padding: '8px', borderRadius: '4px' }}>
              {prosecutor.message}
            </div>
          </details>
        </Alert>
      )}
    </div>
  );
}

// ─── Defender Section ──────────────────────────────────────────────────────────

function DefenderSection({ defender }: { defender: CourtCase['defender'] }) {
  if (defender.phase === 'pending') return null;

  return (
    <div style={styles.section} className="mc-fade-in">
      <H3>🛡 Defender</H3>
      {defender.phase === 'running' && (
        <Card><CardContent><span style={styles.spinner} /> Rebutting the prosecution...</CardContent></Card>
      )}
      {defender.phase === 'complete' && (
        <Card>
          <CardContent>
            <div style={{ marginBottom: '12px' }}>
              <Badge variant="default">Strongest Rebuttal</Badge>
              <p style={{ marginTop: '8px', fontWeight: 500 }}>{defender.record.strongestRebuttal}</p>
            </div>
            {defender.record.concessions.length > 0 && (
              <div style={{ marginBottom: '12px' }}>
                <p style={{ fontSize: '12px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.7, marginBottom: '4px' }}>
                  Concessions
                </p>
                {defender.record.concessions.map((c, i) => (
                  <div key={i} style={{ fontSize: '13px', marginBottom: '6px', paddingLeft: '8px', borderLeft: '2px solid var(--tap-color-border, #333)' }}>
                    {c}
                  </div>
                ))}
              </div>
            )}
            <div style={{ marginBottom: '12px' }}>
              <Badge variant="outline">What Survives</Badge>
              <p style={{ marginTop: '8px', fontStyle: 'italic' }}>{defender.record.whatSurvives}</p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '16px', paddingTop: '16px', borderTop: '1px solid var(--tap-color-border, #333)' }}>
              <span style={{ fontSize: '13px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.7 }}>
                Recommendation:
              </span>
              <Badge variant={defender.record.recommendation !== 'NONE' ? 'secondary' : 'destructive'}>
                {defender.record.recommendation !== 'NONE' ? `Counsel ${defender.record.recommendation}` : 'None'}
              </Badge>
            </div>
          </CardContent>
        </Card>
      )}
      {defender.phase === 'error' && (
        <Alert variant="destructive">
          <p style={{ fontWeight: 600 }}>Defender failed to appear</p>
          <details style={{ marginTop: '12px' }}>
            <summary style={{ fontSize: '12px', cursor: 'pointer', opacity: 0.8 }}>Technical details</summary>
            <div className="mc-error-text" style={{ marginTop: '8px', fontSize: '11px', fontFamily: 'var(--tap-font-mono, monospace)', background: 'var(--tap-color-muted, rgba(255,255,255,0.05))', padding: '8px', borderRadius: '4px' }}>
              {defender.message}
            </div>
          </details>
        </Alert>
      )}
    </div>
  );
}

// ─── Jury Section ────────────────────────────────────────────────────────────

function JurySection({ jury }: { jury: CourtCase['jury'] }) {
  const recommendation = getJuryRecommendation(jury);
  const voteSummary = getVoteSummary(jury);
  const hasCompleted = jury.some(j => j.status.phase === 'complete');

  return (
    <div style={styles.section} className="mc-fade-in">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <H3>The Jury</H3>
        {hasCompleted && recommendation && (
          <Badge variant="default">Recommends Counsel {recommendation} ({voteSummary})</Badge>
        )}
      </div>
      <div style={styles.juryGrid}>
        {jury.map((juror, i) => (
          <Card key={i} className="mc-fade-in">
            <CardHeader>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <CardTitle>{juror.definition.name}</CardTitle>
                {juror.status.phase === 'complete' && (
                  <Badge variant="secondary">{juror.status.verdict.score}/100</Badge>
                )}
              </div>
              <CardDescription>{juror.definition.mandate}</CardDescription>
            </CardHeader>
            <CardContent>
              {juror.status.phase === 'running' && (
                <p style={{ fontSize: '13px' }}><span style={styles.spinner} /> Deliberating...</p>
              )}
              {juror.status.phase === 'complete' && (
                <>
                  <p style={{ fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>
                    Prefers Counsel {juror.status.verdict.preferredCounsel}
                  </p>
                  <p style={{ fontSize: '13px', marginBottom: '8px' }}>
                    "{juror.status.verdict.strongestReason}"
                  </p>
                  <p style={{ fontSize: '12px', opacity: 0.7 }}>
                    Fatal weakness: {juror.status.verdict.fatalWeakness}
                  </p>
                </>
              )}
              {juror.status.phase === 'error' && (
                <div style={{ color: 'var(--tap-color-destructive, #ef4444)' }}>
                  <p style={{ fontSize: '13px', fontWeight: 600 }}>{courtLanguageForJurorError(juror.status.errorKind)}</p>
                  <details style={{ marginTop: '8px' }}>
                    <summary style={{ fontSize: '12px', cursor: 'pointer', opacity: 0.8 }}>Technical details</summary>
                    <div className="mc-error-text" style={{ marginTop: '4px', fontSize: '11px', fontFamily: 'var(--tap-font-mono, monospace)', background: 'var(--tap-color-muted, rgba(255,255,255,0.05))', padding: '6px', borderRadius: '4px', color: 'inherit' }}>
                      {juror.status.message}
                    </div>
                  </details>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

// ─── Score Dimension Bar ─────────────────────────────────────────────────────

function ScoreBar({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div style={styles.scoreDimension}>
        <span>{label}</span>
        <span style={{ fontFamily: 'var(--tap-font-mono, monospace)', fontWeight: 600 }}>{value}</span>
      </div>
      <div style={{ background: 'var(--tap-color-border, #333)', borderRadius: '2px', height: '4px', overflow: 'hidden' }}>
        <div
          style={{
            ...styles.scoreBar,
            width: `${value}%`,
            background: value >= 85 ? 'var(--tap-color-primary, #3b82f6)' : value >= 70 ? 'var(--tap-color-warning, #eab308)' : 'var(--tap-color-destructive, #ef4444)',
          }}
        />
      </div>
    </div>
  );
}

// ─── Judge Verdict Section ───────────────────────────────────────────────────

function JudgeSection({ judge, juryRec }: { judge: CourtCase['judge']; juryRec: SeatId | null }) {
  if (judge.phase === 'pending') return null;

  return (
    <div style={styles.section} className="mc-fade-in">
      <H3>🔨 Final Judgment</H3>
      {judge.phase === 'running' && (
        <Card><CardContent><span style={styles.spinner} /> The Judge is deliberating...</CardContent></Card>
      )}
      {judge.phase === 'complete' && (
        <Card>
          <CardHeader>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <CardTitle>Winner: Counsel {judge.verdict.winner}</CardTitle>
              <Badge variant="default">
                {judge.verdict.ranking.find(r => r.counsel === judge.verdict.winner)?.totalScore ?? '?'}/100
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            {/* Scores */}
            {(() => {
              const winnerScore = judge.verdict.ranking.find(r => r.counsel === judge.verdict.winner);
              if (!winnerScore) return null;
              return (
                <div style={{ marginBottom: '16px' }}>
                  <ScoreBar label="Evidence" value={winnerScore.evidence} />
                  <ScoreBar label="Logic" value={winnerScore.logic} />
                  <ScoreBar label="Relevance" value={winnerScore.relevance} />
                  <ScoreBar label="Calibration" value={winnerScore.calibration} />
                  <ScoreBar label="Objection Survival" value={winnerScore.objectionSurvival} />
                </div>
              );
            })()}

            {/* Jury disagreement */}
            {!judge.verdict.agreesWithJury && juryRec && (
              <Alert>
                <p style={{ fontWeight: 600 }}>⚠️ Jury Disagreement</p>
                <p>The jury recommended Counsel {judge.verdict.juryRecommendation}. The Court chose Counsel {judge.verdict.winner} because:</p>
                <p style={{ fontStyle: 'italic' }}>{judge.verdict.whyWinnerWon}</p>
              </Alert>
            )}

            {/* Majority Opinion */}
            <div style={{ marginTop: '16px' }}>
              <p style={{ fontSize: '12px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.7, marginBottom: '4px' }}>
                Majority Opinion
              </p>
              <p style={{ fontSize: '14px' }}>{judge.verdict.majorityOpinion}</p>
            </div>

            {/* Dissent */}
            <div style={{ marginTop: '16px', padding: '12px', borderRadius: '8px', background: 'var(--tap-color-muted, rgba(255,255,255,0.05))' }}>
              <p style={{ fontSize: '12px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.7, marginBottom: '4px' }}>
                Dissent
              </p>
              <p style={{ fontSize: '14px', fontStyle: 'italic' }}>{judge.verdict.dissent}</p>
            </div>

            {/* Surviving objections */}
            {judge.verdict.survivingObjections.length > 0 && (
              <div style={{ marginTop: '12px' }}>
                <p style={{ fontSize: '12px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.7, marginBottom: '4px' }}>
                  Surviving Objections
                </p>
                {judge.verdict.survivingObjections.map((o, i) => (
                  <p key={i} style={{ fontSize: '13px', paddingLeft: '8px', borderLeft: '2px solid var(--tap-color-destructive, #ef4444)', marginBottom: '4px' }}>
                    {o}
                  </p>
                ))}
              </div>
            )}

            {/* Remaining uncertainty */}
            {judge.verdict.remainingUncertainty && (
              <div style={{ marginTop: '12px' }}>
                <p style={{ fontSize: '12px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.7, marginBottom: '4px' }}>
                  Remaining Uncertainty
                </p>
                <p style={{ fontSize: '13px', opacity: 0.8 }}>{judge.verdict.remainingUncertainty}</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}
      {judge.phase === 'error' && (
        <Alert variant="destructive">
          <p style={{ fontWeight: 600 }}>Judge could not issue a ruling</p>
          <details style={{ marginTop: '12px' }}>
            <summary style={{ fontSize: '12px', cursor: 'pointer', opacity: 0.8 }}>Technical details</summary>
            <div className="mc-error-text" style={{ marginTop: '8px', fontSize: '11px', fontFamily: 'var(--tap-font-mono, monospace)', background: 'var(--tap-color-muted, rgba(255,255,255,0.05))', padding: '8px', borderRadius: '4px' }}>
              {judge.message}
            </div>
          </details>
        </Alert>
      )}
    </div>
  );
}

// ─── Main App Component ──────────────────────────────────────────────────────

function ModelCourtApp({ context }: { context: TapFederatedSurfaceMountContext }) {
  const [question, setQuestion] = useState('');
  const [juryMode, setJuryMode] = useState<JuryMode>('balanced');
  const [customJurors, setCustomJurors] = useState<JurorDefinition[]>([]);
  const [courtCase, setCourtCase] = useState<CourtCase | null>(null);
  const [capabilities, setCapabilities] = useState(() =>
    probeCapabilities(context.workspaceId, context.channelId)
  );
  const [chatFiled, setChatFiled] = useState(false);
  const [hostileInput, setHostileInput] = useState('');
  const [hostileResult, setHostileResult] = useState<HostileWitnessResult | null>(null);
  const [hostileLoading, setHostileLoading] = useState(false);
  const [executionChannel, setExecutionChannel] = useState<{ id: string; name: string } | null>(null);
  const runLock = useRef(false);

  useEffect(() => {
    injectGlobalStyles();
  }, []);

  const handleConvene = useCallback(async () => {
    if (runLock.current) return;
    if (!question.trim()) return;

    runLock.current = true;
    setChatFiled(false);
    setHostileResult(null);

    const wid = context.workspaceId ?? '';
    let cid = context.channelId ?? '';
    let cname = '';

    if (!cid && sdk.channels) {
      try {
        const { rooms } = await sdk.channels.list({ workspaceId: wid });
        const usable = rooms.find(r => !r.archived) || rooms[0];
        if (usable) {
          cid = usable.roomId;
          cname = (usable as any).name || (usable as any).displayName || usable.roomId;
        }
      } catch (e) {
        console.warn('Failed to list channels:', e);
      }
    }

    if (!cid) {
      alert('Model Court needs at least one TAP channel to convene.');
      runLock.current = false;
      return;
    }

    setExecutionChannel({ id: cid, name: cname || cid });

    try {
      await runFullDeliberation(
        question.trim(),
        juryMode,
        juryMode === 'custom' ? customJurors : null,
        wid,
        cid,
        (updated) => setCourtCase({ ...updated }),
      );
    } catch (e) {
      console.error('Deliberation error:', e);
      setCourtCase(prev => {
        if (!prev) return null;
        return {
          ...prev,
          running: false,
          fatalProviderError: {
            errorKind: 'unknown',
            message: e instanceof Error ? e.message : String(e),
          }
        };
      });
    } finally {
      runLock.current = false;
    }
  }, [question, juryMode, customJurors, context]);

  const handleReveal = useCallback(() => {
    if (!courtCase) return;
    setCourtCase({ ...courtCase, modelsRevealed: true, phase: 'reveal' });
  }, [courtCase]);

  const handleFileToChatAction = useCallback(async () => {
    if (!courtCase) return;
    const success = await fileVerdictToChat(courtCase);
    setChatFiled(success);
  }, [courtCase]);

  const handleHostileWitness = useCallback(async () => {
    if (!courtCase || !hostileInput.trim()) return;
    setHostileLoading(true);
    const result = await evaluateHostileWitness(
      context.workspaceId ?? '',
      context.channelId ?? '',
      courtCase,
      hostileInput.trim(),
    );
    setHostileResult(result);
    setHostileLoading(false);
  }, [courtCase, hostileInput, context]);

  const handleAddCustomJuror = useCallback(() => {
    if (customJurors.length >= getMaxJurorCount()) return;
    setCustomJurors([...customJurors, { name: '', mandate: '' }]);
  }, [customJurors]);

  const handleUpdateCustomJuror = useCallback((index: number, field: keyof JurorDefinition, value: string) => {
    const updated = [...customJurors];
    updated[index] = { ...updated[index], [field]: value };
    setCustomJurors(updated);
  }, [customJurors]);

  const handleRemoveCustomJuror = useCallback((index: number) => {
    setCustomJurors(customJurors.filter((_, i) => i !== index));
  }, [customJurors]);

  const isRunning = courtCase?.running ?? false;
  const showIntake = !courtCase || courtCase.phase === 'intake';
  const showCouncil = courtCase && courtCase.phase !== 'intake';
  const showJury = courtCase && ['jury-deliberating', 'jury-returned', 'judge-deliberating', 'verdict', 'reveal'].includes(courtCase.phase);
  const showJudge = courtCase && ['judge-deliberating', 'verdict', 'reveal'].includes(courtCase.phase);
  const showActions = courtCase && courtCase.phase === 'verdict' && !courtCase.modelsRevealed;
  const showPostVerdict = courtCase && (courtCase.phase === 'verdict' || courtCase.phase === 'reveal') && courtCase.judge.phase === 'complete';

  const validBriefsCount = courtCase ? courtCase.counsel.filter(s => s.status.phase === 'complete').length : 0;
  const isDegraded = courtCase && courtCase.phase !== 'intake' && courtCase.phase !== 'seating-council' && courtCase.phase !== 'opening-briefs' && validBriefsCount === 1;

  return (
    <div style={styles.container} data-component="ModelCourt" data-testid="model-court-surface">
      {/* Header */}
      <div style={styles.header}>
        <div>
          <H1>Model Court</H1>
          <p style={styles.tagline}>
            {courtCase?.judge.phase === 'complete' 
              ? "Don't trust one model. Put the answer on trial." 
              : "Single-model runtime validation"}
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          {courtCase && (
            <div style={styles.caseId}>CASE #{String(courtCase.caseNumber).padStart(4, '0')}</div>
          )}
          {executionChannel && executionChannel.name && (
            <div style={{ fontSize: '11px', opacity: 0.5, marginTop: '4px' }}>
              Courtroom: #{executionChannel.name}
            </div>
          )}
        </div>
      </div>

      {/* Capability warning */}
      {!capabilities.specialistAvailable && (
        <Alert>
          <p>⚠️ The Court lacks authority to summon specialists. Specialist capabilities are not available in this context.</p>
          <CardDescription>The miniapp requires specialist permissions to be granted. Go to your installed miniapp settings and grant permissions.</CardDescription>
        </Alert>
      )}

      {/* Phase indicator */}
      {courtCase && courtCase.phase !== 'intake' && !courtCase.fatalProviderError && (
        <PhaseIndicator phase={courtCase.phase} />
      )}

      {/* Global Circuit Breaker */}
      {courtCase && courtCase.fatalProviderError && (
        <div style={styles.section} className="mc-fade-in">
          <Alert variant="destructive" style={{ borderLeft: '4px solid var(--tap-color-destructive, #ef4444)' }}>
            <p style={{ fontWeight: 600, fontSize: '16px' }}>COURT ADJOURNED</p>
            <p style={{ marginTop: '8px' }}>
              {courtCase.fatalProviderError.errorKind === 'billing' 
                ? 'Provider unavailable: Insufficient credits.' 
                : 'Model provider configuration is unavailable.'}
            </p>
            <details style={{ marginTop: '12px' }}>
              <summary style={{ fontSize: '12px', cursor: 'pointer', opacity: 0.8 }}>Technical details</summary>
              <div className="mc-error-text" style={{ marginTop: '8px', fontSize: '11px', fontFamily: 'var(--tap-font-mono, monospace)', background: 'var(--tap-color-muted, rgba(255,255,255,0.05))', padding: '8px', borderRadius: '4px' }}>
                {courtCase.fatalProviderError.message}
              </div>
            </details>
          </Alert>
        </div>
      )}

      {/* Case Intake */}
      {showIntake && (
        <div style={styles.section} className="mc-fade-in">
          <Card>
            <CardHeader>
              <CardTitle>Present Your Case</CardTitle>
              <CardDescription>Enter a question for the Court to deliberate. Three independent Counsel will analyze it, a Prosecutor will attack, a Jury will advise, and a blind Judge will rule.</CardDescription>
            </CardHeader>
            <CardContent>
              <Textarea
                placeholder="Should AI agents autonomously deploy production code?"
                value={question}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setQuestion(e.target.value)}
                rows={3}
                style={{ marginBottom: '16px', width: '100%' }}
              />

              <p style={{ fontSize: '12px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.7, marginBottom: '8px' }}>
                Jury Mode
              </p>
              <div style={styles.modeSelector}>
                {(['balanced', 'startup', 'chaos', 'custom'] as JuryMode[]).map(mode => (
                  <Button
                    key={mode}
                    variant={juryMode === mode ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => {
                      setJuryMode(mode);
                      if (mode !== 'custom') {
                        setCustomJurors([]);
                      } else if (customJurors.length === 0) {
                        setCustomJurors([
                          { name: '', mandate: '' },
                          { name: '', mandate: '' },
                          { name: '', mandate: '' },
                        ]);
                      }
                    }}
                  >
                    {mode.charAt(0).toUpperCase() + mode.slice(1)}
                  </Button>
                ))}
              </div>

              {/* Jury preview */}
              {juryMode !== 'custom' && (
                <div style={{ fontSize: '13px', opacity: 0.7, marginBottom: '16px' }}>
                  Jury: {getJurorPool(juryMode).slice(0, getDefaultJurorCount()).map(j => j.name).join(' · ')}
                </div>
              )}

              {/* Custom juror editor */}
              {juryMode === 'custom' && (
                <div style={{ marginBottom: '16px' }}>
                  {customJurors.map((juror, i) => (
                    <div key={i} style={{ display: 'flex', gap: '8px', marginBottom: '8px', alignItems: 'center' }}>
                      <input
                        type="text"
                        placeholder="Juror name"
                        value={juror.name}
                        onChange={e => handleUpdateCustomJuror(i, 'name', e.target.value)}
                        style={{ flex: '0 0 120px', padding: '6px 8px', borderRadius: '6px', border: '1px solid var(--tap-color-border, #333)', background: 'transparent', color: 'inherit', fontSize: '13px' }}
                      />
                      <input
                        type="text"
                        placeholder="What should this juror care about?"
                        value={juror.mandate}
                        onChange={e => handleUpdateCustomJuror(i, 'mandate', e.target.value)}
                        style={{ flex: 1, padding: '6px 8px', borderRadius: '6px', border: '1px solid var(--tap-color-border, #333)', background: 'transparent', color: 'inherit', fontSize: '13px' }}
                      />
                      <Button variant="outline" size="sm" onClick={() => handleRemoveCustomJuror(i)}>✕</Button>
                    </div>
                  ))}
                  {customJurors.length < getMaxJurorCount() && (
                    <Button variant="outline" size="sm" onClick={handleAddCustomJuror}>+ Add Juror</Button>
                  )}
                </div>
              )}

              <Button
                onClick={handleConvene}
                disabled={!question.trim() || isRunning || !capabilities.specialistAvailable}
                size="lg"
                style={{ width: '100%' }}
              >
                {isRunning ? 'Court In Session...' : 'Convene Court'}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Council Briefs */}
      {showCouncil && courtCase && (
        <div style={styles.section} className="mc-fade-in">
          {isDegraded && (
            <Alert variant="warning" style={{ marginBottom: '16px', borderLeft: '4px solid var(--tap-color-warning, #eab308)' }}>
              <p style={{ fontWeight: 600 }}>⚠️ Degraded Deliberation</p>
              <p style={{ fontSize: '13px' }}>Only one Counsel returned a valid brief. The Court is proceeding in a degraded state.</p>
            </Alert>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <H3>Council Briefs</H3>
            {!courtCase.modelsRevealed && (
              <Badge variant="outline">Models hidden until judgment</Badge>
            )}
          </div>
          <div style={styles.counselGrid}>
            {courtCase.counsel.map(seat => (
              <CounselCard
                key={seat.id}
                seat={seat}
                isWinner={courtCase.judge.phase === 'complete' && courtCase.judge.verdict.winner === seat.id}
                revealed={courtCase.modelsRevealed}
              />
            ))}
          </div>
        </div>
      )}

      {/* Zero Counsel UX */}
      {courtCase && courtCase.counselFailed && (
        <div style={styles.section} className="mc-fade-in">
          <Alert style={{ textAlign: 'center', padding: '24px' }}>
            <p style={{ fontWeight: 600, fontSize: '16px', marginBottom: '8px' }}>COURT CANNOT PROCEED</p>
            <p style={{ marginBottom: '16px' }}>No Counsel submitted an admissible brief.</p>
            <Button onClick={handleConvene} size="lg">
              Retry Case
            </Button>
          </Alert>
        </div>
      )}

      {/* Prosecutor */}
      {showCouncil && courtCase && !courtCase.counselFailed && courtCase.prosecutor.phase !== 'pending' && (
        <ProsecutorSection prosecutor={courtCase.prosecutor} />
      )}

      {/* Defender */}
      {showCouncil && courtCase && !courtCase.counselFailed && courtCase.defender.phase !== 'pending' && (
        <DefenderSection defender={courtCase.defender} />
      )}

      {/* Jury */}
      {showJury && courtCase && !courtCase.counselFailed && (
        <JurySection jury={courtCase.jury} />
      )}

      {/* Judge */}
      {showJudge && courtCase && !courtCase.counselFailed && (
        <JudgeSection
          judge={courtCase.judge}
          juryRec={getJuryRecommendation(courtCase.jury)}
        />
      )}

      {/* Post-verdict actions */}
      {showActions && !courtCase.counselFailed && (
        <div style={styles.actionBar} className="mc-fade-in">
          <Button onClick={handleReveal} size="lg">
            🎭 Unmask the Counsel
          </Button>
        </div>
      )}

      {showPostVerdict && courtCase && !courtCase.counselFailed && (
        <div style={styles.actionBar} className="mc-fade-in">
          {courtCase.modelsRevealed && (
            <>
              <Button
                onClick={handleFileToChatAction}
                disabled={chatFiled || !capabilities.chatAvailable}
                variant={chatFiled ? 'outline' : 'default'}
              >
                {chatFiled ? '✓ Verdict Filed' : '📋 File Verdict to Chat'}
              </Button>
              {!capabilities.chatAvailable && (
                <p style={{ fontSize: '12px', opacity: 0.6 }}>Verdict ready. Filing authority not granted.</p>
              )}
            </>
          )}
          <Button
            variant="outline"
            onClick={() => {
              setCourtCase(null);
              setChatFiled(false);
              setHostileResult(null);
              setHostileInput('');
            }}
          >
            New Case
          </Button>
        </div>
      )}

      {/* Hostile Witness (stretch) */}
      {showPostVerdict && courtCase && courtCase.modelsRevealed && (
        <div style={{ ...styles.section, marginTop: '32px' }} className="mc-fade-in">
          <Card>
            <CardHeader>
              <CardTitle>⚡ Hostile Witness</CardTitle>
              <CardDescription>Challenge the verdict. Submit new evidence or assert a claim — the Court will determine if it has evidentiary weight.</CardDescription>
            </CardHeader>
            <CardContent>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  placeholder={`"But I KNOW rollback is impossible."`}
                  value={hostileInput}
                  onChange={e => setHostileInput(e.target.value)}
                  style={{ flex: 1, padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--tap-color-border, #333)', background: 'transparent', color: 'inherit', fontSize: '14px' }}
                />
                <Button
                  onClick={handleHostileWitness}
                  disabled={!hostileInput.trim() || hostileLoading}
                >
                  {hostileLoading ? 'Evaluating...' : 'Submit'}
                </Button>
              </div>

              {hostileResult && (
                <div style={{ marginTop: '16px', padding: '16px', borderRadius: '8px', background: 'var(--tap-color-muted, rgba(255,255,255,0.05))' }}>
                  <p style={{ fontSize: '12px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '8px' }}>
                    Hostile Witness Statement
                  </p>
                  <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                    <Badge variant={hostileResult.evidentiaryStatus === 'unsupported' ? 'destructive' : hostileResult.evidentiaryStatus === 'supported' ? 'default' : 'outline'}>
                      {hostileResult.evidentiaryStatus}
                    </Badge>
                    <Badge variant="outline">
                      Effect on verdict: {hostileResult.effectOnVerdict}
                    </Badge>
                  </div>
                  <p style={{ fontSize: '14px' }}>{hostileResult.reasoning}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

// ─── Mount Function ──────────────────────────────────────────────────────────

export function mount(
  container: HTMLElement,
  context: TapFederatedSurfaceMountContext,
): TapFederatedSurfaceMount {
  const stopAppearanceSync = installMiniAppAppearanceSync();
  const root = createRoot(container);
  root.render(<ModelCourtApp context={context} />);
  let mounted = true;
  return {
    unmount() {
      if (!mounted) return;
      mounted = false;
      stopAppearanceSync();
      root.unmount();
    },
  };
}

export default Object.freeze({ mount, surfaceTarget: 'desktop' as const });
