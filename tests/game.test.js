import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../src/game.js';

const { EMPTY, HUMAN, CPU, STATUS, MODES, createBoard, applyMove, getWinner, getStatus, getCpuMove } = api;

const SIZE3 = MODES[3];
const SIZE5 = MODES[5];

/** Fresh 3x3 board with the given placements: place([HUMAN, [0,1]], [CPU, [8]]) */
function board3(pairs) {
  const b = createBoard(3);
  for (const [player, cells] of pairs) for (const c of cells) b[c] = player;
  return b;
}

function board5(pairs) {
  const b = createBoard(5);
  for (const [player, cells] of pairs) for (const c of cells) b[c] = player;
  return b;
}

function emptyCells(board) {
  const out = [];
  for (let i = 0; i < board.length; i++) if (board[i] === EMPTY) out.push(i);
  return out;
}

/* ------------------------------- contract -------------------------- */

test('exports exactly the documented contract', () => {
  assert.deepEqual(
    Object.keys(api).sort(),
    ['CPU', 'EMPTY', 'HUMAN', 'MODES', 'STATUS', 'applyMove', 'createBoard', 'getCpuMove', 'getStatus', 'getWinner'].sort()
  );
  assert.equal(EMPTY, 0);
  assert.equal(HUMAN, 1);
  assert.equal(CPU, 2);
  assert.deepEqual(STATUS, { PLAYING: 0, HUMAN_WON: 1, CPU_WON: 2, DRAW: 3 });
  assert.deepEqual(MODES, { 3: { size: 3, winLength: 3 }, 5: { size: 5, winLength: 4 } });
  for (const fn of [createBoard, applyMove, getWinner, getStatus, getCpuMove]) {
    assert.equal(typeof fn, 'function');
  }
});

/* ---------------------------- board helpers ------------------------ */

test('createBoard builds flat boards of 9 and 25 EMPTY cells', () => {
  const b3 = createBoard(3);
  assert.equal(b3.length, 9);
  assert.ok(b3.every((v) => v === EMPTY));
  const b5 = createBoard(5);
  assert.equal(b5.length, 25);
  assert.ok(b5.every((v) => v === EMPTY));
  assert.ok(Array.isArray(b3));
});

test('applyMove returns a new array and never mutates', () => {
  const b = createBoard(3);
  const next = applyMove(b, 4, HUMAN);
  assert.notEqual(next, b);
  assert.equal(next[4], HUMAN);
  assert.equal(b[4], EMPTY, 'original board untouched');
  assert.equal(next.length, 9);
  assert.equal(emptyCells(next).length, 8);

  const b5 = createBoard(5);
  const next5 = applyMove(b5, 24, CPU);
  assert.equal(next5[24], CPU);
  assert.equal(b5[24], EMPTY);
  assert.equal(next5.length, 25);
});

test('applyMove throws on an occupied cell and on out-of-range indices', () => {
  const b = applyMove(createBoard(3), 0, CPU);
  assert.throws(() => applyMove(b, 0, HUMAN), Error);
  assert.throws(() => applyMove(b, 0, CPU), /not empty/);
  assert.throws(() => applyMove(b, -1, HUMAN), Error);
  assert.throws(() => applyMove(b, 9, HUMAN), Error);
  assert.throws(() => applyMove(b, 1.5, HUMAN), Error);
  // the board is unchanged by the failed attempts
  assert.deepEqual(b, [CPU, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY]);
});

/* ------------------------------- getWinner ------------------------- */

test('getWinner detects all four line directions on 3x3', () => {
  const row = board3([[CPU, [0, 1, 2]]]);
  assert.deepEqual(getWinner(row, 3, 3), { player: CPU, line: [0, 1, 2] });

  const col = board3([[HUMAN, [0, 3, 6]]]);
  assert.deepEqual(getWinner(col, 3, 3), { player: HUMAN, line: [0, 3, 6] });

  const downRight = board3([[CPU, [0, 4, 8]]]);
  assert.deepEqual(getWinner(downRight, 3, 3), { player: CPU, line: [0, 4, 8] });

  const downLeft = board3([[HUMAN, [2, 4, 6]]]);
  assert.deepEqual(getWinner(downLeft, 3, 3), { player: HUMAN, line: [2, 4, 6] });

  const middle = board3([[CPU, [3, 4, 5]]]);
  assert.deepEqual(getWinner(middle, 3, 3), { player: CPU, line: [3, 4, 5] });
});

