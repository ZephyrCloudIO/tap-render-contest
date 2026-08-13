import { describe, expect, it } from '@rstest/core';
import {
  COLS,
  ROWS,
  type Direction,
  type GameState,
  type Point,
  type Random,
  createInitialState,
  directionForKey,
  freeCells,
  placeFood,
  reduce,
  samePoint,
  tickMsFor,
} from '../../src/game/engine';

/** Deterministic stand-in for the host entropy stream. */
const always = (value: number): Random => () => value;

function running(overrides: Partial<GameState> = {}): GameState {
  return {
    ...createInitialState(always(0)),
    status: 'running',
    ...overrides,
  };
}

function tick(state: GameState, random: Random = always(0)): GameState {
  return reduce(state, { type: 'tick' }, random);
}

function turn(state: GameState, direction: Direction): GameState {
  return reduce(state, { type: 'turn', direction }, always(0));
}

describe('createInitialState', () => {
  it('starts idle with a three-cell snake and food on the board', () => {
    const state = createInitialState(always(0));

    expect(state.status).toBe('idle');
    expect(state.snake).toHaveLength(3);
    expect(state.direction).toBe('right');
    expect(state.score).toBe(0);
    expect(state.food).not.toBeNull();
  });

  it('never places food underneath the snake', () => {
    const state = createInitialState(always(0.999999));
    const collides = state.snake.some(
      (cell) => state.food !== null && samePoint(cell, state.food),
    );

    expect(collides).toBe(false);
  });

  it('carries the best score through a reset', () => {
    const state = reduce(running({ score: 4, best: 7 }), { type: 'reset' }, always(0));

    expect(state.best).toBe(7);
    expect(state.score).toBe(0);
    expect(state.status).toBe('idle');
  });
});

describe('movement', () => {
  it('advances the head and drops the tail, keeping length stable', () => {
    const before = running({ food: { x: 0, y: 0 } });
    const head = before.snake[0] as Point;
    const after = tick(before);

    expect(after.snake).toHaveLength(before.snake.length);
    expect(after.snake[0]).toEqual({ x: head.x + 1, y: head.y });
  });

  it('applies one buffered turn per tick', () => {
    const state = turn(turn(running({ food: { x: 0, y: 0 } }), 'up'), 'left');
    expect(state.pending).toEqual(['up', 'left']);

    const first = tick(state);
    expect(first.direction).toBe('up');
    expect(first.pending).toEqual(['left']);

    const second = tick(first);
    expect(second.direction).toBe('left');
    expect(second.pending).toEqual([]);
  });

  it('ignores a reversal into its own neck', () => {
    // Heading right, so "left" is a direct reversal.
    expect(turn(running(), 'left').pending).toEqual([]);
  });

  it('ignores a reversal of an already-buffered turn', () => {
    // up is buffered, so down would reverse it on the following tick.
    const state = turn(turn(running(), 'up'), 'down');

    expect(state.pending).toEqual(['up']);
  });

  it('buffers at most two turns', () => {
    const state = turn(turn(turn(running(), 'up'), 'left'), 'down');

    expect(state.pending).toEqual(['up', 'left']);
  });

  it('only accepts turns while running', () => {
    expect(turn(running({ status: 'paused' }), 'up').pending).toEqual([]);
    expect(turn(running({ status: 'over' }), 'up').pending).toEqual([]);
  });
});

describe('eating', () => {
  it('grows the snake, scores, and places new food', () => {
    const snake: Point[] = [
      { x: 5, y: 5 },
      { x: 4, y: 5 },
    ];
    const before = running({ snake, food: { x: 6, y: 5 }, score: 3, best: 3 });
    const after = tick(before);

    expect(after.snake).toHaveLength(3);
    expect(after.snake[0]).toEqual({ x: 6, y: 5 });
    expect(after.score).toBe(4);
    expect(after.best).toBe(4);
    expect(after.status).toBe('running');
    expect(after.food).not.toEqual({ x: 6, y: 5 });
  });

  it('does not lower an existing best score', () => {
    const before = running({
      snake: [
        { x: 5, y: 5 },
        { x: 4, y: 5 },
      ],
      food: { x: 6, y: 5 },
      score: 1,
      best: 9,
    });

    expect(tick(before).best).toBe(9);
  });
});

