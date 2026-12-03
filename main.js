/**
 * Crossword Generator — browser front-end.
 *
 * All the rules live in crossword.js (pure, DOM-free) and all the markup in
 * view.js (pure, DOM-free); this module only wires the page up. It keeps the
 * current puzzle, the player's letters, the marks from the last check and the
 * current direction, renders them through view.js and handles typing, cell
 * navigation and the four action buttons.
 */

import {
  Direction,
  Mark,
  parseWordList,
  generateCrossword,
  checkLetters,
} from './crossword.js';
import { renderGrid, renderClues } from './view.js';

const wordsEl = document.getElementById('words');
const sizeEl = document.getElementById('size');
const generateEl = document.getElementById('generate');
const checkEl = document.getElementById('check');
const revealEl = document.getElementById('reveal');
const clearEl = document.getElementById('clear');
const gridEl = document.getElementById('grid');
const acrossEl = document.getElementById('clues-across');
const downEl = document.getElementById('clues-down');
const statusEl = document.getElementById('status');

/** Fixed status messages, so the tests and the page agree on the wording. */
const MSG = Object.freeze({
  tooShort: 'Add at least two words (one per line, answer: clue)',
  solved: 'Solved!',
  revealed: 'Revealed',
  cleared: 'Cleared',
});

/** A puzzle with nothing in it, so the handlers are safe before the first Generate. */
const EMPTY_PUZZLE = Object.freeze({
  width: 0,
  height: 0,
  grid: [],
  numbers: [],
  placements: [],
  unplaced: [],
});

/** @type {object} the current puzzle, as returned by generateCrossword() */
let puzzle = EMPTY_PUZZLE;
/** @type {string[][]} the player's letters, same shape as puzzle.grid, '' = empty */
let letters = [];
/** @type {number[][]} Mark values from the last check, same shape as the grid */
let marks = [];
/** @type {number} Direction the next typed letter advances along */
let direction = Direction.ACROSS;
/** The cell that holds (or had) the focus. */
let current = { x: -1, y: -1 };

/** Arrow keys mapped to the grid step each one takes. */
const ARROW_STEPS = new Map([
  ['ArrowLeft', { dx: -1, dy: 0 }],
  ['ArrowRight', { dx: 1, dy: 0 }],
  ['ArrowUp', { dx: 0, dy: -1 }],
  ['ArrowDown', { dx: 0, dy: 1 }],
]);

/* ------------------------------------------------------------------ *
 * Grid helpers
 * ------------------------------------------------------------------ */

/** @returns {boolean} true when (x, y) is a playable, letter-bearing cell */
function isLetterCell(x, y) {
  const row = Array.isArray(puzzle.grid) ? puzzle.grid[y] : null;
  return Array.isArray(row) && typeof row[x] === 'string';
}

/** @returns {boolean} true when (x, y) is inside the puzzle's bounding box */
function inBounds(x, y) {
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= 0 &&
    y >= 0 &&
    y < puzzle.height &&
    x < puzzle.width
  );
}

/** Build a grid-shaped array from a factory, e.g. () => '' for blank letters. */
function mapCells(makeCell) {
  const grid = Array.isArray(puzzle.grid) ? puzzle.grid : [];
  return grid.map((row) => row.map((cell) => makeCell(cell)));
}

/**
 * The cell a grid event came from, as { x, y }, or null when the event did
 * not come from a playable cell.
 *
 * @param {object} node event target
 */
function coordsOf(node) {
  const data = node && node.dataset;
  if (!data || data.x === undefined || data.y === undefined) return null;
  const x = Number(data.x);
  const y = Number(data.y);
  if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
  return isLetterCell(x, y) ? { x, y } : null;
}

/** The <input> of one cell, looked up inside the rendered grid. */
function inputAt(x, y) {
  return gridEl.querySelector(`.cw-input[data-x="${x}"][data-y="${y}"]`);
}

/** Focus the cell at (x, y) and remember it as the current one. */
function focusCell(x, y) {
  current = { x, y };
  const input = inputAt(x, y);
  if (input) input.focus();
}

/** First letter cell reached from (fromX, fromY) by stepping (dx, dy). */
function cellOffset(dx, dy, fromX, fromY) {
  let x = fromX;
  let y = fromY;
  for (;;) {
    x += dx;
    y += dy;
    if (!inBounds(x, y)) return null;
    if (isLetterCell(x, y)) return { x, y };
  }
}

/** Move the focus `step` cells (+1 forward, -1 back) along `direction`. */
function moveFocus(step) {
  const across = direction === Direction.ACROSS;
  const next = cellOffset(across ? step : 0, across ? 0 : step, current.x, current.y);
  if (next) focusCell(next.x, next.y);
}

/** Uppercase last A-Z character of some typed text; '' when there is none. */
function toCellLetter(text) {
  const last = String(text ?? '').toUpperCase().slice(-1);
  return last >= 'A' && last <= 'Z' ? last : '';
}

/** Drop the correct/wrong colouring from the cell an event came from. */
function clearCellMark(node) {
  const cell = typeof node.closest === 'function' ? node.closest('.cw-cell') : null;
  if (!cell || !cell.classList) return;
  cell.classList.remove('is-correct');
  cell.classList.remove('is-wrong');
}

/* ------------------------------------------------------------------ *
 * Rendering
 * ------------------------------------------------------------------ */

