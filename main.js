/**
 * Snake — browser front-end.
 *
 * All game rules live in snake.js (pure, DOM-free) and all skin rules in skin.js
 * (also pure); this module only wires the page up: it keeps the current state,
 * drives the tick loop, renders the board on a canvas and mirrors score, board
 * fill, best, status and the player's snake name into the DOM.
 */

import {
  Direction,
  Status,
  createGame,
  changeDirection,
  step,
  fillPercent,
} from './snake.js';

import { SKIN_KEY, makeSkin, parseSkin, serializeSkin, headColor } from './skin.js';

/** Board size in cells. */
const WIDTH = 20;
const HEIGHT = 20;

/** Milliseconds per tick, indexed by the value of the speed selector. */
const SPEEDS = Object.freeze([180, 120, 80]);
const DEFAULT_SPEED = 1;

/** localStorage key holding the best score. */
const BEST_KEY = 'snake.best';

/** Every accepted Direction value, used to validate input from the DOM. */
const VALID_DIRECTIONS = new Set(Object.values(Direction));

/** Keyboard keys mapped to a Direction. */
const KEY_TO_DIRECTION = new Map([
  ['arrowup', Direction.UP],
  ['arrowright', Direction.RIGHT],
  ['arrowdown', Direction.DOWN],
  ['arrowleft', Direction.LEFT],
  ['w', Direction.UP],
  ['d', Direction.RIGHT],
  ['s', Direction.DOWN],
  ['a', Direction.LEFT],
]);

/**
 * `<input>` types that are not text fields. In every other input — as in a
 * textarea or a contentEditable element — the keys belong to the player, never
 * to the game.
 */
const NON_TEXT_INPUT_TYPES = new Set(['button', 'color', 'checkbox', 'radio']);

const PALETTE = {
  board: '#101820',
  checker: 'rgba(255, 255, 255, 0.03)',
  grid: 'rgba(255, 255, 255, 0.05)',
  food: '#ef4444',
  foodShine: 'rgba(255, 255, 255, 0.35)',
  nameFill: '#ffffff',
  nameStroke: 'rgba(5, 9, 13, 0.9)',
};

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const fillEl = document.getElementById('fill');
const bestEl = document.getElementById('best');
const nameStatEl = document.getElementById('name');
const statusEl = document.getElementById('status');
const startEl = document.getElementById('start');
const speedEl = document.getElementById('speed');
const colorEl = document.getElementById('snake-color');
const nameEl = document.getElementById('snake-name');
const padEls = Array.from(document.querySelectorAll('[data-dir]'));

/** @type {object} current game state, as returned by snake.js */
let state = createGame(WIDTH, HEIGHT);

/** True while a game is running (started, not finished). */
let running = false;
/** True while a running game is frozen by the player. */
let paused = false;
/** Best score, loaded from localStorage. */
let best = loadBest();
/** { name, color } of the player's snake, loaded from localStorage. */
let skin = loadSkin();

/** Side of one cell in canvas pixels (recomputed on resize). */
let cell = 24;
/** Size of the canvas backing store in pixels (square). */
let canvasPx = 480;

/** Loop bookkeeping for the requestAnimationFrame accumulator. */
let accumulator = 0;
let lastFrameMs = 0;

/* ------------------------------------------------------------------ *
 * Best score
 * ------------------------------------------------------------------ */

/** Read the stored best score, tolerating a missing or blocked storage. */
function loadBest() {
  try {
    const raw = window.localStorage.getItem(BEST_KEY);
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch {
    return 0;
  }
}

/** Persist the best score, ignoring storage failures (private mode, etc.). */
function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    /* storage unavailable — the score simply is not remembered */
  }
}

/* ------------------------------------------------------------------ *
 * Snake skin (colour + name)
 * ------------------------------------------------------------------ */

/**
 * Read the stored skin, tolerating a missing, corrupt or blocked storage.
 * parseSkin never throws, and neither does this.
 *
 * @returns {Readonly<{name: string, color: string}>} the player's skin
 */
function loadSkin() {
  try {
    return parseSkin(window.localStorage.getItem(SKIN_KEY));
  } catch {
    return makeSkin();
  }
}