test('getWinner returns null with no winner, and the line is a copy', () => {
  assert.equal(getWinner(createBoard(3), 3, 3), null);
  assert.equal(getWinner(board3([[CPU, [0, 1]], [HUMAN, [3, 4]]]), 3, 3), null);

  const b = board3([[CPU, [0, 4, 8]]]);
  const result = getWinner(b, 3, 3);
  result.line[0] = 99;
  assert.deepEqual(getWinner(b, 3, 3).line, [0, 4, 8]);
});

test('getWinner detects 4-in-a-row inside a 5x5 board', () => {
  // main diagonal 6, 12, 18, 24
  const diag = board5([[CPU, [6, 12, 18, 24]]]);
  assert.deepEqual(getWinner(diag, 5, 4), { player: CPU, line: [6, 12, 18, 24] });

  // row 0, cells 1, 2, 3, 4
  const row = board5([[HUMAN, [1, 2, 3, 4]]]);
  assert.deepEqual(getWinner(row, 5, 4), { player: HUMAN, line: [1, 2, 3, 4] });

  // column 1, cells 1, 6, 11, 16
  const col = board5([[CPU, [1, 6, 11, 16]]]);
  assert.deepEqual(getWinner(col, 5, 4), { player: CPU, line: [1, 6, 11, 16] });

  // diagonal down-left: 3, 7, 11, 15
  const anti = board5([[HUMAN, [3, 7, 11, 15]]]);
  assert.deepEqual(getWinner(anti, 5, 4), { player: HUMAN, line: [3, 7, 11, 15] });
});

test('getWinner needs 4 in a row on 5x5: three is not enough', () => {
  assert.equal(getWinner(board5([[CPU, [6, 12, 18]]]), 5, 4), null);
  assert.equal(getWinner(board5([[HUMAN, [1, 2, 3]]]), 5, 4), null);
  assert.equal(getWinner(board5([[CPU, [0, 4, 8]]]), 5, 4), null);
  assert.equal(getWinner(createBoard(5), 5, 4), null);
});

/* ------------------------------- getStatus ------------------------- */

test('getStatus reports winner, ongoing game and draw', () => {
  assert.equal(getStatus(createBoard(3), 3, 3), STATUS.PLAYING);
  assert.equal(getStatus(board3([[HUMAN, [0, 1, 2]]]), 3, 3), STATUS.HUMAN_WON);
  assert.equal(getStatus(board3([[CPU, [2, 4, 6]]]), 3, 3), STATUS.CPU_WON);
  assert.equal(getStatus(board5([[CPU, [6, 12, 18, 24]]]), 5, 4), STATUS.CPU_WON);
  assert.equal(getStatus(board5([[CPU, [6, 12, 18]]]), 5, 4), STATUS.PLAYING);

  // full 3x3 board, nobody won
  const draw = board3([[HUMAN, [0, 1, 5, 6, 8]], [CPU, [2, 3, 4, 7]]]);
  assert.equal(emptyCells(draw).length, 0);
  assert.equal(getWinner(draw, 3, 3), null);
  assert.equal(getStatus(draw, 3, 3), STATUS.DRAW);
});

/* ---------------------------- CPU tactics -------------------------- */

function assertValidCpuMove(board, move, size, winLength) {
  assert.ok(Number.isInteger(move), 'move must be an integer index');
  assert.ok(move >= 0 && move < size * size, 'move must be on the board');
  assert.equal(board[move], EMPTY, 'move must be an EMPTY cell');
  assert.equal(getStatus(board, size, winLength), STATUS.PLAYING, 'CPU must not move on a finished board');
}

