/**
 * Tic-Tac-Toe — page controller.
 *
 * Wires the DOM to the pure game module. The human is X and always moves
 * first; the CPU is O. All rules live in game.js — nothing is decided here.
 */

import {
  Cell,
  Result,
  applyMove,
  createBoard,
  cpuMove,
  getResult,
  getWinningLine,
} from './game.js';

const HUMAN = Cell.X;
const CPU = Cell.O;

/** How long the CPU "thinks" before playing, in ms. */
const CPU_DELAY_MS = 400;

const STATUS = {
  yourTurn: 'Your turn',
  thinking: 'CPU is thinking\u2026',
  win: 'You win!',
  loss: 'CPU wins!',
  draw: 'Draw!',
};

const MARK = Object.freeze({
  [Cell.EMPTY]: '',
  [Cell.X]: 'X',
  [Cell.O]: 'O',
});

const SIDE = 3;

/* ------------------------------------------------------------------ *
 * DOM
 * ------------------------------------------------------------------ */

const boardElement = document.getElementById('board');
const cells = Array.from(boardElement.querySelectorAll('.cell'));
const statusElement = document.getElementById('status');
const difficultyElement = document.getElementById('difficulty');
const newGameElement = document.getElementById('new-game');
const scoreElements = {
  wins: document.getElementById('score-wins'),
  losses: document.getElementById('score-losses'),
  draws: document.getElementById('score-draws'),
};

/* ------------------------------------------------------------------ *
 * State
 * ------------------------------------------------------------------ */

/** @type {number[]} the 9-cell board, straight from game.js */
let board = createBoard();
let gameOver = false;
let cpuThinking = false;
let difficulty = Number(difficultyElement.value);

/** Session scores: the human's point of view. */
const scores = { wins: 0, losses: 0, draws: 0 };

/**
 * Incremented on every new game. A pending CPU timer compares the token it
 * captured with the current one, so a "New game" click (or a difficulty
 * change) silently cancels a move that was scheduled but not yet played.
 */
let epoch = 0;

/* ------------------------------------------------------------------ *
 * Rendering
 * ------------------------------------------------------------------ */

function labelFor(index, value) {
  const row = Math.floor(index / SIDE) + 1;
  const column = (index % SIDE) + 1;
  const state = value === Cell.EMPTY ? 'empty' : MARK[value];
  return `Row ${row}, column ${column}, ${state}`;
}

function renderBoard() {
  for (let index = 0; index < cells.length; index += 1) {
    const cell = cells[index];
    const value = board[index];
    const playable = !gameOver && !cpuThinking && value === Cell.EMPTY;

    cell.textContent = MARK[value];
    cell.classList.toggle('cell--x', value === Cell.X);
    cell.classList.toggle('cell--o', value === Cell.O);
    cell.setAttribute('aria-label', labelFor(index, value));
    cell.disabled = !playable;
  }
}

function highlightWinningLine() {
  const line = getWinningLine(board);
  if (line === null) return;
  for (const index of line) cells[index].classList.add('cell--winning');
}

function setStatus(text, kind) {
  statusElement.textContent = text;
  statusElement.classList.toggle('status--win', kind === 'win');
  statusElement.classList.toggle('status--loss', kind === 'loss');
  statusElement.classList.toggle('status--draw', kind === 'draw');
}

function renderScores() {
  scoreElements.wins.textContent = String(scores.wins);
  scoreElements.losses.textContent = String(scores.losses);
  scoreElements.draws.textContent = String(scores.draws);
}

/* ------------------------------------------------------------------ *
 * Game flow
 * ------------------------------------------------------------------ */

/**
 * End the game if the board says so.
 * @returns {boolean} true if the game is now over
 */
function finishIfNeeded() {
  const result = getResult(board);
  if (result === Result.NONE) return false;

  gameOver = true;
  if (result === Result.X_WINS) {
    scores.wins += 1;
    setStatus(STATUS.win, 'win');
  } else if (result === Result.O_WINS) {
    scores.losses += 1;
    setStatus(STATUS.loss, 'loss');
  } else {
    scores.draws += 1;
    setStatus(STATUS.draw, 'draw');
  }

  renderBoard();
  highlightWinningLine();
  renderScores();
  return true;
}

function scheduleCpuMove() {
  cpuThinking = true;
  setStatus(STATUS.thinking);
  renderBoard();

  const turn = epoch;
  window.setTimeout(() => {
    if (turn !== epoch) return; // a new game started while we were waiting

    const move = cpuMove(board, CPU, difficulty);
    board = applyMove(board, move, CPU);
    cpuThinking = false;

    if (!finishIfNeeded()) {
      setStatus(STATUS.yourTurn);
      renderBoard();
    }
  }, CPU_DELAY_MS);
}

function onCellClick(event) {
  const cell = event.target.closest('.cell');
  if (cell === null) return;

  const index = Number(cell.dataset.index);
  if (gameOver || cpuThinking) return;
  if (board[index] !== Cell.EMPTY) return;

  board = applyMove(board, index, HUMAN);

  if (!finishIfNeeded()) scheduleCpuMove();
}

function newGame() {
  epoch += 1; // cancels any pending CPU move
  board = createBoard();
  gameOver = false;
  cpuThinking = false;

  for (const cell of cells) cell.classList.remove('cell--winning');

  setStatus(STATUS.yourTurn);
  renderBoard();
}

function onDifficultyChange() {
  difficulty = Number(difficultyElement.value);
  newGame();
}

/* ------------------------------------------------------------------ *
 * Wiring
 * ------------------------------------------------------------------ */

boardElement.addEventListener('click', onCellClick);
newGameElement.addEventListener('click', newGame);
difficultyElement.addEventListener('change', onDifficultyChange);

renderScores();
newGame();

/* Exposed for manual play from the browser console; the page uses none of it. */
export { newGame, scores };
