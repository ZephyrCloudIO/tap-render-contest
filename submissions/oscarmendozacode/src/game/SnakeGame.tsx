import type { TapFederatedSurfaceMountContext } from '@theaiplatform/miniapp-sdk/surface';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@theaiplatform/miniapp-sdk/ui';
import type { CSSProperties, KeyboardEvent } from 'react';
import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import {
  COLS,
  ROWS,
  type Action,
  type Direction,
  type GameState,
  type Random,
  createInitialState,
  directionForKey,
  reduce,
  tickMsFor,
} from './engine';

/**
 * Derives a `[0, 1)` stream from the host's entropy source so Test Lab runs,
 * which seed `randomUUID` from the profile, replay identically. Falls back to
 * `Math.random` if the host does not project entropy.
 */
function createRandom(context: TapFederatedSurfaceMountContext): Random {
  const entropy = context.entropy;
  if (typeof entropy?.randomUUID !== 'function') {
    return () => Math.random();
  }
  return () => {
    const hex = entropy.randomUUID().replace(/-/g, '').slice(0, 13);
    const value = Number.parseInt(hex, 16);
    if (!Number.isFinite(value)) return Math.random();
    // 13 hex digits = 52 bits, the exact mantissa width of a double.
    return value / 2 ** 52;
  };
}

const STATUS_LABEL: Readonly<Record<GameState['status'], string>> = {
  idle: 'Ready',
  running: 'Playing',
  paused: 'Paused',
  over: 'Game over',
  won: 'Perfect board',
};

const STATUS_VARIANT: Readonly<
  Record<GameState['status'], 'secondary' | 'success' | 'warning' | 'destructive'>
> = {
  idle: 'secondary',
  running: 'success',
  paused: 'warning',
  over: 'destructive',
  won: 'success',
};

const cellSize = { width: `${100 / COLS}%`, height: `${100 / ROWS}%` } as const;

function Board({ state }: Readonly<{ state: GameState }>) {
  const finished = state.status === 'over' || state.status === 'won';

  return (
    <div
      data-testid="snake-board"
      style={{
        position: 'relative',
        width: '100%',
        aspectRatio: '1 / 1',
        borderRadius: 'var(--radius)',
        border: '1px solid var(--border)',
        background: 'var(--surface-level-1)',
        overflow: 'hidden',
        // Faint grid so the cell lattice is readable without drawing 225 nodes.
        backgroundImage: `repeating-linear-gradient(to right, var(--border) 0 1px, transparent 1px ${100 / COLS}%),
repeating-linear-gradient(to bottom, var(--border) 0 1px, transparent 1px ${100 / ROWS}%)`,
        opacity: state.status === 'paused' ? 0.6 : 1,
        transition: 'opacity 120ms var(--ease-in-out, ease-in-out)',
      }}
    >
      {state.food !== null && (
        <div
          data-testid="snake-food"
          style={{
            position: 'absolute',
            left: `${(state.food.x / COLS) * 100}%`,
            top: `${(state.food.y / ROWS) * 100}%`,
            ...cellSize,
            padding: '2px',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              width: '100%',
              height: '100%',
              borderRadius: '50%',
              background: 'var(--success)',
            }}
          />
        </div>
      )}

      {state.snake.map((cell, index) => (
        <div
          // Cells are identified by position: two snake cells never share one.
          key={`${cell.x}-${cell.y}`}
          data-testid={index === 0 ? 'snake-head' : 'snake-body'}
          style={{
            position: 'absolute',
            left: `${(cell.x / COLS) * 100}%`,
            top: `${(cell.y / ROWS) * 100}%`,
            ...cellSize,
            padding: '1px',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              width: '100%',
              height: '100%',
              borderRadius: index === 0 ? 'var(--radius-xs)' : '2px',
              background: index === 0 ? 'var(--primary)' : 'var(--primary-accent)',
            }}
          />
        </div>
      ))}

      {finished && (
        <div
          data-testid="snake-overlay"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '4px',
            background: 'color-mix(in srgb, var(--background) 78%, transparent)',
            textAlign: 'center',
          }}
        >
          <span style={{ fontSize: 'var(--text-lg)', fontWeight: 'var(--font-weight-semibold)' }}>
            {state.status === 'won' ? 'You filled the board' : 'Game over'}
          </span>
          <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
            Score {state.score} · Best {state.best}
          </span>
        </div>
      )}
    </div>
  );
}