test('CPU takes an immediate win on 3x3', () => {
  const b = board3([[CPU, [0, 1]], [HUMAN, [3, 4]]]);
  const move = getCpuMove(b, 3, 3);
  assertValidCpuMove(b, move, 3, 3);
  assert.equal(move, 2);
  assert.equal(getStatus(applyMove(b, move, CPU), 3, 3), STATUS.CPU_WON);
});

test('CPU blocks an immediate human win on 3x3', () => {
  const b = board3([[HUMAN, [0, 3]], [CPU, [4]]]);
  const move = getCpuMove(b, 3, 3);
  assertValidCpuMove(b, move, 3, 3);
  assert.equal(move, 6, 'the only threat is the last cell of column 0');
  // after the block, the human has no immediate win left
  const after = applyMove(b, move, CPU);
  for (const i of emptyCells(after)) {
    assert.equal(getWinner(applyMove(after, i, HUMAN), 3, 3), null, 'human threat at ' + i + ' not blocked');
  }
});

test('CPU takes an immediate win on 5x5', () => {
  const b = board5([[CPU, [6, 12, 18]], [HUMAN, [0, 1]]]);
  const move = getCpuMove(b, 5, 4);
  assertValidCpuMove(b, move, 5, 4);
  assert.equal(move, 24);
  assert.equal(getStatus(applyMove(b, move, CPU), 5, 4), STATUS.CPU_WON);
});

test('CPU blocks an immediate human win on 5x5', () => {
  // human 6,12,18 threatens 24; cell 0 blocks the other diagonal window
  const b = board5([[HUMAN, [6, 12, 18]], [CPU, [0, 20]]]);
  const move = getCpuMove(b, 5, 4);
  assertValidCpuMove(b, move, 5, 4);
  assert.equal(move, 24);
  const after = applyMove(b, move, CPU);
  for (const i of emptyCells(after)) {
    assert.equal(getWinner(applyMove(after, i, HUMAN), 5, 4), null, 'human threat at ' + i + ' not blocked');
  }
});

test('CPU prefers its own win over blocking on 5x5', () => {
  // CPU 6,12,18 wins at 24; human 20,21,23 threatens 22.
  const b = board5([[CPU, [6, 12, 18]], [HUMAN, [20, 21, 23]]]);
  assert.equal(getWinner(applyMove(b, 24, CPU), 5, 4).player, CPU);
  assert.equal(getWinner(applyMove(b, 22, HUMAN), 5, 4).player, HUMAN);
  const move = getCpuMove(b, 5, 4);
  assertValidCpuMove(b, move, 5, 4);
  assert.equal(getStatus(applyMove(b, move, CPU), 5, 4), STATUS.CPU_WON, 'must win instead of blocking');
});

test('getCpuMove throws on a full board', () => {
  const full3 = board3([[HUMAN, [0, 1, 5, 6, 8]], [CPU, [2, 3, 4, 7]]]);
  assert.throws(() => getCpuMove(full3, 3, 3), /no empty cell/i);
  const full5 = createBoard(5).map(() => CPU);
  assert.throws(() => getCpuMove(full5, 5, 4), /no empty cell/i);
});

test('CPU moves are legal replies on a mid-game 5x5 board', () => {
  const b = board5([[HUMAN, [6, 8, 16, 22]], [CPU, [7, 12, 13, 18]]]);
  const move = getCpuMove(b, 5, 4);
  assertValidCpuMove(b, move, 5, 4);
});

/* ------------------------ 3x3 is unbeatable ------------------------ */

/**
 * Walk every possible human move sequence; the CPU reply comes from
 * getCpuMove. Asserts the human never wins.
 *
 * The CPU contributes exactly one move per position, so the tree is exactly
 * "all human move sequences" (~768 CPU positions when the human starts).
 */
