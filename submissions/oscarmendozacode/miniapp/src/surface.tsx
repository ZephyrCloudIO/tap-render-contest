import type {
  TapFederatedSurfaceMount,
  TapFederatedSurfaceMountContext,
} from '@theaiplatform/miniapp-sdk/surface';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  MiniAppMetric,
  MiniAppMetricLabel,
  MiniAppMetricValue,
  MiniAppPageHeader,
  MiniAppPageHeaderContent,
  MiniAppPageHeaderDescription,
  MiniAppPageHeaderTitle,
  MiniAppStatusBar,
} from '@theaiplatform/miniapp-sdk/ui';
import '@theaiplatform/miniapp-sdk/ui/styles.css';
import { installMiniAppAppearanceSync } from '@theaiplatform/miniapp-sdk/web';
import { useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';

type Player = 'X' | 'O';
type Cell = Player | null;
type Board = readonly Cell[];

const EMPTY_BOARD: Board = Object.freeze([
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
]);

const WINNING_LINES: readonly (readonly [number, number, number])[] = Object.freeze([
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
]);

type Outcome =
  | { readonly kind: 'playing'; readonly turn: Player }
  | { readonly kind: 'win'; readonly winner: Player; readonly line: readonly number[] }
  | { readonly kind: 'draw' };

/** Derive the outcome from the board alone — no duplicated game state to fall out of sync. */
function evaluate(board: Board, turn: Player): Outcome {
  for (const line of WINNING_LINES) {
    const [a, b, c] = line;
    const mark = board[a];
    if (mark !== null && mark === board[b] && mark === board[c]) {
      return { kind: 'win', winner: mark, line };
    }
  }
  if (board.every((cell) => cell !== null)) return { kind: 'draw' };
  return { kind: 'playing', turn };
}

type Scores = Readonly<Record<'X' | 'O' | 'draws', number>>;

const NO_SCORES: Scores = Object.freeze({ X: 0, O: 0, draws: 0 });

function statusLine(outcome: Outcome): string {
  if (outcome.kind === 'win') return `${outcome.winner} wins`;
  if (outcome.kind === 'draw') return 'Draw — nobody wins this one';
  return `${outcome.turn} to play`;
}

function TicTacToeSurface({
  context,
}: Readonly<{ context: TapFederatedSurfaceMountContext }>) {
  const [board, setBoard] = useState<Board>(EMPTY_BOARD);
  const [turn, setTurn] = useState<Player>('X');
  const [scores, setScores] = useState<Scores>(NO_SCORES);

  const outcome = evaluate(board, turn);
  const gameOver = outcome.kind !== 'playing';

  const play = useCallback(
    (index: number) => {
      // Guard here rather than only disabling the button: keyboard and assistive
      // tech can still reach a cell, and a settled game must stay settled.
      if (board[index] !== null) return;
      if (evaluate(board, turn).kind !== 'playing') return;

      const next = board.map((cell, i) => (i === index ? turn : cell));
      const nextOutcome = evaluate(next, turn === 'X' ? 'O' : 'X');

      setBoard(next);
      setTurn((current) => (current === 'X' ? 'O' : 'X'));

      if (nextOutcome.kind === 'win') {
        setScores((s) => ({ ...s, [nextOutcome.winner]: s[nextOutcome.winner] + 1 }));
      } else if (nextOutcome.kind === 'draw') {
        setScores((s) => ({ ...s, draws: s.draws + 1 }));
      }
    },
    [board, turn],
  );

  const newRound = useCallback(() => {
    setBoard(EMPTY_BOARD);
    setTurn('X');
  }, []);

  const resetAll = useCallback(() => {
    setBoard(EMPTY_BOARD);
    setTurn('X');
    setScores(NO_SCORES);
  }, []);

  const winningLine = outcome.kind === 'win' ? outcome.line : [];

  return (
    <Card data-component="TicTacToeSurface" data-testid="tic-tac-toe-surface">
      <CardHeader>
        <MiniAppPageHeader>
          <MiniAppPageHeaderContent>
            <MiniAppPageHeaderTitle>Tic Tac Toe</MiniAppPageHeaderTitle>
            <MiniAppPageHeaderDescription>
              Two players, one board, no permissions required.
            </MiniAppPageHeaderDescription>
          </MiniAppPageHeaderContent>
        </MiniAppPageHeader>
      </CardHeader>

      <CardContent>
        <MiniAppStatusBar
          tone={outcome.kind === 'win' ? 'success' : 'neutral'}
          data-testid="game-status"
        >
          {statusLine(outcome)}
        </MiniAppStatusBar>

        <div
          role="grid"
          aria-label="Tic tac toe board"
          data-testid="board"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: '0.5rem',
            marginTop: '1rem',
            maxWidth: '18rem',
          }}
        >
          {board.map((cell, index) => {
            const isWinning = winningLine.includes(index);
            return (
              <Button
                // Board positions are fixed and never reordered, so the index is
                // a stable identity here.
                key={index}
                role="gridcell"
                variant={isWinning ? 'default' : cell ? 'secondary' : 'outline'}
                onClick={() => play(index)}
                disabled={cell !== null || gameOver}
                aria-label={
                  cell
                    ? `Square ${index + 1}, taken by ${cell}`
                    : `Square ${index + 1}, empty`
                }
                data-testid={`cell-${index}`}
                style={{
                  aspectRatio: '1 / 1',
                  height: 'auto',
                  width: '100%',
                  fontSize: '1.75rem',
                  fontWeight: 600,
                }}
              >
                {cell ?? ''}
              </Button>
            );
          })}
        </div>

        <div
          style={{
            display: 'flex',
            gap: '1.5rem',
            marginTop: '1.25rem',
            flexWrap: 'wrap',
          }}
        >
          <MiniAppMetric data-testid="score-x">
            <MiniAppMetricLabel>X</MiniAppMetricLabel>
            <MiniAppMetricValue>{scores.X}</MiniAppMetricValue>
          </MiniAppMetric>
          <MiniAppMetric data-testid="score-o">
            <MiniAppMetricLabel>O</MiniAppMetricLabel>
            <MiniAppMetricValue>{scores.O}</MiniAppMetricValue>
          </MiniAppMetric>
          <MiniAppMetric data-testid="score-draws">
            <MiniAppMetricLabel>Draws</MiniAppMetricLabel>
            <MiniAppMetricValue>{scores.draws}</MiniAppMetricValue>
          </MiniAppMetric>
        </div>
      </CardContent>

      <CardFooter style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
        <Button onClick={newRound} disabled={board === EMPTY_BOARD} data-testid="new-round">
          New round
        </Button>
        <Button variant="ghost" onClick={resetAll} data-testid="reset-all">
          Reset scores
        </Button>
        <Badge variant="secondary" title={`Release ${context.releaseId}`}>
          {context.contributionId}
        </Badge>
      </CardFooter>
    </Card>
  );
}

export function mount(
  container: HTMLElement,
  context: TapFederatedSurfaceMountContext,
): TapFederatedSurfaceMount {
  const stopAppearanceSync = installMiniAppAppearanceSync();
  const root = createRoot(container);
  root.render(<TicTacToeSurface context={context} />);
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