describe('collisions', () => {
  it('ends the run at the right wall', () => {
    const before = running({ snake: [{ x: COLS - 1, y: 3 }], food: { x: 0, y: 0 } });

    expect(tick(before).status).toBe('over');
  });

  it('ends the run at the top wall', () => {
    const before = turn(running({ snake: [{ x: 3, y: 0 }], food: { x: 9, y: 9 } }), 'up');

    expect(tick(before).status).toBe('over');
  });

  it('ends the run when the head enters the body', () => {
    // A tight loop: moving right from (5,5) walks into the body cell at (6,5).
    const snake: Point[] = [
      { x: 5, y: 5 },
      { x: 5, y: 6 },
      { x: 6, y: 6 },
      { x: 6, y: 5 },
      { x: 7, y: 5 },
    ];
    const before = running({ snake, food: { x: 0, y: 0 } });

    expect(tick(before).status).toBe('over');
  });

  it('allows the head into the cell the tail is vacating', () => {
    // Without dropping the tail before the collision test, this would be a
    // false game over — the classic off-by-one in snake.
    const snake: Point[] = [
      { x: 5, y: 5 },
      { x: 5, y: 6 },
      { x: 6, y: 6 },
      { x: 6, y: 5 },
    ];
    const before = running({ snake, food: { x: 0, y: 0 } });

    expect(tick(before).status).toBe('running');
    expect(tick(before).snake[0]).toEqual({ x: 6, y: 5 });
  });
});

describe('status transitions', () => {
  it('is frozen unless running', () => {
    const idle = createInitialState(always(0));

    expect(tick(idle)).toEqual(idle);
    expect(tick({ ...idle, status: 'paused' }).snake).toEqual(idle.snake);
  });

  it('pauses and resumes', () => {
    const paused = reduce(running(), { type: 'togglePause' }, always(0));
    expect(paused.status).toBe('paused');

    const resumed = reduce(paused, { type: 'togglePause' }, always(0));
    expect(resumed.status).toBe('running');
  });

  it('does not pause a finished run', () => {
    const over = running({ status: 'over' });

    expect(reduce(over, { type: 'togglePause' }, always(0)).status).toBe('over');
  });

  it('resumes from paused on start without rebuilding the board', () => {
    const paused = running({ status: 'paused', score: 5 });
    const started = reduce(paused, { type: 'start' }, always(0));

    expect(started.status).toBe('running');
    expect(started.score).toBe(5);
  });

  it('starts a fresh run from game over, keeping the best score', () => {
    const started = reduce(running({ status: 'over', score: 6, best: 6 }), { type: 'start' }, always(0));

    expect(started.status).toBe('running');
    expect(started.score).toBe(0);
    expect(started.best).toBe(6);
    expect(started.snake).toHaveLength(3);
  });

  it('wins when the last free cell is eaten', () => {
    // Fill every cell but one, with the head one step from the final food.
    const cells: Point[] = [];
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) cells.push({ x, y });
    }
    const food = { x: COLS - 1, y: ROWS - 1 };
    const body = cells.filter((cell) => !samePoint(cell, food));
    // Head adjacent to the food, so the next tick consumes it.
    const snake = [{ x: COLS - 1, y: ROWS - 2 }, ...body.filter(
      (cell) => !samePoint(cell, { x: COLS - 1, y: ROWS - 2 }),
    )];

    const after = tick(running({ snake, food, direction: 'down', score: snake.length }));

    expect(after.status).toBe('won');
    expect(after.food).toBeNull();
  });
});

describe('board helpers', () => {
  it('counts every cell the snake does not occupy', () => {
    const snake: Point[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ];

    expect(freeCells(snake)).toHaveLength(COLS * ROWS - 2);
  });

  it('returns null food when the board is full', () => {
    const full: Point[] = [];
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) full.push({ x, y });
    }

    expect(placeFood(full, always(0))).toBeNull();
  });

  it('stays in bounds even if the random source returns 1', () => {
    const food = placeFood([{ x: 0, y: 0 }], always(1));

    expect(food).not.toBeNull();
    expect(freeCells([{ x: 0, y: 0 }]).some((cell) => samePoint(cell, food as Point))).toBe(true);
  });
});

describe('pace', () => {
  it('speeds up with the score and then holds a floor', () => {
    expect(tickMsFor(1)).toBeLessThan(tickMsFor(0));
    expect(tickMsFor(1000)).toBe(tickMsFor(999));
    expect(tickMsFor(1000)).toBeGreaterThan(0);
  });
});

describe('directionForKey', () => {
  it('maps arrows and WASD, and ignores everything else', () => {
    expect(directionForKey('ArrowUp')).toBe('up');
    expect(directionForKey('w')).toBe('up');
    expect(directionForKey('S')).toBe('down');
    expect(directionForKey('ArrowLeft')).toBe('left');
    expect(directionForKey('d')).toBe('right');
    expect(directionForKey('Escape')).toBeNull();
  });
});
