/**
 * Tic-Tac-Toe web UI.
 *
 * Owns all DOM access and the game loop; all rules live in ./game.js.
 * State machine: the human clicks a cell -> move applied -> if the game is
 * still running, the CPU answers after a short "thinking" pause.
 */

import {
  EMPTY,
  HUMAN,
  CPU,
  STATUS,
  MODES,
  createBoard,
  applyMove,
  getWinner,
  getStatus,
  getCpuMove,
} from './game.js';

/** ms the CPU "thinks" before answering. */
const CPU_DELAY = 300;

const MARK = { [HUMAN]: 'X', [CPU]: 'O' };

/* ------------------------------ elements ---------------------------- */

const els = {
  board: document.getElementById('board'),
  status: document.getElementById('status'),
  rule: document.getElementById('rule'),
  newGame: document.getElementById('new-game'),
  modeButtons: {
    3: document.getElementById('mode-3'),
    5: document.getElementById('mode-5'),
  },
  startButtons: {
    human: document.getElementById('start-human'),
    cpu: document.getElementById('start-cpu'),
  },
  score: {
    wins: document.getElementById('score-wins'),
    losses: document.getElementById('score-losses'),
    draws: document.getElementById('score-draws'),
  },
};

/* ------------------------------- state ------------------------------ */

const state = {
  modeKey: 3,
  starter: 'human', // 'human' | 'cpu'
  board: [],
  status: STATUS.PLAYING,
  cpuThinking: false,
  cpuTimer: null,
  scored: false, // guard so a finished game is counted once
  /** scores per mode, in memory only */
  scores: {
    3: { wins: 0, losses: 0, draws: 0 },
    5: { wins: 0, losses: 0, draws: 0 },
  },
};

/** @returns {{size: number, winLength: number}} */
function mode() {
  return MODES[state.modeKey];
}

/* ------------------------------ rendering --------------------------- */

function cellLabel(index, value) {
  const { size } = mode();
  const row = Math.floor(index / size) + 1;
  const col = (index % size) + 1;
  const what = value === EMPTY ? 'empty' : MARK[value];
  return 'Row ' + row + ', column ' + col + ', ' + what;
}

/** (Re)build the grid of cell buttons whenever the board size changes. */
function buildGrid() {
  const { size } = mode();
  els.board.style.setProperty('--size', String(size));
  els.board.replaceChildren();

  const cells = [];
  for (let i = 0; i < size * size; i++) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'cell';
    cell.dataset.index = String(i);
    cell.textContent = '';
    cell.addEventListener('click', () => onCellClick(i));
    cell.addEventListener('keydown', onCellKeydown);
    els.board.appendChild(cell);
    cells.push(cell);
  }
  els.boardCells = cells;
}

/** Paint board, status and score from the current state. */
function render() {
  const cells = els.boardCells;
  const winner =
    state.status === STATUS.HUMAN_WON || state.status === STATUS.CPU_WON
      ? getWinner(state.board, mode().size, mode().winLength)
      : null;
  const winLine = winner ? winner.line : null;

  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    const value = state.board[i];
    cell.textContent = value === EMPTY ? '' : MARK[value];
    cell.classList.toggle('x', value === HUMAN);
    cell.classList.toggle('o', value === CPU);
    cell.classList.toggle('win', winLine !== null && winLine.includes(i));
    cell.setAttribute('aria-label', cellLabel(i, value));
    cell.disabled =
      state.status !== STATUS.PLAYING ||
      state.cpuThinking ||
      value !== EMPTY;
  }

  els.status.textContent = statusText();
  els.status.classList.toggle('win', state.status === STATUS.HUMAN_WON);
  els.status.classList.toggle('lose', state.status === STATUS.CPU_WON);

  els.rule.textContent = mode().winLength + ' in a row wins';
  renderScore();
}

function renderScore() {
  const s = state.scores[state.modeKey];
  els.score.wins.textContent = String(s.wins);
  els.score.losses.textContent = String(s.losses);
  els.score.draws.textContent = String(s.draws);
}

function statusText() {
  switch (state.status) {
    case STATUS.HUMAN_WON:
      return 'You win!';
    case STATUS.CPU_WON:
      return 'CPU wins!';
    case STATUS.DRAW:
      return 'Draw!';
    default:
      return state.cpuThinking ? 'CPU is thinking…' : 'Your turn (X)';
  }
}