/** Persist the skin, ignoring storage failures (private mode, etc.). */
function saveSkin() {
  try {
    window.localStorage.setItem(SKIN_KEY, serializeSkin(skin));
  } catch {
    /* storage unavailable — the skin simply is not remembered */
  }
}

/**
 * Rebuild the skin from the two form fields, store it and show it.
 *
 * Only the skin changes: the game keeps running (or stays paused) untouched.
 */
function applySkinFromForm() {
  skin = makeSkin({ name: nameEl.value, color: colorEl.value });
  saveSkin();
  refreshHud();
  draw();
}

/* ------------------------------------------------------------------ *
 * Status messages
 * ------------------------------------------------------------------ */

/**
 * Show a status message over the board.
 *
 * @param {string} message text to show (empty string hides the overlay)
 * @param {string} kind one of "idle" | "playing" | "paused" | "over" | "won"
 */
function setStatus(message, kind) {
  statusEl.textContent = message;
  statusEl.dataset.status = kind;
  statusEl.classList.toggle('is-hidden', message === '');
}

/** Pick the message that matches the current game state. */
function refreshStatus() {
  if (state.status === Status.GAME_OVER) {
    setStatus(`Game over — score ${state.score}. Press Space to restart`, 'over');
  } else if (state.status === Status.WON) {
    setStatus('You win!', 'won');
  } else if (paused) {
    setStatus('Paused', 'paused');
  } else if (!running) {
    setStatus('Press Space or Start to play', 'idle');
  } else {
    setStatus('', 'playing');
  }
}

/** Push score, board fill, best, snake name and status into the DOM. */
function refreshHud() {
  scoreEl.textContent = String(state.score);
  fillEl.textContent = `${fillPercent(state)}%`;
  bestEl.textContent = String(best);
  nameStatEl.textContent = skin.name;
  startEl.textContent = running ? 'Restart' : 'Start';
  refreshStatus();
}

/* ------------------------------------------------------------------ *
 * Game flow
 * ------------------------------------------------------------------ */

/** Start a fresh game with the currently selected speed. */
function startGame() {
  state = createGame(WIDTH, HEIGHT);
  running = true;
  paused = false;
  accumulator = 0;
  lastFrameMs = 0;
  refreshHud();
  draw();
}

/** Toggle the pause of a running game. */
function togglePause() {
  if (!running || state.status !== Status.PLAYING) return;
  paused = !paused;
  accumulator = 0;
  refreshStatus();
}

/**
 * Queue a turn, starting nothing and never throwing.
 *
 * @param {number} dir a Direction value
 */
function turn(dir) {
  if (!VALID_DIRECTIONS.has(dir)) return;
  if (!running || paused || state.status !== Status.PLAYING) return;
  state = changeDirection(state, dir);
}

/** Advance the game by exactly one tick and paint the result. */
function tick() {
  state = step(state);

  if (state.score > best) {
    best = state.score;
    saveBest(best);
  }
  if (state.status !== Status.PLAYING) {
    running = false;
    paused = false;
  }

  refreshHud();
  draw();
}

/* ------------------------------------------------------------------ *
 * Rendering
 * ------------------------------------------------------------------ */

/**
 * Match the canvas backing store to its CSS size and the device pixel ratio so
 * cells stay square and crisp.
 */
function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const cssSize = canvas.clientWidth || canvas.clientHeight || 320;
  const px = Math.max(1, Math.round(cssSize * dpr));

  if (canvas.width !== px || canvas.height !== px) {
    canvas.width = px;
    canvas.height = px;
  }
  canvasPx = px;
  cell = px / Math.max(state.width, 1);
  draw();
}

/**
 * Fill one board cell, inset a little so cells read as separate tiles.
 *
 * @param {{x:number,y:number}} point cell coordinates
 * @param {string} color fill colour
 */
function fillCell(point, color) {
  const inset = Math.max(0.5, cell * 0.06);
  const size = Math.max(1, cell - inset * 2);
  const x = point.x * cell + inset;
  const y = point.y * cell + inset;

  ctx.fillStyle = color;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, size, size, Math.min(size * 0.3, cell * 0.3));
  } else {
    ctx.rect(x, y, size, size);
  }
  ctx.fill();
}