function exhaustivelyPlayHumanSide(firstMove) {
  const { size, winLength } = SIZE3;
  const board = createBoard(size);
  let positions = 0;

  const recurse = (turn) => {
    const winner = getWinner(board, size, winLength);
    if (winner) {
      assert.notEqual(winner.player, HUMAN, 'the human must never win: ' + board.join(''));
      return;
    }
    const empties = emptyCells(board);
    if (empties.length === 0) {
      assert.equal(getStatus(board, size, winLength), STATUS.DRAW);
      return;
    }
    if (turn === CPU) {
      positions++;
      const move = getCpuMove(board, size, winLength);
      assert.ok(Number.isInteger(move) && move >= 0 && move < board.length, 'cpu move in range: ' + move);
      assert.equal(board[move], EMPTY, 'cpu must pick an empty cell');
      board[move] = CPU;
      recurse(HUMAN);
      board[move] = EMPTY;
      return;
    }
    for (const i of empties) {
      board[i] = HUMAN;
      recurse(CPU);
      board[i] = EMPTY;
    }
  };

  recurse(firstMove);
  return positions;
}

test('3x3 CPU never loses when the human moves first (all games)', () => {
  const positions = exhaustivelyPlayHumanSide(HUMAN);
  assert.ok(positions > 700, 'the traversal must have explored every human sequence, saw ' + positions);
});

test('3x3 CPU never loses when the CPU moves first (all games)', () => {
  const positions = exhaustivelyPlayHumanSide(CPU);
  assert.ok(positions > 80, 'the traversal must have explored every human sequence, saw ' + positions);
});

test('3x3 CPU draws an empty board and wins a won position', () => {
  assert.equal(getStatus(applyMove(createBoard(3), getCpuMove(createBoard(3), 3, 3), CPU), 3, 3), STATUS.PLAYING);
  // CPU owns a row and is to move -> it wins.
  const b = board3([[CPU, [6, 7]], [HUMAN, [0, 1, 4]]]);
  const move = getCpuMove(b, 3, 3);
  assert.equal(move, 8);
});

/* --------------------------- 5x5 performance ----------------------- */

function timed(fn) {
  const started = performance.now();
  const value = fn();
  return { value, ms: performance.now() - started };
}

test('5x5 getCpuMove on an empty board is fast and valid', () => {
  const b = createBoard(5);
  const { value: move, ms } = timed(() => getCpuMove(b, 5, 4));
  assertValidCpuMove(b, move, 5, 4);
  assert.ok(ms < 1000, 'empty 5x5 board took ' + ms.toFixed(1) + 'ms');
});

test('5x5 getCpuMove on a mid-game board is fast and valid', () => {
  // Neither side has an immediate win, so this exercises the search.
  const b = board5([[HUMAN, [6, 8, 16, 22]], [CPU, [7, 12, 13, 18]]]);
  for (const i of emptyCells(b)) {
    assert.equal(getWinner(applyMove(b, i, HUMAN), 5, 4), null, 'test board: human threatens ' + i);
    assert.equal(getWinner(applyMove(b, i, CPU), 5, 4), null, 'test board: CPU threatens ' + i);
  }
  const { value: move, ms } = timed(() => getCpuMove(b, 5, 4));
  assertValidCpuMove(b, move, 5, 4);
  assert.ok(ms < 1000, 'mid-game 5x5 board took ' + ms.toFixed(1) + 'ms');
});

test('5x5 getCpuMove stays fast on a crowded late-game board', () => {
  const b = board5([[HUMAN, [0, 6, 16, 24, 11, 20, 4]], [CPU, [5, 10, 15, 21, 22, 23, 1]]]);
  assert.equal(getStatus(b, 5, 4), STATUS.PLAYING, 'board must still be playable');
  assert.equal(emptyCells(b).length, 11);
  const { value: move, ms } = timed(() => getCpuMove(b, 5, 4));
  assertValidCpuMove(b, move, 5, 4);
  assert.ok(ms < 1000, 'crowded 5x5 board took ' + ms.toFixed(1) + 'ms');
});
