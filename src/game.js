/**
 * Tic-tac-toe game logic + CPU opponent.
 *
 * Pure ES module: no DOM, no dependencies, no globals other than the module
 * itself. Everything is a plain number / array / object so the UI layer can
 * serialize state freely.
 *
 * Boards are flat arrays of length size * size, row-major:
 *   index = row * size + col
 */

export const EMPTY = 0;
export const HUMAN = 1;
export const CPU = 2;

export const STATUS = {
  PLAYING: 0,
  HUMAN_WON: 1,
  CPU_WON: 2,
  DRAW: 3,
};

export const MODES = {
  3: { size: 3, winLength: 3 },
  5: { size: 5, winLength: 4 },
};

/** [dRow, dCol]: horizontal, vertical, diagonal down-right, diagonal down-left. */
const DIRECTIONS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

/* ------------------------------------------------------------------ */
/* line cache                                                          */
/* ------------------------------------------------------------------ */

/** @type {Map<string, number[][]>} key `size:winLength` -> all winning lines */
const lineCache = new Map();

/**
 * Every run of `winLength` consecutive cells in the four directions, as
 * arrays of flat indices. Cached per (size, winLength).
 *
 * @param {number} size
 * @param {number} winLength
 * @returns {number[][]}
 */
function getLines(size, winLength) {
  const key = size + ':' + winLength;
  let lines = lineCache.get(key);
  if (lines) return lines;

  lines = [];
  for (const [dr, dc] of DIRECTIONS) {
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const endR = r + dr * (winLength - 1);
        const endC = c + dc * (winLength - 1);
        if (endR < 0 || endR >= size || endC < 0 || endC >= size) continue;
        const line = new Array(winLength);
        for (let k = 0; k < winLength; k++) {
          line[k] = (r + dr * k) * size + (c + dc * k);
        }
        lines.push(line);
      }
    }
  }
  lineCache.set(key, lines);
  return lines;
}

/* ------------------------------------------------------------------ */
/* board helpers                                                       */
/* ------------------------------------------------------------------ */

function checkSize(size) {
  if (!Number.isInteger(size) || size < 1) {
    throw new Error('size must be a positive integer, got ' + String(size));
  }
}

/**
 * @param {number} size board side length
 * @returns {number[]} flat board of length size*size filled with EMPTY
 */
export function createBoard(size) {
  checkSize(size);
  const board = new Array(size * size);
  board.fill(EMPTY);
  return board;
}

function checkBoard(board, size) {
  if (!Array.isArray(board)) {
    throw new Error('board must be an array');
  }
  checkSize(size);
  if (board.length !== size * size) {
    throw new Error('board length ' + board.length + ' does not match size ' + size);
  }
}

/**
 * Play `player` at `index`. Never mutates `board`.
 *
 * @param {number[]} board
 * @param {number} index
 * @param {number} player HUMAN or CPU
 * @returns {number[]} a NEW board array
 * @throws {Error} if `index` is out of range, the cell is not EMPTY,
 *   or `player` is not HUMAN/CPU
 */
export function applyMove(board, index, player) {
  if (!Array.isArray(board)) {
    throw new Error('board must be an array');
  }
  if (!Number.isInteger(index) || index < 0 || index >= board.length) {
    throw new Error('index out of range: ' + String(index));
  }
  if (player !== HUMAN && player !== CPU) {
    throw new Error('player must be HUMAN or CPU, got ' + String(player));
  }
  if (board[index] !== EMPTY) {
    throw new Error('cell ' + index + ' is not empty');
  }
  const next = board.slice();
  next[index] = player;
  return next;
}

/** Flat indices of every EMPTY cell, ascending. */
function listEmpty(board) {
  const out = [];
  for (let i = 0; i < board.length; i++) {
    if (board[i] === EMPTY) out.push(i);
  }
  return out;
}

