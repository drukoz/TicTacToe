/**
 * Tic-tac-toe rules and CPU player.
 *
 * Pure ES module: no imports, no DOM access, no globals other than the
 * `Math.random` default argument. It runs unchanged in a browser
 * (`<script type="module">`) and in Node.
 *
 * A board is an array of 9 numbers (Cell values), index 0..8 row-major:
 *
 *     0 | 1 | 2
 *     ---------
 *     3 | 4 | 5
 *     ---------
 *     6 | 7 | 8
 */

export const Cell = Object.freeze({ EMPTY: 0, X: 1, O: 2 });

export const Difficulty = Object.freeze({ EASY: 0, MEDIUM: 1, HARD: 2 });

export const Result = Object.freeze({ NONE: 0, X_WINS: 1, O_WINS: 2, DRAW: 3 });

const SIDE_COUNT = 3;
const CELL_COUNT = SIDE_COUNT * SIDE_COUNT;

/** The 8 winning lines (rows, columns, diagonals). Internal, not exported. */
const LINES = Object.freeze(
  [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ].map((line) => Object.freeze(line)),
);

/* ------------------------------------------------------------------ *
 * Validation helpers
 * ------------------------------------------------------------------ */

function isCell(value) {
  return value === Cell.EMPTY || value === Cell.X || value === Cell.O;
}

function assertBoard(board) {
  if (!Array.isArray(board)) {
    throw new TypeError('board must be an array of 9 cell values');
  }
  if (board.length !== CELL_COUNT) {
    throw new TypeError(`board must have exactly ${CELL_COUNT} cells, got ${board.length}`);
  }
  for (let i = 0; i < CELL_COUNT; i += 1) {
    if (!isCell(board[i])) {
      throw new TypeError(`board[${i}] must be a Cell value, got ${String(board[i])}`);
    }
  }
}

function assertPlayer(player) {
  if (player !== Cell.X && player !== Cell.O) {
    throw new TypeError(`player must be Cell.X or Cell.O, got ${String(player)}`);
  }
}

function otherPlayer(player) {
  return player === Cell.X ? Cell.O : Cell.X;
}

function winResultOf(player) {
  return player === Cell.X ? Result.X_WINS : Result.O_WINS;
}

/* ------------------------------------------------------------------ *
 * Fast internal core (no validation, used by the search below)
 * ------------------------------------------------------------------ */

function lineOf(board) {
  for (let i = 0; i < LINES.length; i += 1) {
    const [a, b, c] = LINES[i];
    const value = board[a];
    if (value !== Cell.EMPTY && value === board[b] && value === board[c]) {
      return LINES[i];
    }
  }
  return null;
}

function emptiesOf(board) {
  const moves = [];
  for (let i = 0; i < CELL_COUNT; i += 1) {
    if (board[i] === Cell.EMPTY) moves.push(i);
  }
  return moves;
}

function resultOf(board) {
  const line = lineOf(board);
  if (line !== null) return board[line[0]] === Cell.X ? Result.X_WINS : Result.O_WINS;
  return emptiesOf(board).length === 0 ? Result.DRAW : Result.NONE;
}

function place(board, index, player) {
  const next = board.slice();
  next[index] = player;
  return next;
}

/* ------------------------------------------------------------------ *
 * Public API
 * ------------------------------------------------------------------ */

/** @returns {number[]} a fresh empty board (9 x Cell.EMPTY) */
export function createBoard() {
  return new Array(CELL_COUNT).fill(Cell.EMPTY);
}

/**
 * @param {number[]} board
 * @returns {number[]} indexes of the empty cells, ascending
 */
export function availableMoves(board) {
  assertBoard(board);
  return emptiesOf(board);
}

/**
 * Play `player` at `index`. Never mutates `board`.
 * @returns {number[]} a new board
 */
export function applyMove(board, index, player) {
  assertBoard(board);
  if (!Number.isInteger(index) || index < 0 || index >= CELL_COUNT) {
    throw new Error(`index must be an integer in 0..${CELL_COUNT - 1}, got ${String(index)}`);
  }
  assertPlayer(player);
  if (board[index] !== Cell.EMPTY) {
    throw new Error(`cell ${index} is not empty`);
  }
  return place(board, index, player);
}

/**
 * @param {number[]} board
 * @returns {number} a Result value
 */
export function getResult(board) {
  assertBoard(board);
  return resultOf(board);
}

