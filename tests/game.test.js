/**
 * Tests for game.js — run with `node --test tests/game.test.js` (or `npm test`).
 *
 * Every source of randomness is injected through an rng argument, so all
 * tests (including the 400-game simulation) are deterministic.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  Cell,
  Difficulty,
  Result,
  createBoard,
  availableMoves,
  applyMove,
  getResult,
  getWinningLine,
  cpuMove,
} from '../game.js';
import * as game from '../game.js';

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

const E = Cell.EMPTY;
const X = Cell.X;
const O = Cell.O;

/** The 8 winning lines of a 3x3 board. */
const ALL_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

/** Build a board from a map of { index: Cell }; everything else is empty. */
function makeBoard(marks = {}) {
  const board = createBoard();
  for (const index of Object.keys(marks)) {
    board[Number(index)] = marks[index];
  }
  return board;
}

/** Build a board from a 9-character string of 0/1/2 digits. */
function fromString(spec) {
  const board = createBoard();
  assert.equal(spec.length, 9, 'board spec must have 9 cells');
  for (let i = 0; i < 9; i += 1) board[i] = Number(spec[i]);
  return board;
}

/** A full board; throws if the marks do not fill all 9 cells. */
function fullBoard(marks) {
  const board = makeBoard(marks);
  assert.equal(availableMoves(board).length, 0, 'test board must be full');
  return board;
}

/**
 * First triple of `cells` that does not complete a winning line — used to
 * add filler marks that cannot win.
 */
function lineFreeTriple(cells) {
  for (let a = 0; a < cells.length; a += 1) {
    for (let b = a + 1; b < cells.length; b += 1) {
      for (let c = b + 1; c < cells.length; c += 1) {
        const triple = [cells[a], cells[b], cells[c]];
        const completesLine = ALL_LINES.some((line) => line.every((i) => triple.includes(i)));
        if (!completesLine) return triple;
      }
    }
  }
  throw new Error('no line-free triple available');
}

/** Deterministic PRNG (mulberry32), returns floats in [0, 1). */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Play a whole game. X always moves first; `hardSide` plays HARD and the
 * other side plays EASY.
 * @returns {{board: number[], result: number}}
 */
function playGame(hardSide, rng) {
  let board = createBoard();
  for (let ply = 0; ply < 9; ply += 1) {
    const side = ply % 2 === 0 ? Cell.X : Cell.O;
    const difficulty = side === hardSide ? Difficulty.HARD : Difficulty.EASY;
    board = applyMove(board, cpuMove(board, side, difficulty, rng), side);
    const result = getResult(board);
    if (result !== Result.NONE) return { board, result };
  }
  return { board, result: getResult(board) };
}

/** Play out a position; `sideToMove` moves first from `board`. */
function playFrom(board, sideToMove, hardSide, rng) {
  let current = board;
  let side = sideToMove;
  for (let ply = 0; ply < 9; ply += 1) {
    const difficulty = side === hardSide ? Difficulty.HARD : Difficulty.EASY;
    current = applyMove(current, cpuMove(current, side, difficulty, rng), side);
    side = side === Cell.X ? Cell.O : Cell.X;
    const result = getResult(current);
    if (result !== Result.NONE) return result;
  }
  return getResult(current);
}

/* ------------------------------------------------------------------ *
 * Module surface
 * ------------------------------------------------------------------ */

test('exports exactly the documented contract', () => {
  assert.deepEqual(Object.keys(game).sort(), [
    'Cell',
    'Difficulty',
    'Result',
    'applyMove',
    'availableMoves',
    'cpuMove',
    'createBoard',
    'getResult',
    'getWinningLine',
  ]);
  for (const name of [
    'createBoard',
    'availableMoves',
    'applyMove',
    'getResult',
    'getWinningLine',
    'cpuMove',
  ]) {
    assert.equal(typeof game[name], 'function', `${name} is a function`);
  }
});