/* -------------------------------- flow ------------------------------ */

function clearCpuTimer() {
  if (state.cpuTimer !== null) {
    clearTimeout(state.cpuTimer);
    state.cpuTimer = null;
  }
}

function newGame() {
  clearCpuTimer();
  const { size } = mode();
  state.board = createBoard(size);
  state.status = STATUS.PLAYING;
  state.cpuThinking = false;
  state.scored = false;
  render();

  if (state.starter === 'cpu') {
    scheduleCpuMove();
  }
}

function scheduleCpuMove() {
  state.cpuThinking = true;
  render();
  state.cpuTimer = setTimeout(() => {
    state.cpuTimer = null;
    playCpuMove();
  }, CPU_DELAY);
}

function playCpuMove() {
  if (state.status !== STATUS.PLAYING) {
    state.cpuThinking = false;
    render();
    return;
  }
  const { size, winLength } = mode();
  let index;
  try {
    index = getCpuMove(state.board, size, winLength);
  } catch (err) {
    // no empty cell left: nothing to answer with, treat as finished
    state.cpuThinking = false;
    state.status = STATUS.DRAW;
    console.error('CPU could not move:', err);
    finishGame();
    return;
  }
  state.board = applyMove(state.board, index, CPU);
  state.cpuThinking = false;
  state.status = getStatus(state.board, size, winLength);
  if (state.status !== STATUS.PLAYING) {
    finishGame();
  }
  render();
}

function finishGame() {
  const s = state.scores[state.modeKey];
  if (!state.scored) {
    state.scored = true;
    if (state.status === STATUS.HUMAN_WON) s.wins += 1;
    else if (state.status === STATUS.CPU_WON) s.losses += 1;
    else if (state.status === STATUS.DRAW) s.draws += 1;
  }
}

function onCellClick(index) {
  // ignored while the CPU thinks, after the game ended, on filled cells
  if (state.status !== STATUS.PLAYING || state.cpuThinking) return;
  if (state.board[index] !== EMPTY) return;

  const { size, winLength } = mode();
  state.board = applyMove(state.board, index, HUMAN);
  state.status = getStatus(state.board, size, winLength);
  if (state.status !== STATUS.PLAYING) {
    finishGame();
    render();
    return;
  }
  scheduleCpuMove();
}

/** Arrow keys move focus between cells; Tab keeps working natively. */
function onCellKeydown(event) {
  const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 };
  const name = event.key;
  if (!(name in delta)) return;

  const { size } = mode();
  const from = Number(event.currentTarget.dataset.index);
  const step = name === 'ArrowLeft' || name === 'ArrowRight' ? 1 : size;
  const signed = name === 'ArrowLeft' || name === 'ArrowUp' ? -step : step;
  const to = from + signed;

  // keep horizontal moves on the same row
  if (step === 1) {
    const fromCol = from % size;
    const toCol = ((to % size) + size) % size;
    if (Math.abs(toCol - fromCol) !== 1) return;
  }
  if (to < 0 || to >= size * size) return;

  event.preventDefault();
  els.boardCells[to].focus();
}

/* ------------------------------ controls ---------------------------- */

function setMode(key) {
  if (state.modeKey === key) return;
  state.modeKey = key;
  for (const [k, button] of Object.entries(els.modeButtons)) {
    button.setAttribute('aria-pressed', String(Number(k) === key));
  }
  buildGrid();
  newGame();
}

function setStarter(which) {
  if (state.starter === which) return;
  state.starter = which;
  for (const [k, button] of Object.entries(els.startButtons)) {
    button.setAttribute('aria-pressed', String(k === which));
  }
  newGame();
}

els.modeButtons[3].addEventListener('click', () => setMode(3));
els.modeButtons[5].addEventListener('click', () => setMode(5));
els.startButtons.human.addEventListener('click', () => setStarter('human'));
els.startButtons.cpu.addEventListener('click', () => setStarter('cpu'));
els.newGame.addEventListener('click', () => newGame());

/* -------------------------------- boot ------------------------------ */

buildGrid();
newGame();