const ARROWS: readonly (readonly [Direction, string])[] = [
  ['up', '↑'],
  ['left', '←'],
  ['down', '↓'],
  ['right', '→'],
];

/** Pointer controls, so the game is playable without a keyboard. */
function DirectionPad({
  onTurn,
  disabled,
}: Readonly<{ onTurn: (direction: Direction) => void; disabled: boolean }>) {
  const positions: Readonly<Record<Direction, CSSProperties>> = {
    up: { gridArea: '1 / 2' },
    left: { gridArea: '2 / 1' },
    down: { gridArea: '2 / 2' },
    right: { gridArea: '2 / 3' },
  };

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, 40px)',
        gridTemplateRows: 'repeat(2, 36px)',
        gap: '4px',
        justifyContent: 'center',
      }}
    >
      {ARROWS.map(([direction, glyph]) => (
        <Button
          key={direction}
          type="button"
          variant="secondary"
          size="sm"
          disabled={disabled}
          aria-label={`Turn ${direction}`}
          data-testid={`snake-turn-${direction}`}
          style={positions[direction]}
          // Keep focus on the board so the keyboard stays live after a tap.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onTurn(direction)}
        >
          {glyph}
        </Button>
      ))}
    </div>
  );
}

export function SnakeGame({
  context,
}: Readonly<{ context: TapFederatedSurfaceMountContext }>) {
  const random = useMemo(() => createRandom(context), [context]);
  const reducer = useCallback(
    (state: GameState, action: Action) => reduce(state, action, random),
    [random],
  );
  const [state, dispatch] = useReducer(
    reducer,
    undefined,
    () => createInitialState(random),
  );
  const boardRef = useRef<HTMLDivElement>(null);

  // The tick interval is re-created whenever the pace changes, so the snake
  // accelerates with the score.
  useEffect(() => {
    if (state.status !== 'running') return;
    const interval = setInterval(() => dispatch({ type: 'tick' }), tickMsFor(state.score));
    return () => clearInterval(interval);
  }, [state.status, state.score]);

  const focusBoard = useCallback(() => boardRef.current?.focus(), []);

  const start = useCallback(() => {
    dispatch({ type: 'start' });
    focusBoard();
  }, [focusBoard]);

  const handleKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    const direction = directionForKey(event.key);
    if (direction !== null) {
      // Arrow keys would otherwise scroll the host panel.
      event.preventDefault();
      dispatch({ type: 'turn', direction });
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      dispatch({ type: 'togglePause' });
    }
  }, []);

  const running = state.status === 'running';
  const finished = state.status === 'over' || state.status === 'won';

  return (
    <Card data-component="SnakeGame" data-testid="snake-game">
      <CardHeader>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <CardTitle>Snake</CardTitle>
          <Badge variant={STATUS_VARIANT[state.status]} data-testid="snake-status">
            {STATUS_LABEL[state.status]}
          </Badge>
        </div>
        <CardDescription>
          Arrow keys or WASD to steer, space to pause. Walls and your own tail end the run.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 'var(--text-sm)',
            }}
          >
            <span data-testid="snake-score">
              Score <strong>{state.score}</strong>
            </span>
            <span style={{ color: 'var(--text-secondary)' }} data-testid="snake-best">
              Best <strong>{state.best}</strong>
            </span>
          </div>

          {/*
            The board owns the keyboard rather than `window`, so the miniapp
            never swallows arrow keys while the host has focus elsewhere.
          */}
          <div
            ref={boardRef}
            tabIndex={0}
            role="application"
            aria-label="Snake game board"
            onKeyDown={handleKeyDown}
            onClick={focusBoard}
            style={{ outline: 'none', borderRadius: 'var(--radius)', maxWidth: '420px' }}
          >
            <Board state={state} />
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <Button type="button" onClick={start} disabled={running} data-testid="snake-start">
              {state.status === 'idle'
                ? 'Start'
                : state.status === 'paused'
                  ? 'Resume'
                  : finished
                    ? 'Play again'
                    : 'Start'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => dispatch({ type: 'togglePause' })}
              disabled={!running && state.status !== 'paused'}
              data-testid="snake-pause"
            >
              {state.status === 'paused' ? 'Resume' : 'Pause'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => dispatch({ type: 'reset' })}
              data-testid="snake-reset"
            >
              Reset
            </Button>
          </div>

          <DirectionPad
            onTurn={(direction) => dispatch({ type: 'turn', direction })}
            disabled={!running}
          />
        </div>
      </CardContent>
    </Card>
  );
}
