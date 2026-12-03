/**
 * crossword.js — a pure, DOM-free crossword generator and answer checker.
 *
 * Everything here is plain data in, plain data out: no DOM, no window, no
 * dependencies. See the contract in the task brief:
 *
 *   Direction, Mark, normalizeAnswer, parseWordList, generateCrossword,
 *   checkLetters
 */

export const Direction = Object.freeze({ ACROSS: 0, DOWN: 1 });
export const Mark = Object.freeze({ NONE: 0, CORRECT: 1, WRONG: 2 });

const COMBINING_MARKS = /[\u0300-\u036f]/g;
const NOT_A_LETTER = /[^A-Z]/g;
const LINE_BREAKS = /\r\n|\r|\n/;

const DEFAULT_MAX_SIZE = 15;
const DEFAULT_ATTEMPTS = 30;
const MIN_ANSWER_LENGTH = 2;

/**
 * Uppercase a string and keep only A-Z: accents are stripped (NFD decomposition
 * followed by removing the combining marks), spaces, digits and punctuation
 * disappear with everything outside the latin alphabet.
 *
 * @param {unknown} text
 * @returns {string}
 */
export function normalizeAnswer(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(COMBINING_MARKS, '')
    .toUpperCase()
    .replace(NOT_A_LETTER, '');
}

/**
 * Parse a word list: one entry per non-empty line, `answer: clue` split on the
 * FIRST ':' (a line without ':' is a clue-less answer). Answers go through
 * normalizeAnswer(); answers shorter than 2 letters and duplicate answers (the
 * first one wins) are dropped; clues are trimmed.
 *
 * @param {unknown} text
 * @returns {Array<{ answer: string, clue: string }>}
 */
export function parseWordList(text) {
  const entries = [];
  const seen = new Set();
  for (const rawLine of String(text ?? '').split(LINE_BREAKS)) {
    const line = rawLine.trim();
    if (line === '') continue;
    const colon = line.indexOf(':');
    const answer = normalizeAnswer(colon === -1 ? line : line.slice(0, colon));
    const clue = colon === -1 ? '' : line.slice(colon + 1).trim();
    if (answer.length < MIN_ANSWER_LENGTH) continue;
    if (seen.has(answer)) continue;
    seen.add(answer);
    entries.push({ answer, clue });
  }
  return entries;
}

/* -------------------------------------------------------------------------- */
/* Generation internals                                                        */
/* -------------------------------------------------------------------------- */

/** Fisher-Yates shuffle; never returns an index outside [0, i]. */
function shuffle(list, rng) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const raw = Number(rng());
    const fraction = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999) : 0;
    const j = Math.floor(fraction * (i + 1));
    const swap = out[i];
    out[i] = out[j];
    out[j] = swap;
  }
  return out;
}

function stepOf(direction) {
  return direction === Direction.ACROSS
    ? { dx: 1, dy: 0 }
    : { dx: 0, dy: 1 };
}

function key(x, y) {
  return x + ',' + y;
}

/** Sparse board: cells keyed by "x,y" so negative coordinates are harmless. */
function createBoard(maxSize) {
  return {
    maxSize,
    letters: new Map(), // "x,y" -> solution letter
    across: new Set(), // cells covered by an ACROSS placement
    down: new Set(), // cells covered by a DOWN placement
    placements: [], // { answer, clue, x, y, direction }
    minX: 0,
    maxX: -1,
    minY: 0,
    maxY: -1,
  };
}

function areaOf(board) {
  return (board.maxX - board.minX + 1) * (board.maxY - board.minY + 1);
}

/**
 * Can `word` be placed at (x, y) going `direction`?
 *
 * Classic rules: letters must match at every shared cell, a same-direction
 * placement may never overlap, every brand-new cell needs both perpendicular
 * neighbours free, and the cells just before the start and just after the end
 * must be free. The result must stay inside maxSize x maxSize.
 *
 * @returns {{ crossings: number, area: number } | null}
 */
function evaluate(board, word, x, y, direction) {
  const { dx, dy } = stepOf(direction);
  const last = word.length - 1;
  const lastX = x + last * dx;
  const lastY = y + last * dy;

  const minX = Math.min(board.minX, Math.min(x, lastX));
  const maxX = Math.max(board.maxX, Math.max(x, lastX));
  const minY = Math.min(board.minY, Math.min(y, lastY));
  const maxY = Math.max(board.maxY, Math.max(y, lastY));
  if (maxX - minX + 1 > board.maxSize) return null;
  if (maxY - minY + 1 > board.maxSize) return null;

  let crossings = 0;
  for (let i = 0; i <= last; i++) {
    const cx = x + i * dx;
    const cy = y + i * dy;
    const cell = key(cx, cy);
    const occupied = board.letters.get(cell);
    if (occupied !== undefined) {
      if (occupied !== word[i]) return null;
      const sameDirection =
        direction === Direction.ACROSS ? board.across : board.down;
      if (sameDirection.has(cell)) return null; // same direction never overlaps
      crossings += 1;
      continue;
    }
    // A new letter cell may not touch an existing cell from the side.
    if (
      board.letters.has(key(cx - dy, cy + dx)) ||
      board.letters.has(key(cx + dy, cy - dx))
    ) {
      return null;
    }
  }

  // Dead ends: the cell before the start and the cell after the end are free.
  if (board.letters.has(key(x - dx, y - dy))) return null;
  if (board.letters.has(key(lastX + dx, lastY + dy))) return null;

  return { crossings, area: (maxX - minX + 1) * (maxY - minY + 1) };
}