/** Paint the grid and both clue lists from the current state. */
function render() {
  gridEl.innerHTML = renderGrid(puzzle, letters, marks);
  acrossEl.innerHTML = renderClues(puzzle, Direction.ACROSS);
  downEl.innerHTML = renderClues(puzzle, Direction.DOWN);
  // innerHTML replaces every cell, so the caret goes back where it was.
  if (isLetterCell(current.x, current.y)) focusCell(current.x, current.y);
}

/** Show a message in the status line. */
function setStatus(message) {
  statusEl.textContent = message;
}

/* ------------------------------------------------------------------ *
 * Actions
 * ------------------------------------------------------------------ */

/**
 * Rebuild the puzzle from the word list. With a string argument, that text
 * becomes the word list first (the debug hook uses this).
 *
 * @param {string} [text] optional replacement for the words textarea
 * @returns {object} the new puzzle
 */
function generate(text) {
  if (typeof text === 'string') wordsEl.value = text;

  const entries = parseWordList(wordsEl.value);
  puzzle = generateCrossword(entries, { maxSize: Number(sizeEl.value) });
  letters = mapCells(() => '');
  marks = mapCells(() => Mark.NONE);
  current = { x: -1, y: -1 };
  render();

  if (entries.length < 2) {
    setStatus(MSG.tooShort);
    return puzzle;
  }
  let message = `Placed ${puzzle.placements.length} of ${entries.length} words`;
  if (puzzle.unplaced.length > 0) {
    message += ` — could not fit: ${puzzle.unplaced.join(', ')}`;
  }
  setStatus(message);
  return puzzle;
}

/**
 * Grade the letters and colour every cell.
 *
 * @returns {{ marks: number[][], correct: number, wrong: number, empty: number, solved: boolean }}
 */
function check() {
  const result = checkLetters(puzzle, letters);
  marks = result.marks;
  render();
  setStatus(
    result.solved
      ? MSG.solved
      : `${result.correct} correct, ${result.wrong} wrong, ${result.empty} empty`,
  );
  return result;
}

/** Fill in the whole solution. */
function reveal() {
  letters = mapCells((cell) => (typeof cell === 'string' ? cell : ''));
  marks = mapCells(() => Mark.NONE);
  render();
  setStatus(MSG.revealed);
}

/** Empty every cell and drop the marks. */
function clearAnswers() {
  letters = mapCells(() => '');
  marks = mapCells(() => Mark.NONE);
  render();
  setStatus(MSG.cleared);
}

/**
 * Put one letter into a cell without touching the focus — the path tests and
 * the console use to fill the grid programmatically.
 */
function setLetter(x, y, letter) {
  if (!isLetterCell(x, y)) return;
  letters[y][x] = toCellLetter(letter);
  marks[y][x] = Mark.NONE;
  const input = inputAt(x, y);
  if (input) {
    input.value = letters[y][x];
    clearCellMark(input);
  }
}

/* ------------------------------------------------------------------ *
 * Grid events (delegated: the cells are re-rendered by view.js)
 * ------------------------------------------------------------------ */

gridEl.addEventListener('input', (event) => {
  const coords = coordsOf(event.target);
  if (coords === null) return;
  const letter = toCellLetter(event.target.value);
  if (event.target.value !== letter) event.target.value = letter;
  letters[coords.y][coords.x] = letter;
  marks[coords.y][coords.x] = Mark.NONE;
  clearCellMark(event.target);
  focusCell(coords.x, coords.y);
  moveFocus(1);
});

gridEl.addEventListener('keydown', (event) => {
  const coords = coordsOf(event.target);
  if (coords === null) return;
  current = { x: coords.x, y: coords.y };

  if (event.key === 'Backspace') {
    // A filled cell keeps its own delete; an empty one steps back instead.
    if (letters[coords.y][coords.x] === '') moveFocus(-1);
    return;
  }

  const step = ARROW_STEPS.get(event.key);
  if (step === undefined) return;
  event.preventDefault(); // arrow keys must not scroll the page
  const next = cellOffset(step.dx, step.dy, coords.x, coords.y);
  if (next) focusCell(next.x, next.y);
});

gridEl.addEventListener('click', (event) => {
  const coords = coordsOf(event.target);
  if (coords === null) return;
  if (current.x === coords.x && current.y === coords.y) {
    // Clicking the already-selected cell again flips Across / Down.
    direction = direction === Direction.ACROSS ? Direction.DOWN : Direction.ACROSS;
  } else {
    focusCell(coords.x, coords.y);
  }
});

/* ------------------------------------------------------------------ *
 * Buttons
 * ------------------------------------------------------------------ */

generateEl.addEventListener('click', () => generate());
checkEl.addEventListener('click', () => check());
revealEl.addEventListener('click', () => reveal());
clearEl.addEventListener('click', () => clearAnswers());

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */

/**
 * Debug and test hook. `window.crossword` lets the devtools console (and
 * tests/page.test.js) read the live puzzle, letters, marks and direction, and
 * drive the page without clicking through the DOM. `generate(text)` replaces
 * the word list first; `check()` returns the checkLetters result.
 */
window.crossword = Object.freeze({
  get puzzle() {
    return puzzle;
  },
  get letters() {
    return letters;
  },
  get marks() {
    return marks;
  },
  get direction() {
    return direction;
  },
  generate,
  check,
  reveal,
  clear: clearAnswers,
  setLetter,
  Direction,
  Mark,
});

generate();
