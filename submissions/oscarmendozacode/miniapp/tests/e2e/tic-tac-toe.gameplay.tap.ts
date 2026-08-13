import { expect, test } from '@theaiplatform/miniapp-sdk/testing/rstest';

test('alternates turns and starts with X to play', async ({ surface }) => {
  await expect(surface.getByTestId('tic-tac-toe-surface')).toBeVisible();
  await expect(surface.getByTestId('game-status')).toContainText('X to play');

  await surface.getByTestId('cell-0').click();
  await expect(surface.getByTestId('cell-0')).toContainText('X');
  await expect(surface.getByTestId('game-status')).toContainText('O to play');

  await surface.getByTestId('cell-4').click();
  await expect(surface.getByTestId('cell-4')).toContainText('O');
  await expect(surface.getByTestId('game-status')).toContainText('X to play');
});

test('a taken square cannot be reclaimed', async ({ surface }) => {
  await surface.getByTestId('cell-0').click();
  await expect(surface.getByTestId('cell-0')).toContainText('X');
  await expect(surface.getByTestId('cell-0')).toBeDisabled();
  // The turn must not advance from a rejected move.
  await expect(surface.getByTestId('game-status')).toContainText('O to play');
});

test('declares a winner on a completed line and credits the score', async ({ surface }) => {
  // X takes the top row, O answers in the middle row.
  for (const cell of ['cell-0', 'cell-3', 'cell-1', 'cell-4', 'cell-2']) {
    await surface.getByTestId(cell).click();
  }

  await expect(surface.getByTestId('game-status')).toContainText('X wins');
  await expect(surface.getByTestId('score-x')).toContainText('1');
  await expect(surface.getByTestId('score-o')).toContainText('0');

  // A settled game accepts no further moves.
  await expect(surface.getByTestId('cell-5')).toBeDisabled();
  await expect(surface.getByTestId('cell-8')).toBeDisabled();
});

test('a full board with no line is a draw', async ({ surface }) => {
  // X O X / X O O / O X X — every square filled, no three in a line.
  for (const cell of [
    'cell-0',
    'cell-1',
    'cell-2',
    'cell-4',
    'cell-3',
    'cell-6',
    'cell-7',
    'cell-5',
    'cell-8',
  ]) {
    await surface.getByTestId(cell).click();
  }

  await expect(surface.getByTestId('game-status')).toContainText('Draw');
  await expect(surface.getByTestId('score-draws')).toContainText('1');
});

test('new round clears the board but keeps the score', async ({ surface }) => {
  for (const cell of ['cell-0', 'cell-3', 'cell-1', 'cell-4', 'cell-2']) {
    await surface.getByTestId(cell).click();
  }
  await expect(surface.getByTestId('score-x')).toContainText('1');

  await surface.getByTestId('new-round').click();

  await expect(surface.getByTestId('game-status')).toContainText('X to play');
  await expect(surface.getByTestId('cell-0')).toHaveText('');
  await expect(surface.getByTestId('cell-0')).toBeEnabled();
  // The running tally survives a new round; only "Reset scores" clears it.
  await expect(surface.getByTestId('score-x')).toContainText('1');

  await surface.getByTestId('reset-all').click();
  await expect(surface.getByTestId('score-x')).toContainText('0');
});