function commit(board, entry, x, y, direction) {
  const { dx, dy } = stepOf(direction);
  for (let i = 0; i < entry.answer.length; i++) {
    const cell = key(x + i * dx, y + i * dy);
    board.letters.set(cell, entry.answer[i]);
    const lane = direction === Direction.ACROSS ? board.across : board.down;
    lane.add(cell);
  }
  const last = entry.answer.length - 1;
  board.minX = Math.min(board.minX, x, x + last * dx);
  board.maxX = Math.max(board.maxX, x, x + last * dx);
  board.minY = Math.min(board.minY, y, y + last * dy);
  board.maxY = Math.max(board.maxY, y, y + last * dy);
  board.placements.push({
    answer: entry.answer,
    clue: entry.clue,
    x,
    y,
    direction,
  });
}

/**
 * Best spot for `answer` on the current board, crossing at least one word.
 *
 * Every cell of every placed word is paired with every index of the new answer
 * (j walks the placed word, i walks `answer`), so a shared letter at any offset
 * in either word yields a candidate: the new word runs through that cell
 * perpendicular to the placed one, starting `i` steps back from it. The winner
 * is the valid candidate with the most crossings, ties broken by the smallest
 * resulting bounding box; ties beyond that keep the first candidate found, so a
 * given rng always gives the same puzzle.
 */
function findSpot(board, answer) {
  let best = null;
  const seen = new Set();
  for (const placed of board.placements) {
    const { dx, dy } = stepOf(placed.direction);
    const cross =
      placed.direction === Direction.ACROSS ? Direction.DOWN : Direction.ACROSS;
    const { dx: sx, dy: sy } = stepOf(cross);
    for (let j = 0; j < placed.answer.length; j++) {
      const cx = placed.x + j * dx;
      const cy = placed.y + j * dy;
      const letter = board.letters.get(key(cx, cy));
      for (let i = 0; i < answer.length; i++) {
        if (answer[i] !== letter) continue;
        const startX = cx - i * sx;
        const startY = cy - i * sy;
        const spot = startX + ',' + startY + ',' + cross;
        if (seen.has(spot)) continue;
        seen.add(spot);
        const scored = evaluate(board, answer, startX, startY, cross);
        if (scored === null || scored.crossings < 1) continue;
        if (
          best === null ||
          scored.crossings > best.crossings ||
          (scored.crossings === best.crossings && scored.area < best.area)
        ) {
          best = { ...scored, x: startX, y: startY, direction: cross };
        }
      }
    }
  }
  return best;
}

/** One greedy build over a given word order. */
function buildAttempt(ordered, maxSize) {
  const board = createBoard(maxSize);
  const unplaced = [];
  for (const entry of ordered) {
    if (
      board.placements.length === 0 &&
      entry.answer.length >= MIN_ANSWER_LENGTH &&
      entry.answer.length <= maxSize
    ) {
      commit(board, entry, 0, 0, Direction.ACROSS);
      continue;
    }
    if (entry.answer.length > maxSize) {
      unplaced.push(entry.answer);
      continue;
    }
    const spot = findSpot(board, entry.answer);
    if (spot === null) {
      unplaced.push(entry.answer);
      continue;
    }
    commit(board, entry, spot.x, spot.y, spot.direction);
  }
  return { board, unplaced, area: areaOf(board) };
}

/** Longest-first, ties shuffled; the first attempt uses it as-is. */
function baseOrder(entries, rng) {
  const tied = shuffle(entries, rng);
  return tied
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => b.entry.answer.length - a.entry.answer.length || a.index - b.index)
    .map((wrapped) => wrapped.entry);
}

function emptyPuzzle(unplaced) {
  return {
    width: 0,
    height: 0,
    grid: [],
    numbers: [],
    placements: [],
    unplaced: unplaced,
  };
}

