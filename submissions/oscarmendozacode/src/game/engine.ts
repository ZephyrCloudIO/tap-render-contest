/**
 * Pure Snake game logic. No React, no DOM, no host APIs — so it can be unit
 * tested outside The AI Platform and reasoned about on its own.
 *
 * Randomness is injected rather than taken from `Math.random` so the host can
 * supply its own entropy source. Test Lab derives a deterministic stream from
 * the profile seed, which makes a mounted game reproducible.
 */

export const COLS = 15;
export const ROWS = 15;

/** Milliseconds per tick at score 0, and the floor the snake accelerates to. */
const BASE_TICK_MS = 165;
const MIN_TICK_MS = 70;
const TICK_STEP_MS = 6;

/** How many turns may be buffered between ticks. */
const MAX_PENDING_TURNS = 2;

export type Point = Readonly<{ x: number; y: number }>;

export type Direction = 'up' | 'down' | 'left' | 'right';

/**
 * `idle` before the first start, `won` when the snake fills the board and
 * there is nowhere left to put food.
 */
export type Status = 'idle' | 'running' | 'paused' | 'over' | 'won';

export type GameState = Readonly<{
  /** Head first, tail last. Always at least one cell. */
  snake: readonly Point[];
  /** `null` only when the board is full. */
  food: Point | null;
  /** The direction applied on the last tick. */
  direction: Direction;
  /** Turns buffered since the last tick, applied one per tick. */
  pending: readonly Direction[];
  status: Status;
  score: number;
  best: number;
}>;

export type Action =
  | { readonly type: 'start' }
  | { readonly type: 'turn'; readonly direction: Direction }
  | { readonly type: 'tick' }
  | { readonly type: 'togglePause' }
  | { readonly type: 'reset' };

/** Returns a float in `[0, 1)`. */
export type Random = () => number;

const VECTORS: Readonly<Record<Direction, Point>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITES: Readonly<Record<Direction, Direction>> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

export function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

function inBounds(point: Point): boolean {
  return point.x >= 0 && point.x < COLS && point.y >= 0 && point.y < ROWS;
}

function translate(point: Point, direction: Direction): Point {
  const vector = VECTORS[direction];
  return { x: point.x + vector.x, y: point.y + vector.y };
}

/** Tick interval for a score, so the snake speeds up as it grows. */
export function tickMsFor(score: number): number {
  return Math.max(MIN_TICK_MS, BASE_TICK_MS - score * TICK_STEP_MS);
}

/** Every board cell the snake does not currently occupy. */
export function freeCells(snake: readonly Point[]): Point[] {
  const taken = new Set(snake.map((cell) => `${cell.x},${cell.y}`));
  const free: Point[] = [];
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      if (!taken.has(`${x},${y}`)) free.push({ x, y });
    }
  }
  return free;
}

/** Picks a uniformly random free cell, or `null` when the board is full. */
export function placeFood(snake: readonly Point[], random: Random): Point | null {
  const free = freeCells(snake);
  if (free.length === 0) return null;
  // Clamp: a misbehaving random source must not index past the array.
  const index = Math.min(free.length - 1, Math.floor(random() * free.length));
  return free[index] ?? null;
}

/** A centred three-cell snake heading right, with food already placed. */
export function createInitialState(random: Random, best = 0): GameState {
  const midY = Math.floor(ROWS / 2);
  const midX = Math.floor(COLS / 2);
  const snake: Point[] = [
    { x: midX, y: midY },
    { x: midX - 1, y: midY },
    { x: midX - 2, y: midY },
  ];
  return {
    snake,
    food: placeFood(snake, random),
    direction: 'right',
    pending: [],
    status: 'idle',
    score: 0,
    best,
  };
}

/**
 * Buffers a turn. A turn is dropped when it repeats or reverses the last
 * committed-or-buffered direction — without the buffer, two quick presses
 * within one tick could reverse the snake straight into its own neck.
 */
function queueTurn(state: GameState, direction: Direction): GameState {
  if (state.status !== 'running') return state;
  if (state.pending.length >= MAX_PENDING_TURNS) return state;

  const last =
    state.pending.length > 0
      ? state.pending[state.pending.length - 1]
      : state.direction;
  if (last === undefined) return state;
  if (direction === last || direction === OPPOSITES[last]) return state;

  return { ...state, pending: [...state.pending, direction] };
}

function tick(state: GameState, random: Random): GameState {
  if (state.status !== 'running') return state;

  const head = state.snake[0];
  if (head === undefined) return state;

  const direction = state.pending[0] ?? state.direction;
  const pending = state.pending.slice(1);
  const nextHead = translate(head, direction);

  if (!inBounds(nextHead)) {
    return { ...state, direction, pending, status: 'over' };
  }

  const eating = state.food !== null && samePoint(nextHead, state.food);
  // The tail vacates its cell on every non-eating tick, so moving into it is
  // legal — drop it before testing for a self-collision.
  const body = eating ? state.snake : state.snake.slice(0, -1);

  if (body.some((cell) => samePoint(cell, nextHead))) {
    return { ...state, direction, pending, status: 'over' };
  }

  const snake = [nextHead, ...body];
  if (!eating) {
    return { ...state, snake, direction, pending };
  }

  const score = state.score + 1;
  const food = placeFood(snake, random);
  return {
    ...state,
    snake,
    food,
    direction,
    pending,
    score,
    best: Math.max(state.best, score),
    status: food === null ? 'won' : 'running',
  };
}

/** Applies one action. Carries `best` across restarts; everything else resets. */
export function reduce(state: GameState, action: Action, random: Random): GameState {
  switch (action.type) {
    case 'start':
      if (state.status === 'running') return state;
      if (state.status === 'paused') return { ...state, status: 'running' };
      return { ...createInitialState(random, state.best), status: 'running' };

    case 'turn':
      return queueTurn(state, action.direction);

    case 'tick':
      return tick(state, random);

    case 'togglePause':
      if (state.status === 'running') return { ...state, status: 'paused' };
      if (state.status === 'paused') return { ...state, status: 'running' };
      return state;

    case 'reset':
      return createInitialState(random, state.best);

    default:
      return state;
  }
}

/** Maps a `KeyboardEvent.key` to a direction, covering arrows and WASD. */
export function directionForKey(key: string): Direction | null {
  switch (key) {
    case 'ArrowUp':
    case 'w':
    case 'W':
      return 'up';
    case 'ArrowDown':
    case 's':
    case 'S':
      return 'down';
    case 'ArrowLeft':
    case 'a':
    case 'A':
      return 'left';
    case 'ArrowRight':
    case 'd':
    case 'D':
      return 'right';
    default:
      return null;
  }
}