test('enums carry the contracted numeric values and are frozen', () => {
  assert.deepEqual({ ...Cell }, { EMPTY: 0, X: 1, O: 2 });
  assert.deepEqual({ ...Difficulty }, { EASY: 0, MEDIUM: 1, HARD: 2 });
  assert.deepEqual({ ...Result }, { NONE: 0, X_WINS: 1, O_WINS: 2, DRAW: 3 });
  assert.ok(Object.isFrozen(Cell), 'Cell frozen');
  assert.ok(Object.isFrozen(Difficulty), 'Difficulty frozen');
  assert.ok(Object.isFrozen(Result), 'Result frozen');
});

test('game.js is a pure module: no imports, no DOM access', async () => {
  const { readFileSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const source = readFileSync(fileURLToPath(new URL('../game.js', import.meta.url)), 'utf8');

  assert.equal(/^\s*import\s/m.test(source), false, 'no import statements');
  assert.equal(/require\s*\(/.test(source), false, 'no require()');
  for (const globalName of ['document', 'window', 'navigator', 'localStorage', 'globalThis']) {
    assert.equal(source.includes(globalName), false, `does not touch ${globalName}`);
  }
});

/* ------------------------------------------------------------------ *
 * createBoard / availableMoves / applyMove
 * ------------------------------------------------------------------ */

test('createBoard returns a fresh board of 9 empty cells', () => {
  const board = createBoard();
  assert.equal(board.length, 9);
  assert.deepEqual(board, [E, E, E, E, E, E, E, E, E]);

  const other = createBoard();
  assert.notEqual(board, other, 'each call returns a new array');
  other[0] = X;
  assert.deepEqual(createBoard(), [E, E, E, E, E, E, E, E, E], 'no shared array');
});

test('availableMoves lists empty cells in ascending order', () => {
  assert.deepEqual(availableMoves(createBoard()), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(availableMoves(makeBoard({ 8: X, 0: O, 4: X })), [1, 2, 3, 5, 6, 7]);
  assert.deepEqual(
    availableMoves(fullBoard({ 0: X, 1: O, 2: X, 3: X, 4: O, 5: O, 6: O, 7: X, 8: O })),
    [],
  );
});

test('applyMove returns a new board and never mutates the input', () => {
  const board = createBoard();
  const snapshot = board.slice();

  const next = applyMove(board, 4, X);

  assert.notEqual(next, board, 'returns a different array');
  assert.deepEqual(board, snapshot, 'input board untouched');
  assert.deepEqual(next, [E, E, E, E, X, E, E, E, E]);

  const third = applyMove(next, 0, O);
  assert.deepEqual(next, [E, E, E, E, X, E, E, E, E], 'earlier board untouched');
  assert.deepEqual(third, [O, E, E, E, X, E, E, E, E]);
  assert.deepEqual(board, snapshot, 'original board still untouched');
});

test('applyMove throws on an occupied cell', () => {
  const board = makeBoard({ 4: X });
  assert.throws(() => applyMove(board, 4, O), Error);
  assert.throws(() => applyMove(board, 4, O), /not empty/);
  assert.deepEqual(board, makeBoard({ 4: X }), 'board unchanged');
});

test('applyMove throws on out-of-range and non-integer indexes', () => {
  const board = createBoard();
  for (const index of [-1, 9, 10, 100, 1.5, NaN, Infinity, -Infinity, undefined, null, '4', {}]) {
    assert.throws(() => applyMove(board, index, X), Error, `index ${String(index)} throws`);
  }
  assert.deepEqual(board, createBoard(), 'board unchanged after failed moves');
});

test('applyMove rejects invalid players and boards', () => {
  assert.throws(() => applyMove(createBoard(), 0, Cell.EMPTY), TypeError);
  assert.throws(() => applyMove(createBoard(), 0, 7), TypeError);
  assert.throws(() => applyMove(createBoard(), 0, undefined), TypeError);
  assert.throws(() => applyMove([], 0, X), TypeError);
  assert.throws(() => applyMove([E, E, E], 0, X), TypeError);
  assert.throws(() => applyMove('000000000', 0, X), TypeError);
  assert.throws(() => applyMove([X, X, X, X, X, X, X, X, 'x'], 0, X), TypeError);
});

/* ------------------------------------------------------------------ *
 * getResult / getWinningLine
 * ------------------------------------------------------------------ */

test('detects each of the 8 winning lines, for X and for O', () => {
  for (const line of ALL_LINES) {
    for (const winner of [Cell.X, Cell.O]) {
      const loser = winner === Cell.X ? Cell.O : Cell.X;
      const rest = [];
      for (let i = 0; i < 9; i += 1) if (!line.includes(i)) rest.push(i);

      const marks = { [line[0]]: winner, [line[1]]: winner, [line[2]]: winner };
      // Filler marks for the opponent that cannot themselves win.
      for (const index of lineFreeTriple(rest)) marks[index] = loser;
      const board = makeBoard(marks);

      const expected = winner === Cell.X ? Result.X_WINS : Result.O_WINS;
      assert.equal(getResult(board), expected, `line ${line} taken by ${winner}`);
      assert.deepEqual(getWinningLine(board), line, `winning line for ${line}`);
    }
  }
});

test('detects a line on a sparsely filled board', () => {
  for (const line of ALL_LINES) {
    const board = makeBoard({ [line[0]]: O, [line[1]]: O, [line[2]]: O });
    assert.equal(getResult(board), Result.O_WINS, `line ${line}`);
    assert.deepEqual(getWinningLine(board), line, `line ${line}`);

    const twoOfThree = makeBoard({ [line[0]]: O, [line[1]]: O });
    assert.equal(getResult(twoOfThree), Result.NONE, `line ${line} is not finished`);
  }
});

test('getWinningLine returns null when nobody has won', () => {
  assert.equal(getWinningLine(createBoard()), null);
  assert.equal(getWinningLine(makeBoard({ 0: X, 1: X, 3: O })), null);
  assert.equal(getWinningLine(fromString('112020012')), null);
});

test('getWinningLine hands out a copy', () => {
  const board = makeBoard({ 0: X, 1: X, 2: X });
  const line = getWinningLine(board);
  line[0] = 99;
  assert.deepEqual(getWinningLine(board), [0, 1, 2]);
});

test('getResult returns DRAW for a full board with no winner', () => {
  const draws = [
    fromString('112211122'),
    fromString('121112212'),
    fromString('121122211'),
  ];
  for (const board of draws) {
    assert.equal(availableMoves(board).length, 0, 'board is full');
    assert.equal(getResult(board), Result.DRAW, `board ${board.join('')}`);
    assert.equal(getWinningLine(board), null, `board ${board.join('')}`);
  }
});

test('getResult returns NONE for in-progress boards', () => {
  const inProgress = [
    createBoard(),
    makeBoard({ 4: X }),
    makeBoard({ 0: X, 1: X, 8: O }), // X one cell from a row
    makeBoard({ 0: X, 4: X, 1: O, 5: O }), // two threats in the air
    makeBoard({ 0: X, 1: X, 3: O, 4: O, 6: X, 7: X }), // 8 marks, no line
  ];
  for (const board of inProgress) {
    assert.equal(getResult(board), Result.NONE, `board ${board.join('')}`);
    assert.equal(getWinningLine(board), null, `board ${board.join('')}`);
  }
});

test('a win beats the draw flag on a full board', () => {
  const board = fullBoard({ 0: X, 1: X, 2: X, 3: O, 4: O, 5: X, 6: X, 7: O, 8: O });
  assert.equal(getResult(board), Result.X_WINS);
  assert.deepEqual(getWinningLine(board), [0, 1, 2]);
});

test('getResult and getWinningLine validate the board', () => {
  assert.throws(() => getResult(createBoard().slice(0, 8)), TypeError);
  assert.throws(() => getResult([E, E, E, E, E, E, E, E, 9]), TypeError);
  assert.throws(() => getWinningLine(null), TypeError);
});

/* ------------------------------------------------------------------ *
 * cpuMove: shared behaviour
 * ------------------------------------------------------------------ */

test('cpuMove throws when there is no move left', () => {
  const full = fullBoard({ 0: X, 1: O, 2: X, 3: X, 4: O, 5: O, 6: O, 7: X, 8: O });
  for (const difficulty of [Difficulty.EASY, Difficulty.MEDIUM, Difficulty.HARD]) {
    assert.throws(() => cpuMove(full, Cell.X, difficulty, () => 0), /no moves/);
  }
});

test('cpuMove validates its arguments', () => {
  assert.throws(() => cpuMove(createBoard(), Cell.X, 99, () => 0), RangeError);
  assert.throws(() => cpuMove(createBoard(), Cell.X, 'hard', () => 0), RangeError);
  assert.throws(() => cpuMove(createBoard(), Cell.EMPTY, Difficulty.EASY, () => 0), TypeError);
  assert.throws(() => cpuMove(createBoard(), Cell.X, Difficulty.EASY, 0), TypeError);
  assert.throws(() => cpuMove([E, E], Cell.X, Difficulty.EASY, () => 0), TypeError);
});

test('cpuMove falls back to Math.random when no rng is given', () => {
  for (let i = 0; i < 50; i += 1) {
    const move = cpuMove(createBoard(), Cell.X, Difficulty.EASY);
    assert.ok(Number.isInteger(move) && move >= 0 && move <= 8, `move ${move}`);
  }
});

/* ------------------------------------------------------------------ *
 * cpuMove: EASY
 * ------------------------------------------------------------------ */

test('EASY only ever returns an empty cell', () => {
  const rng = mulberry32(20261202);
  for (let i = 0; i < 500; i += 1) {
    let board = createBoard();
    const marks = 1 + Math.floor(rng() * 8);
    for (let m = 0; m < marks; m += 1) {
      const legal = availableMoves(board);
      if (legal.length === 0) break;
      board = applyMove(board, legal[Math.floor(rng() * legal.length)], m % 2 === 0 ? X : O);
    }
    const legal = availableMoves(board);
    if (legal.length === 0) continue;
    const move = cpuMove(board, X, Difficulty.EASY, rng);
    assert.ok(legal.includes(move), `EASY played ${move} on ${board.join('')}`);
  }
});

test('EASY picks the cell the rng points at', () => {
  const board = makeBoard({ 0: O, 4: X }); // empties: 1,2,3,5,6,7,8
  assert.equal(cpuMove(board, X, Difficulty.EASY, () => 0), 1);
  assert.equal(cpuMove(board, X, Difficulty.EASY, () => 0.5), 5);
  assert.equal(cpuMove(board, X, Difficulty.EASY, () => 0.999999), 8);
  assert.equal(cpuMove(createBoard(), X, Difficulty.EASY, () => 0), 0);
  assert.equal(cpuMove(createBoard(), X, Difficulty.EASY, () => 0.999999), 8);
});

test('EASY spreads its moves over all empty cells', () => {
  const board = makeBoard({ 0: O, 4: X });
  const counts = new Map();
  const rng = mulberry32(7);
  for (let i = 0; i < 700; i += 1) {
    const move = cpuMove(board, X, Difficulty.EASY, rng);
    counts.set(move, (counts.get(move) ?? 0) + 1);
  }
  assert.deepEqual([...counts.keys()].sort((a, b) => a - b), [1, 2, 3, 5, 6, 7, 8]);
  for (const [cell, count] of counts) {
    assert.ok(count > 40, `cell ${cell} picked ${count} times (expected ~100)`);
  }
});

/* ------------------------------------------------------------------ *
 * cpuMove: MEDIUM
 * ------------------------------------------------------------------ */

test('MEDIUM takes an immediate win', () => {
  const row = makeBoard({ 0: X, 1: X, 3: O });
  assert.equal(cpuMove(row, X, Difficulty.MEDIUM, () => 0), 2);

  const middleRow = makeBoard({ 3: X, 4: X, 8: O });
  assert.equal(cpuMove(middleRow, X, Difficulty.MEDIUM, () => 0), 5);

  const diagonal = makeBoard({ 0: X, 4: X, 7: O });
  assert.equal(cpuMove(diagonal, X, Difficulty.MEDIUM, () => 0), 8);

  const asO = makeBoard({ 2: O, 5: O, 0: X });
  assert.equal(cpuMove(asO, O, Difficulty.MEDIUM, () => 0), 8);

  // rng never matters when a win is on the table
  for (const value of [0, 0.25, 0.5, 0.999999]) {
    assert.equal(cpuMove(row, X, Difficulty.MEDIUM, () => value), 2);
  }
});

test('MEDIUM blocks the opponent win it cannot answer with its own', () => {
  const row = makeBoard({ 0: X, 1: X, 3: O });
  assert.equal(cpuMove(row, O, Difficulty.MEDIUM, () => 0.4), 2);

  const secondRow = makeBoard({ 3: O, 4: O, 8: X });
  assert.equal(cpuMove(secondRow, X, Difficulty.MEDIUM, () => 0.4), 5);

  const diagonal = makeBoard({ 2: O, 4: O, 1: X });
  assert.equal(cpuMove(diagonal, X, Difficulty.MEDIUM, () => 0.4), 6);

  // O owns 0 and 2, X owns the centre: the open end of the top row is 1.
  const doubleThreat = fromString('202010000');
  assert.equal(cpuMove(doubleThreat, X, Difficulty.MEDIUM, () => 0.4), 1);
});

test('MEDIUM prefers winning over blocking', () => {
  // X wins at 2, O wins at 5: X must take its own win.
  const board = makeBoard({ 0: X, 1: X, 3: O, 4: O });
  assert.equal(cpuMove(board, X, Difficulty.MEDIUM, () => 0.999999), 2);
});

test('MEDIUM plays a random empty cell when nothing is at stake', () => {
  const board = makeBoard({ 4: X, 6: O });
  assert.equal(cpuMove(board, X, Difficulty.MEDIUM, () => 0), 0);
  assert.equal(cpuMove(board, X, Difficulty.MEDIUM, () => 0.999999), 8);

  const rng = mulberry32(11);
  for (let i = 0; i < 200; i += 1) {
    const move = cpuMove(board, X, Difficulty.MEDIUM, rng);
    assert.ok(availableMoves(board).includes(move), `played ${move} on ${board.join('')}`);
  }
});

/* ------------------------------------------------------------------ *
 * cpuMove: HARD
 * ------------------------------------------------------------------ */

test('HARD takes an immediate win', () => {
  const row = makeBoard({ 0: X, 1: X, 3: O, 4: O });
  assert.equal(cpuMove(row, X, Difficulty.HARD, () => 0), 2);

  const middleRow = makeBoard({ 3: X, 4: X, 0: O, 8: O });
  assert.equal(cpuMove(middleRow, X, Difficulty.HARD, () => 0.3), 5);

  const antiDiagonal = makeBoard({ 2: O, 4: O, 0: X, 5: X });
  assert.equal(cpuMove(antiDiagonal, O, Difficulty.HARD, () => 0.3), 6);

  // Winning now beats every other move, whatever the rng says.
  for (const value of [0, 0.2, 0.5, 0.999999]) {
    assert.equal(cpuMove(row, X, Difficulty.HARD, () => value), 2);
  }
});

test('HARD blocks an immediate loss when it cannot win', () => {
  const row = makeBoard({ 0: X, 1: X, 3: O });
  assert.equal(cpuMove(row, O, Difficulty.HARD, () => 0.7), 2);

  const column = makeBoard({ 1: O, 7: O, 5: X });
  assert.equal(cpuMove(column, X, Difficulty.HARD, () => 0.7), 4);

  const diagonal = makeBoard({ 0: O, 4: O, 2: X });
  assert.equal(cpuMove(diagonal, X, Difficulty.HARD, () => 0.7), 8);

  // O owns 0 and 2, X owns the centre: only 1 keeps X alive.
  const doubleThreat = fromString('202010000');
  assert.equal(cpuMove(doubleThreat, X, Difficulty.HARD, () => 0), 1);
  assert.equal(cpuMove(doubleThreat, X, Difficulty.HARD, () => 0.999999), 1);
});

test('HARD prefers a forced win over a drawing move', () => {
  // X: 0,2  O: 1,3, X to move. Minimax: 4 and 8 win, 5 and 7 draw, 6 loses.
  const board = fromString('121200000');
  for (const value of [0, 0.1, 0.5, 0.9, 0.999999]) {
    const move = cpuMove(board, X, Difficulty.HARD, () => value);
    assert.ok([4, 8].includes(move), `expected a winning move, played ${move}`);
  }
});

test('HARD finds a fork that wins in three of its own moves', () => {
  // X: 0,2  O: 1,6, X to move: only 8 (double threat on 4 and 5) wins.
  const board = fromString('121000200');
  for (const value of [0, 0.33, 0.66, 0.999999]) {
    assert.equal(cpuMove(board, X, Difficulty.HARD, () => value), 8);
  }

  // From there HARD must convert against random defence, every time.
  const rng = mulberry32(20261202);
  for (let game = 0; game < 30; game += 1) {
    const result = playFrom(board, Cell.X, Cell.X, rng);
    assert.equal(result, Result.X_WINS, `game ${game} should be won by HARD(X)`);
  }
});

test('HARD never loses from an empty board against itself: draws', () => {
  const rng = mulberry32(1234);
  for (let game = 0; game < 12; game += 1) {
    let board = createBoard();
    for (let ply = 0; ply < 9; ply += 1) {
      const side = ply % 2 === 0 ? Cell.X : Cell.O;
      board = applyMove(board, cpuMove(board, side, Difficulty.HARD, rng), side);
      const result = getResult(board);
      if (result !== Result.NONE) {
        assert.equal(result, Result.DRAW, `game ${game} ended ${result} on ${board.join('')}`);
        break;
      }
    }
    assert.equal(getResult(board), Result.DRAW, `game ${game} must be a draw`);
  }
});

/* ------------------------------------------------------------------ *
 * Simulation: HARD never loses
 * ------------------------------------------------------------------ */

test('simulation: HARD as O never loses against EASY (200 games)', () => {
  const rng = mulberry32(20261202);
  let wins = 0;
  let draws = 0;

  for (let game = 0; game < 200; game += 1) {
    const { board, result } = playGame(Cell.O, rng);
    assert.notEqual(result, Result.X_WINS, `HARD(O) lost game ${game} on ${board.join('')}`);
    assert.notEqual(result, Result.NONE, `game ${game} terminated`);
    if (result === Result.O_WINS) wins += 1;
    if (result === Result.DRAW) {
      draws += 1;
      assert.equal(availableMoves(board).length, 0, `draw game ${game} filled the board`);
    }
    assert.equal(getWinningLine(board) === null, result === Result.DRAW);
  }
  assert.equal(wins + draws, 200, 'every game accounted for');
  assert.ok(wins > 0, 'HARD wins games against random play');
});

test('simulation: HARD as X never loses against EASY (200 games)', () => {
  const rng = mulberry32(987654321);
  let wins = 0;
  let draws = 0;

  for (let game = 0; game < 200; game += 1) {
    const { board, result } = playGame(Cell.X, rng);
    assert.notEqual(result, Result.O_WINS, `HARD(X) lost game ${game} on ${board.join('')}`);
    assert.notEqual(result, Result.NONE, `game ${game} terminated`);
    if (result === Result.X_WINS) wins += 1;
    if (result === Result.DRAW) {
      draws += 1;
      assert.equal(availableMoves(board).length, 0, `draw game ${game} filled the board`);
    }
  }
  assert.equal(wins + draws, 200, 'every game accounted for');
  assert.ok(wins > 0, 'HARD wins games against random play');
});