/** Crop to the bounding box and number the cells in row-major order. */
function finish(attempt) {
  const { board, unplaced } = attempt;
  if (board.placements.length === 0) return emptyPuzzle(unplaced);

  const offsetX = -board.minX;
  const offsetY = -board.minY;
  const width = board.maxX - board.minX + 1;
  const height = board.maxY - board.minY + 1;

  const grid = [];
  for (let y = 0; y < height; y++) grid.push(new Array(width).fill(null));
  const numbers = [];
  for (let y = 0; y < height; y++) numbers.push(new Array(width).fill(0));

  const placed = board.placements.map((p) => ({
    number: 0,
    answer: p.answer,
    clue: p.clue,
    x: p.x + offsetX,
    y: p.y + offsetY,
    direction: p.direction,
  }));
  for (const p of placed) {
    const { dx, dy } = stepOf(p.direction);
    for (let i = 0; i < p.answer.length; i++) {
      grid[p.y + i * dy][p.x + i * dx] = p.answer[i];
    }
  }

  const startsAcross = new Map();
  const startsDown = new Map();
  for (const p of placed) {
    const cell = key(p.x, p.y);
    if (p.direction === Direction.ACROSS) startsAcross.set(cell, p);
    else startsDown.set(cell, p);
  }
  let next = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const across = startsAcross.get(key(x, y));
      const down = startsDown.get(key(x, y));
      if (across === undefined && down === undefined) continue;
      next += 1;
      numbers[y][x] = next;
      if (across !== undefined) across.number = next;
      if (down !== undefined) down.number = next;
    }
  }

  placed.sort((a, b) => a.direction - b.direction || a.number - b.number);
  return { width, height, grid, numbers, placements: placed, unplaced };
}

/**
 * Build a crossword out of `entries` (`{ answer, clue }`).
 *
 * options: { maxSize = 15, attempts = 30, rng = Math.random }
 *
 * Each attempt orders the words (longest-first with shuffled ties for the first
 * attempt, fully shuffled afterwards) and greedily places every word at the
 * valid spot with the most crossings, ties broken by the smallest resulting
 * bounding box. The best attempt — most placed words, then smallest area — is
 * cropped to its bounding box and numbered in row-major order.
 *
 * @param {Array<{ answer: string, clue?: string }>} entries
 * @param {{ maxSize?: number, attempts?: number, rng?: () => number }} [options]
 */
export function generateCrossword(entries, options) {
  const list = Array.isArray(entries) ? entries : [];
  const opts = options ?? {};
  const maxSize =
    Number.isFinite(opts.maxSize) && opts.maxSize > 0
      ? Math.floor(opts.maxSize)
      : DEFAULT_MAX_SIZE;
  const attempts =
    Number.isFinite(opts.attempts) && opts.attempts > 0
      ? Math.floor(opts.attempts)
      : DEFAULT_ATTEMPTS;
  const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;

  // Normalise defensively, keep the input order, drop repeated answers.
  const cleaned = [];
  const seen = new Set();
  for (const entry of list) {
    const answer = normalizeAnswer(entry && entry.answer);
    if (seen.has(answer)) continue;
    seen.add(answer);
    const clue = entry && typeof entry.clue === 'string' ? entry.clue.trim() : '';
    cleaned.push({ answer, clue });
  }

  if (cleaned.length === 0) return emptyPuzzle([]);

  const order = baseOrder(cleaned, rng);
  let best = buildAttempt(order, maxSize);
  for (let attempt = 1; attempt < attempts; attempt++) {
    const candidate = buildAttempt(shuffle(order, rng), maxSize);
    if (
      candidate.board.placements.length > best.board.placements.length ||
      (candidate.board.placements.length === best.board.placements.length &&
        candidate.area < best.area)
    ) {
      best = candidate;
    }
  }

  // Report unplaced answers in input order.
  const unplacedSet = new Set(best.unplaced);
  const unplaced = cleaned
    .map((entry) => entry.answer)
    .filter((answer) => unplacedSet.has(answer));

  const puzzle = finish(best);
  puzzle.unplaced = unplaced;
  return puzzle;
}

/**
 * Grade a player's letters against the puzzle.
 *
 * @param {object} puzzle puzzle from generateCrossword()
 * @param {string[][]} letters same shape as puzzle.grid, '' = empty cell
 * @returns {{ marks: number[][], correct: number, wrong: number, empty: number, solved: boolean }}
 */
export function checkLetters(puzzle, letters) {
  const grid = puzzle && Array.isArray(puzzle.grid) ? puzzle.grid : [];
  const rows = Array.isArray(letters) ? letters : [];
  const marks = [];
  let correct = 0;
  let wrong = 0;
  let empty = 0;
  let cells = 0;

  for (let y = 0; y < grid.length; y++) {
    const row = Array.isArray(grid[y]) ? grid[y] : [];
    const givenRow = Array.isArray(rows[y]) ? rows[y] : [];
    const markRow = [];
    for (let x = 0; x < row.length; x++) {
      const solution = row[x];
      if (solution === null || solution === undefined) {
        markRow.push(Mark.NONE);
        continue;
      }
      cells += 1;
      const given = String(givenRow[x] ?? '').trim().toUpperCase();
      if (given === '') {
        markRow.push(Mark.NONE);
        empty += 1;
      } else if (given === String(solution).toUpperCase()) {
        markRow.push(Mark.CORRECT);
        correct += 1;
      } else {
        markRow.push(Mark.WRONG);
        wrong += 1;
      }
    }
    marks.push(markRow);
  }

  return {
    marks,
    correct,
    wrong,
    empty,
    solved: cells > 0 && wrong === 0 && empty === 0,
  };
}