function isFull(board) {
  for (let i = 0; i < board.length; i++) {
    if (board[i] === EMPTY) return false;
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* winner / status                                                     */
/* ------------------------------------------------------------------ */

/**
 * Internal: winner value (HUMAN/CPU) found by scanning precomputed lines,
 * or EMPTY when there is none. Hot path of every search, so it is allocation
 * free.
 *
 * @param {number[]} board
 * @param {number[][]} lines
 * @returns {number}
 */
function winnerValue(board, lines) {
  for (let l = 0; l < lines.length; l++) {
    const line = lines[l];
    const player = board[line[0]];
    if (player === EMPTY) continue;
    let won = true;
    for (let k = 1; k < line.length; k++) {
      if (board[line[k]] !== player) {
        won = false;
        break;
      }
    }
    if (won) return player;
  }
  return EMPTY;
}

/**
 * Find the winning line on a board.
 *
 * @param {number[]} board
 * @param {number} size
 * @param {number} winLength
 * @returns {{player: number, line: number[]} | null}
 *   `line` holds the winning cell indices in board order, or null when nobody
 *   has won yet.
 */
export function getWinner(board, size, winLength) {
  checkBoard(board, size);
  const lines = getLines(size, winLength);
  for (let l = 0; l < lines.length; l++) {
    const line = lines[l];
    const player = board[line[0]];
    if (player === EMPTY) continue;
    let won = true;
    for (let k = 1; k < line.length; k++) {
      if (board[line[k]] !== player) {
        won = false;
        break;
      }
    }
    if (won) return { player, line: line.slice() };
  }
  return null;
}

/**
 * @param {number[]} board
 * @param {number} size
 * @param {number} winLength
 * @returns {number} one of STATUS.*
 */
export function getStatus(board, size, winLength) {
  const winner = getWinner(board, size, winLength);
  if (winner) {
    return winner.player === HUMAN ? STATUS.HUMAN_WON : STATUS.CPU_WON;
  }
  return isFull(board) ? STATUS.DRAW : STATUS.PLAYING;
}

/* ------------------------------------------------------------------ */
/* CPU                                                                 */
/* ------------------------------------------------------------------ */

const WIN_SCORE = 1e6;

/**
 * Index of a cell where `player` wins immediately, or -1.
 * Mutates and restores `board` (caller passes a private copy).
 */
function findImmediateWin(board, lines, empties, player) {
  for (let e = 0; e < empties.length; e++) {
    const i = empties[e];
    board[i] = player;
    const won = winnerValue(board, lines) === player;
    board[i] = EMPTY;
    if (won) return i;
  }
  return -1;
}

/**
 * Candidate moves for the heuristic search: empty cells adjacent
 * (including diagonally) to any occupied cell. When the board is empty the
 * center is returned.
 */
function getCandidates(board, size) {
  const n = size * size;
  const hasStone = board.some((v) => v !== EMPTY);
  if (!hasStone) {
    const center = Math.floor(n / 2);
    return [center];
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    if (board[i] !== EMPTY) continue;
    const r = (i / size) | 0;
    const c = i % size;
    let near = false;
    for (let dr = -1; dr <= 1 && !near; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
        if (board[nr * size + nc] !== EMPTY) {
          near = true;
          break;
        }
      }
    }
    if (near) out.push(i);
  }
  return out;
}

/* ------------------------- exact 3x3 minimax ----------------------- */

/** Memo cache for exact 3x3 results: `size:winLength:board` -> move index.
 *  Only positions with the CPU to move are cached (the only search entry
 *  point is getCpuMove, which always plays for the CPU). */
const cpuMoveCache = new Map();
const CPU_CACHE_LIMIT = 200000;

/**
 * Negamax-free plain minimax on a mutable board.
 * Returns a score from the CPU's point of view; wins are better the sooner
 * they come (10 - depth) and losses the later (depth - 10).
 */
function minimax(board, lines, player, depth, alpha, beta) {
  const w = winnerValue(board, lines);
  if (w === CPU) return 10 - depth;
  if (w === HUMAN) return depth - 10;

  let any = false;
  if (player === CPU) {
    let best = -Infinity;
    for (let i = 0; i < board.length; i++) {
      if (board[i] !== EMPTY) continue;
      any = true;
      board[i] = CPU;
      const s = minimax(board, lines, HUMAN, depth + 1, alpha, beta);
      board[i] = EMPTY;
      if (s > best) best = s;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return any ? best : 0; // full board -> draw
  }

  let best = Infinity;
  for (let i = 0; i < board.length; i++) {
    if (board[i] !== EMPTY) continue;
    any = true;
    board[i] = HUMAN;
    const s = minimax(board, lines, CPU, depth + 1, alpha, beta);
    board[i] = EMPTY;
    if (s < best) best = s;
    if (best < beta) beta = best;
    if (alpha >= beta) break;
  }
  return any ? best : 0;
}

/** Best move for CPU on a 3x3 board by exhaustive minimax. `board` is private. */
function bestMoveExact(board, size, winLength, lines) {
  const key = size + ':' + winLength + ':' + board.join('');
  const cached = cpuMoveCache.get(key);
  if (cached !== undefined) return cached;

  let bestScore = -Infinity;
  let bestMove = -1;
  for (let i = 0; i < board.length; i++) {
    if (board[i] !== EMPTY) continue;
    board[i] = CPU;
    const s = minimax(board, lines, HUMAN, 1, -Infinity, Infinity);
    board[i] = EMPTY;
    if (s > bestScore) {
      bestScore = s;
      bestMove = i;
      if (s === 10) break; // fastest possible win, nothing beats it
    }
  }

  if (cpuMoveCache.size >= CPU_CACHE_LIMIT) cpuMoveCache.clear();
  cpuMoveCache.set(key, bestMove);
  return bestMove;
}

/* -------------------- heuristic search (5x5 etc.) ------------------ */

/**
 * Score every window of winLength cells. A window counts only when it holds
 * pieces of a single side; more pieces -> exponentially more valuable.
 * Positive is good for CPU.
 */
function evaluate(board, windows, weights) {
  let score = 0;
  for (let w = 0; w < windows.length; w++) {
    const win = windows[w];
    let cpu = 0;
    let human = 0;
    for (let k = 0; k < win.length; k++) {
      const v = board[win[k]];
      if (v === CPU) cpu++;
      else if (v === HUMAN) human++;
    }
    if (cpu !== 0 && human !== 0) continue;
    if (cpu !== 0) score += weights[cpu];
    else if (human !== 0) score -= weights[human] * 1.15; // slight defensive bias
  }
  return score;
}

function buildWeights(winLength) {
  const w = new Array(winLength + 1).fill(0);
  for (let k = 1; k <= winLength; k++) w[k] = Math.pow(10, k);
  return w;
}

/**
 * Depth-limited negamax with alpha-beta pruning.
 * `board` is a private mutable copy.
 */
function negamax(board, ctx, player, depth, alpha, beta) {
  ctx.nodes++;
  const w = winnerValue(board, ctx.lines);
  if (w === CPU) return WIN_SCORE + depth; // faster wins score higher
  if (w === HUMAN) return -(WIN_SCORE + depth);
  if (depth <= 0 || ctx.nodes > ctx.nodeLimit) {
    const s = evaluate(board, ctx.windows, ctx.weights);
    return player === CPU ? s : -s;
  }

  const moves = ctx.orderedMoves(board, player, depth);
  if (moves.length === 0) return 0; // full board -> draw

  const other = player === CPU ? HUMAN : CPU;
  let best = -Infinity;
  for (let m = 0; m < moves.length; m++) {
    const i = moves[m];
    board[i] = player;
    const s = -negamax(board, ctx, other, depth - 1, -beta, -alpha);
    board[i] = EMPTY;
    if (s > best) best = s;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

/** Best move for CPU by heuristic search. `board` is a private mutable copy. */
function bestMoveHeuristic(board, size, winLength, lines, maxDepth) {
  const windows = lines; // every window of winLength cells is also a winning line
  const weights = buildWeights(winLength);
  const ctx = {
    lines,
    windows,
    weights,
    nodes: 0,
    nodeLimit: 4000000,
    /** Candidate moves, greedily ordered at the shallowest plies. */
    orderedMoves(b, player, depth) {
      const cands = getCandidates(b, size);
      if (depth < maxDepth - 1 || cands.length < 2) return cands;
      // Greedy ordering at the shallowest plies makes alpha-beta cut hard.
      const scored = new Array(cands.length);
      for (let i = 0; i < cands.length; i++) {
        const cell = cands[i];
        b[cell] = player;
        const s = evaluate(b, windows, weights);
        b[cell] = EMPTY;
        scored[i] = { cell, s };
      }
      scored.sort((a, b2) => b2.s - a.s);
      return scored.map((x) => x.cell);
    },
  };

  const rootMoves = ctx.orderedMoves(board, CPU, maxDepth);
  if (rootMoves.length === 0) {
    throw new Error('no empty cell available');
  }

  let bestScore = -Infinity;
  let bestMove = rootMoves[0];
  let alpha = -Infinity;
  for (let m = 0; m < rootMoves.length; m++) {
    const i = rootMoves[m];
    board[i] = CPU;
    const s = -negamax(board, ctx, HUMAN, maxDepth - 1, -Infinity, -alpha);
    board[i] = EMPTY;
    if (s > bestScore) {
      bestScore = s;
      bestMove = i;
      if (bestScore > alpha) alpha = bestScore;
    }
  }
  return bestMove;
}

/**
 * Pick a move for the CPU.
 *
 * - 3x3: exact minimax, unbeatable.
 * - larger boards (5x5 / winLength 4): immediate win, then immediate block,
 *   then depth-limited alpha-beta over the neighbourhood of the stones.
 *
 * @param {number[]} board
 * @param {number} size
 * @param {number} winLength
 * @returns {number} index of an EMPTY cell
 * @throws {Error} when the board has no EMPTY cell (or is malformed)
 */
export function getCpuMove(board, size, winLength) {
  checkBoard(board, size);
  if (!Number.isInteger(winLength) || winLength < 1 || winLength > size) {
    throw new Error('winLength must be between 1 and size, got ' + String(winLength));
  }

  const lines = getLines(size, winLength);
  const work = board.slice(); // private mutable copy for the searches
  const empties = listEmpty(work);
  if (empties.length === 0) {
    throw new Error('no empty cell available');
  }

  // 1. Take a win right now.
  const win = findImmediateWin(work, lines, empties, CPU);
  if (win !== -1) return win;

  // 2. Deny the human's win right now.
  const block = findImmediateWin(work, lines, empties, HUMAN);
  if (block !== -1) return block;

  // 3. Search.
  if (size <= 3) {
    return bestMoveExact(work, size, winLength, lines);
  }
  const maxDepth = size <= 5 ? 4 : 2;
  return bestMoveHeuristic(work, size, winLength, lines, maxDepth);
}