/** Checkerboard tiles plus thin grid lines. */
function drawGrid() {
  ctx.fillStyle = PALETTE.board;
  ctx.fillRect(0, 0, canvasPx, canvasPx);

  ctx.fillStyle = PALETTE.checker;
  for (let y = 0; y < state.height; y += 1) {
    for (let x = 0; x < state.width; x += 1) {
      if ((x + y) % 2 !== 0) continue;
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }

  ctx.strokeStyle = PALETTE.grid;
  ctx.lineWidth = Math.max(1, cell * 0.03);
  ctx.beginPath();
  for (let i = 1; i < state.width; i += 1) {
    ctx.moveTo(i * cell, 0);
    ctx.lineTo(i * cell, canvasPx);
  }
  for (let i = 1; i < state.height; i += 1) {
    ctx.moveTo(0, i * cell);
    ctx.lineTo(canvasPx, i * cell);
  }
  ctx.stroke();
}

/** The food as a filled circle with a small highlight. */
function drawFood() {
  if (state.food === null) return;
  const cx = (state.food.x + 0.5) * cell;
  const cy = (state.food.y + 0.5) * cell;

  ctx.fillStyle = PALETTE.food;
  ctx.beginPath();
  ctx.arc(cx, cy, cell * 0.36, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = PALETTE.foodShine;
  ctx.beginPath();
  ctx.arc(cx - cell * 0.12, cy - cell * 0.12, cell * 0.09, 0, Math.PI * 2);
  ctx.fill();
}

/** Snake body in the player's colour, then the head in a darker shade. */
function drawSnake() {
  for (let i = state.snake.length - 1; i >= 1; i -= 1) {
    fillCell(state.snake[i], skin.color);
  }
  if (state.snake.length > 0) {
    fillCell(state.snake[0], headColor(skin.color));
  }
}

/**
 * Half the on-canvas width of `text` at `size` px, padding included.
 *
 * Prefers the real metrics; falls back to a per-character estimate when the
 * context cannot measure (and never lets a name be wider than the board).
 *
 * @param {string} text the snake name
 * @param {number} size font size in canvas pixels
 * @returns {number} half the text width, clamped to half the board
 */
function textHalfWidth(text, size) {
  const metrics = typeof ctx.measureText === 'function' ? ctx.measureText(text) : null;
  const width =
    metrics && typeof metrics.width === 'number' ? metrics.width : text.length * size * 0.6;
  return Math.min(width / 2 + size * 0.15, canvasPx / 2);
}

/**
 * The snake's name, centred on the head and one cell above it (below when the
 * head sits on the top row). White on a dark stroke, so it reads on any colour.
 */
function drawSnakeName() {
  if (state.snake.length === 0) return;
  const head = state.snake[0];
  const size = Math.max(10, cell * 0.55);
  const half = textHalfWidth(skin.name, size);

  ctx.font = `700 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  const centerY = (head.y === 0 ? head.y + 1.5 : head.y - 0.5) * cell;
  const centerX = (head.x + 0.5) * cell;
  // Keep the whole name on the board, even near a wall.
  const x = Math.min(Math.max(centerX, half), Math.max(half, canvasPx - half));

  ctx.lineWidth = Math.max(2, size * 0.22);
  ctx.strokeStyle = PALETTE.nameStroke;
  ctx.strokeText(skin.name, x, centerY);
  ctx.fillStyle = PALETTE.nameFill;
  ctx.fillText(skin.name, x, centerY);
}

/** Repaint the whole board. */
function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawGrid();
  drawFood();
  drawSnake();
  drawSnakeName();
}

/* ------------------------------------------------------------------ *
 * Tick loop
 * ------------------------------------------------------------------ */

/** Milliseconds per tick for the selected speed. */
function tickInterval() {
  const index = Number(speedEl.value);
  return SPEEDS[index] ?? SPEEDS[DEFAULT_SPEED];
}

/**
 * Drive the ticks with a time accumulator, so changing the speed selector takes
 * effect on the next tick without restarting the loop.
 *
 * @param {number} timestamp high-resolution time from requestAnimationFrame
 */
function frame(timestamp) {
  window.requestAnimationFrame(frame);

  if (lastFrameMs === 0) lastFrameMs = timestamp;
  // Clamp the delta so a backgrounded tab does not fast-forward the snake.
  const delta = Math.min(timestamp - lastFrameMs, 1000);
  lastFrameMs = timestamp;

  if (!running || paused || state.status !== Status.PLAYING) {
    accumulator = 0;
    return;
  }

  accumulator += delta;
  const interval = tickInterval();
  let guard = 0;
  while (accumulator >= interval && running && state.status === Status.PLAYING) {
    accumulator -= interval;
    guard += 1;
    tick();
    if (guard > 200) accumulator = 0; // never spiral after a long stall
  }
}

/* ------------------------------------------------------------------ *
 * Event wiring
 * ------------------------------------------------------------------ */

/** True when the key press belongs to a form control, not to the game. */
function isFormControl(target) {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'BUTTON' || tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA'
    || target.isContentEditable;
}

/**
 * True when the player is typing text, not playing: keys must reach the field
 * untouched, so spaces, arrows and letters do not steer, start or pause.
 *
 * @param {unknown} target the keydown target
 * @returns {boolean} true for text fields, textareas and editable elements
 */
function isTextEntry(target) {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const type = String(target.type ?? 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return target.isContentEditable === true;
}

window.addEventListener('keydown', (event) => {
  // Typing in the name field is never a game key: no preventDefault, no steering.
  if (isTextEntry(event.target)) return;
  if (event.metaKey || event.ctrlKey || event.altKey) return;

  const key = event.key.toLowerCase();
  const onControl = isFormControl(event.target);

  if (key === ' ' || key === 'spacebar') {
    event.preventDefault(); // never scroll the page with the game key
    if (onControl) return; // let the focused button/select handle it
    if (state.status === Status.PLAYING && running) togglePause();
    else startGame();
    return;
  }

  if (key === 'enter') {
    if (onControl) return;
    event.preventDefault();
    if (state.status !== Status.PLAYING || !running) startGame();
    return;
  }

  const dir = KEY_TO_DIRECTION.get(key);
  if (dir === undefined) return;

  event.preventDefault(); // arrow keys must not scroll the page
  if (onControl) return;
  turn(dir);
});

startEl.addEventListener('click', () => {
  startGame();
  startEl.blur(); // so Space afterwards pauses, not re-clicks
});

speedEl.addEventListener('change', () => {
  // The loop reads the selector on every tick, so nothing else is needed.
  accumulator = 0;
});

// The skin is live: every keystroke recolours the snake and renames it, without
// touching the running, paused or idle game.
colorEl.addEventListener('input', applySkinFromForm);
nameEl.addEventListener('input', applySkinFromForm);
nameEl.addEventListener('change', () => {
  nameEl.value = skin.name; // leave the field showing the cleaned-up name
});

for (const padEl of padEls) {
  padEl.addEventListener('click', () => {
    turn(Number(padEl.dataset.dir));
    padEl.blur(); // keep the keyboard free for the game
  });
}

// Freeze the snake when the tab is hidden so nobody dies off-screen.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && running && state.status === Status.PLAYING) {
    paused = true;
    accumulator = 0;
    refreshStatus();
  }
});

if (typeof ResizeObserver === 'function') {
  new ResizeObserver(resizeCanvas).observe(canvas);
} else {
  window.addEventListener('resize', resizeCanvas);
}
window.addEventListener('resize', resizeCanvas);

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */

/**
 * Debug and test hook. `window.snake` lets the devtools console (and
 * tests/page.test.js) read the live state and drive the game without clicking
 * through the DOM. `state` is the current state object; snake.js never mutates
 * a state in place, so reading it is safe.
 */
window.snake = Object.freeze({
  get state() {
    return state;
  },
  get running() {
    return running;
  },
  get paused() {
    return paused;
  },
  get best() {
    return best;
  },
  get skin() {
    return skin;
  },
  speeds: SPEEDS,
  bestKey: BEST_KEY,
  skinKey: SKIN_KEY,
  Direction,
  Status,
  start: startGame,
  turn,
  togglePause,
});

speedEl.value = String(DEFAULT_SPEED);
bestEl.textContent = String(best);
colorEl.value = skin.color;
nameEl.value = skin.name;
resizeCanvas();
refreshHud();
window.requestAnimationFrame(frame);