/**
 * @param {number[]} board
 * @returns {number[] | null} the three indexes of the winning line, or null
 */
export function getWinningLine(board) {
  assertBoard(board);
  const line = lineOf(board);
  return line === null ? null : line.slice();
}

/* ------------------------------------------------------------------ *
 * CPU player
 * ------------------------------------------------------------------ */

function pickRandom(moves, rng) {
  const r = rng();
  if (typeof r !== 'number' || Number.isNaN(r)) {
    throw new TypeError('rng() must return a number in [0, 1)');
  }
  // Clamp so an rng returning exactly 1 (or slightly more) stays in range.
  const ratio = r < 0 ? 0 : Math.min(r, 0.999999999999);
  return moves[Math.floor(ratio * moves.length)];
}

function easyMove(board, cpuPlayer, moves, rng) {
  return pickRandom(moves, rng);
}

/** Win when possible, otherwise block the opponent's win, otherwise random. */
function mediumMove(board, cpuPlayer, moves, rng) {
  const opponent = otherPlayer(cpuPlayer);
  const myWin = winResultOf(cpuPlayer);
  const theirWin = winResultOf(opponent);

  for (const move of moves) {
    if (resultOf(place(board, move, cpuPlayer)) === myWin) return move;
  }
  for (const move of moves) {
    if (resultOf(place(board, move, opponent)) === theirWin) return move;
  }
  return pickRandom(moves, rng);
}

/**
 * Exact minimax value of `board` with `sideToMove` to play, seen from
 * `cpu`'s point of view. Terminal scores are graded by how deep they are
 * (fewer plies for a CPU win is better, more plies for a CPU loss is
 * better), computed from the number of filled cells so the value of a
 * position depends only on the position itself and can be memoised.
 */
const searchCache = new Map();

function search(board, cpu, sideToMove) {
  const key = `${board.join('')}|${cpu}|${sideToMove}`;
  const cached = searchCache.get(key);
  if (cached !== undefined) return cached;

  const result = resultOf(board);
  let value;
  if (result === Result.DRAW) {
    value = 0;
  } else if (result === Result.X_WINS || result === Result.O_WINS) {
    const winner = result === Result.X_WINS ? Cell.X : Cell.O;
    const plies = CELL_COUNT - emptiesOf(board).length;
    value = winner === cpu ? 10 - plies : plies - 10;
  } else {
    const maximizing = sideToMove === cpu;
    value = maximizing ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;
    for (const move of emptiesOf(board)) {
      const score = search(place(board, move, sideToMove), cpu, otherPlayer(sideToMove));
      value = maximizing ? Math.max(value, score) : Math.min(value, score);
    }
  }

  searchCache.set(key, value);
  return value;
}

/** Perfect play: pick a move whose minimax value is maximal. */
function hardMove(board, cpuPlayer, moves, rng) {
  const opponent = otherPlayer(cpuPlayer);
  let bestScore = Number.NEGATIVE_INFINITY;
  let bestMoves = [];

  for (const move of moves) {
    const score = search(place(board, move, cpuPlayer), cpuPlayer, opponent);
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [move];
    } else if (score === bestScore) {
      bestMoves.push(move);
    }
  }
  return pickRandom(bestMoves, rng);
}

/**
 * Choose the CPU's next move.
 *
 * @param {number[]} board
 * @param {number} cpuPlayer  Cell.X or Cell.O
 * @param {number} difficulty Difficulty.EASY | MEDIUM | HARD
 * @param {() => number} [rng=Math.random] source of randomness, in [0, 1)
 * @returns {number} index of an empty cell
 * @throws {Error} if the board has no empty cell, or the difficulty is unknown
 */
export function cpuMove(board, cpuPlayer, difficulty, rng = Math.random) {
  assertBoard(board);
  assertPlayer(cpuPlayer);
  if (typeof rng !== 'function') {
    throw new TypeError('rng must be a function returning a number in [0, 1)');
  }

  const moves = emptiesOf(board);
  if (moves.length === 0) {
    throw new Error('no moves available');
  }

  switch (difficulty) {
    case Difficulty.EASY:
      return easyMove(board, cpuPlayer, moves, rng);
    case Difficulty.MEDIUM:
      return mediumMove(board, cpuPlayer, moves, rng);
    case Difficulty.HARD:
      return hardMove(board, cpuPlayer, moves, rng);
    default:
      throw new RangeError(
        `unknown difficulty ${String(difficulty)} (use a Difficulty value)`,
      );
  }
}
