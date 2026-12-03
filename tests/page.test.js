/**
 * Page tests for the Snake web page.
 *
 * Two layers:
 *  1. the markup/stylesheet contract — every element, message and style the
 *     brief asks for, checked against the source files;
 *  2. the behaviour of main.js, driven through the DOM stub in dom-stub.js
 *     (importing main.js is what a browser does with <script type="module">).
 *
 * The game rules themselves are covered by tests/snake.test.js; these tests
 * only check that the page uses them correctly.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { installDom, rngFor } from './dom-stub.js';

const read = (name) => readFile(new URL(`../${name}`, import.meta.url), 'utf8');

const html = await read('index.html');
const css = await read('style.css');
const pageSource = await read('main.js');
const readme = await read('readme.md');

/* ------------------------------------------------------------------ *
 * 1. markup, stylesheet and readme contract
 * ------------------------------------------------------------------ */

test('index.html exposes every element the page drives', () => {
  assert.match(html, /<title>Snake<\/title>/);
  assert.match(html, /<canvas[^>]+id="board"/);
  for (const id of ['score', 'best', 'status', 'start', 'speed']) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  }
  assert.match(html, /<script type="module" src="main\.js"><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="style\.css"/);
});

test('the speed selector offers Slow, Normal and Fast with Normal selected', () => {
  const options = [...html.matchAll(/<option value="(\d)"( selected)?>([^<]+)/g)].map(
    (match) => ({ value: match[1], selected: Boolean(match[2]), label: match[3] }),
  );
  assert.deepEqual(options, [
    { value: '0', selected: false, label: 'Slow' },
    { value: '1', selected: true, label: 'Normal' },
    { value: '2', selected: false, label: 'Fast' },
  ]);
});

test('the d-pad has one button per Direction, labelled for touch and readers', () => {
  const dirs = [...html.matchAll(/data-dir="(\d)"/g)].map((match) => Number(match[1]));
  assert.deepEqual(dirs.sort(), [0, 1, 2, 3]);
  for (const label of ['Up', 'Down', 'Left', 'Right']) {
    assert.match(html, new RegExp(`aria-label="${label}"`));
  }
});

test('index.html explains itself when opened over file://', () => {
  assert.match(html, /location\.protocol === 'file:'/);
  assert.match(html, /python3 -m http\.server 8000/);
});

test('style.css keeps the board square and the layout inside 320px..480px', () => {
  const board = /#board\s*\{([^}]*)\}/.exec(css);
  assert.ok(board, '#board rules');
  assert.match(board[1], /width:\s*100%/);
  assert.match(board[1], /aspect-ratio:\s*1\s*\/\s*1/);

  assert.match(css, /--board-max:\s*480px/);
  assert.match(css, /\.game\s*\{[^}]*max-width:\s*var\(--board-max\)/);
  assert.match(css, /@media\s*\(max-width:\s*(320|3[0-6]0)px\)/);
});

test('style.css lays the arrow buttons out as a d-pad with visible focus', () => {
  const dpad = /\.dpad\s*\{([^}]*)\}/.exec(css);
  assert.ok(dpad, '.dpad rules');
  assert.match(dpad[1], /grid-template-areas:/);
  for (const area of ['up', 'down', 'left', 'right']) {
    assert.match(css, new RegExp(`grid-area:\\s*${area}`));
  }
  assert.match(css, /:focus-visible\s*\{[^}]*outline:/);
});

test('style.css is light by default and dark under prefers-color-scheme: dark', () => {
  // the page around the board is a light palette by default ...
  const firstRoot = /:root\s*\{([^}]*)\}/.exec(css);
  assert.ok(firstRoot, ':root rules');
  assert.ok(!firstRoot[1].includes('#05090d'), 'the default theme is not the dark one');
  assert.match(firstRoot[1], /--bg:\s*#eef3f7/);
  assert.match(firstRoot[1], /--panel:\s*#ffffff/);
  assert.match(firstRoot[1], /--text:\s*#0f1a24/);
  assert.match(firstRoot[1], /--board-max:\s*480px/);

  // ... and the dark palette comes back under the media query.
  assert.match(css, /@media\s*\(prefers-color-scheme:\s*dark\)/);
  const dark = /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{([\s\S]*?)\n\}/.exec(css);
  assert.ok(dark, 'prefers-color-scheme: dark block');
  for (const token of [
    '--bg: #05090d',
    '--bg-glow: #0d1620',
    '--panel: #101820',
    '--line: #1f2c38',
    '--text: #e8f1f8',
    '--muted: #93a7b8',
    '--accent: #22c55e',
    '--accent-dark: #15803d',
    '--danger: #ef4444',
    '--focus: #7dd3fc',
  ]) {
    assert.ok(dark[1].includes(token), `the dark theme restores ${token}`);
  }

  // the page glow follows the theme.
  assert.match(css, /radial-gradient\([^;]*var\(--bg-glow\)/);

  // the board is exempt from the theme, so it looks identical in both.
  const board = /#board\s*\{([^}]*)\}/.exec(css);
  assert.ok(board, '#board rules');
  assert.match(board[1], /background:\s*#101820/);
  assert.match(board[1], /border:\s*1px solid #1f2c38/);
  const overlay = /\.overlay\s*\{([^}]*)\}/.exec(css);
  assert.ok(overlay, '.overlay rules');
  assert.match(overlay[1], /color:\s*#e8f1f8/);
  const primary = /\.btn-primary\s*\{([^}]*)\}/.exec(css);
  assert.ok(primary, '.btn-primary rules');
  assert.match(primary[1], /color:\s*#f0fdf4/);

  // form controls (the speed selector) follow the theme too.
  assert.match(html, /name="color-scheme" content="light dark"/);
});

test('main.js keeps the rules in snake.js and drives them from the page', () => {
  assert.match(pageSource, /from '\.\/snake\.js'/);
  for (const name of ['createGame', 'changeDirection', 'step', 'Direction', 'Status']) {
    assert.ok(pageSource.includes(name), `main.js must use ${name}`);
  }
  // the rules module must not be re-implemented here
  assert.ok(!/function (createGame|step|changeDirection)\s*\(/.test(pageSource));
});

test('main.js uses the promised grid, tick rates, messages and storage key', () => {
  assert.match(pageSource, /const WIDTH = 20;/);
  assert.match(pageSource, /const HEIGHT = 20;/);
  assert.match(pageSource, /SPEEDS = Object\.freeze\(\[180, 120, 80]\)/);
  assert.match(pageSource, /'snake\.best'/);
  assert.match(pageSource, /Press Space or Start to play/);
  assert.match(pageSource, /Paused/);
  assert.match(pageSource, /Game over — score \$\{state\.score\}\. Press Space to restart/);
  assert.match(pageSource, /You win!/);
  assert.match(pageSource, /localStorage\.getItem/);
  assert.match(pageSource, /localStorage\.setItem/);
});

test('main.js steers on arrow keys and WASD, and blocks page scrolling', () => {
  for (const keyName of ['arrowup', 'arrowright', 'arrowdown', 'arrowleft', 'w', 'a', 's', 'd']) {
    assert.match(pageSource, new RegExp(`'${keyName}'`));
  }
  assert.match(pageSource, /event\.preventDefault\(\); \/\/ arrow keys must not scroll/);
});

test('readme.md tells a newcomer how to play, run and test', () => {
  for (const needle of [
    'python3 -m http.server 8000',
    'npx serve .',
    'http://localhost:8000',
    'npm test',
    'npm start',
    'serve.mjs',
    'file://',
    'snake.best',
  ]) {
    assert.ok(readme.includes(needle), `readme.md should mention ${needle}`);
  }
  assert.match(readme, /Arrow keys/i);
  assert.match(readme, /Space/);
});

/* ------------------------------------------------------------------ *
 * 2. behaviour of main.js against the DOM stub
 * ------------------------------------------------------------------ */

const dom = installDom({ cssSize: 480, dpr: 2 });
await import('../main.js');
const snake = globalThis.window.snake;

const statusEl = dom.el('status');
const statusText = () => statusEl.textContent;
const statusKind = () => statusEl.dataset.status;
const scoreText = () => dom.el('score').textContent;
const bestText = () => dom.el('best').textContent;
const head = () => snake.state.snake[0];
const length = () => snake.state.snake.length;
const playing = () => snake.state.status === snake.Status.PLAYING;

/** Steer right-then-down onto the food, one short time window per move. */
function chaseFood(maxTicks = 80) {
  for (let i = 0; i < maxTicks; i += 1) {
    const { x, y } = head();
    const food = snake.state.food;
    if (snake.state.score > 0 || (food && x === food.x && y === food.y)) return true;
    if (x !== food.x) dom.key(x < food.x ? 'ArrowRight' : 'ArrowLeft');
    else dom.key(y < food.y ? 'ArrowDown' : 'ArrowUp');
    dom.runFrames(70);
    if (!playing()) return false;
  }
  return snake.state.score > 0;
}

/** Keep steering in `keyName` direction until the game ends or time runs out. */
function runUntilStopped(keyName, maxTicks = 60) {
  for (let i = 0; i < maxTicks && playing(); i += 1) {
    dom.key(keyName);
    dom.runFrames(70);
  }
  return !playing();
}

test('window.snake boots with an idle 20x20 board and a three-cell snake', () => {
  assert.equal(snake.state.width, 20);
  assert.equal(snake.state.height, 20);
  assert.equal(length(), 3);
  assert.equal(snake.state.score, 0);
  assert.equal(snake.state.direction, snake.Direction.RIGHT);
  assert.equal(snake.running, false);
  assert.equal(statusText(), 'Press Space or Start to play');
  assert.equal(statusKind(), 'idle');
  assert.equal(scoreText(), '0');
  assert.equal(bestText(), '0');
  assert.equal(dom.el('start').textContent, 'Start');
});

test('the canvas backing store is scaled by devicePixelRatio and stays square', () => {
  assert.equal(dom.canvas.width, 480 * 2);
  assert.equal(dom.canvas.height, 480 * 2);
});

test('the snake does not move before the game is started', () => {
  const before = { ...head() };
  dom.runFrames(2000);
  assert.deepEqual(head(), before);
  assert.equal(snake.running, false);
  assert.equal(statusText(), 'Press Space or Start to play');
});

test('Space starts the game, the head advances, and the page is not scrolled', () => {
  const event = dom.key(' ');
  assert.equal(event.prevented, true, 'Space must not scroll the page');
  assert.equal(snake.running, true);
  assert.equal(statusText(), '');
  assert.equal(statusKind(), 'playing');
  assert.equal(dom.el('start').textContent, 'Restart');

  const x0 = head().x;
  dom.runFrames(300);
  assert.ok(head().x > x0, `head advanced from x=${x0} to x=${head().x}`);
  assert.equal(length(), 3, 'the snake only grows when it eats');
});

test('arrow keys, WASD and the d-pad steer; 180° reversals are ignored', () => {
  assert.equal(snake.state.direction, snake.Direction.RIGHT);

  dom.key('ArrowLeft'); // straight reversal: ignored
  dom.runFrames(200);
  assert.equal(snake.state.direction, snake.Direction.RIGHT);
  dom.key('a');
  dom.runFrames(200);
  assert.equal(snake.state.direction, snake.Direction.RIGHT);

  const beforeUp = head();
  dom.key('w');
  dom.runFrames(200);
  assert.equal(snake.state.direction, snake.Direction.UP);
  assert.ok(head().y < beforeUp.y, 'W turns the snake up');
  assert.ok(dom.key('ArrowUp').prevented, 'arrow keys must not scroll the page');

  dom.clickPad(2); // DOWN, a reversal of UP: ignored
  dom.runFrames(200);
  assert.equal(snake.state.direction, snake.Direction.UP);

  dom.clickPad(1); // RIGHT
  dom.runFrames(200);
  assert.equal(snake.state.direction, snake.Direction.RIGHT);

  snake.turn(4); // not a Direction: must be ignored, not crash
  snake.turn(Number('x'));
  dom.runFrames(200);
  assert.equal(snake.state.direction, snake.Direction.RIGHT);
});

test('the Start button starts a game and Enter restarts a finished one', () => {
  dom.el('start').dispatch('click');
  assert.equal(snake.running, true);
  assert.equal(snake.state.score, 0);
  assert.equal(statusKind(), 'playing');

  assert.ok(runUntilStopped('ArrowDown'), 'the snake runs into the bottom wall');
  dom.key('Enter');
  assert.equal(snake.running, true);
  assert.equal(statusKind(), 'playing');
});

test('Space pauses and resumes; keys while a control has focus are left alone', () => {
  const paused = dom.key(' ');
  assert.equal(paused.prevented, true);
  assert.equal(snake.paused, true);
  assert.equal(statusText(), 'Paused');
  assert.equal(statusKind(), 'paused');

  const frozen = { ...head() };
  dom.runFrames(1500);
  assert.deepEqual(head(), frozen, 'nothing moves while paused');

  // a key pressed while a control has focus must not reach the game
  const beforeFocus = { ...head() };
  dom.keyOn(' ', dom.el('start'));
  dom.keyOn('w', dom.el('speed'));
  dom.runFrames(1500);
  assert.deepEqual(head(), frozen, 'a paused game stays frozen');
  assert.equal(snake.paused, true, 'Space on a focused button does not resume');

  dom.key(' ');
  assert.equal(snake.paused, false);
  dom.runFrames(140);
  assert.notDeepEqual(head(), beforeFocus, 'the game runs again');
});

test('hiding the tab pauses a running game', () => {
  dom.hideTab(true);
  assert.equal(snake.paused, true);
  assert.equal(statusText(), 'Paused');
  dom.hideTab(false);
  dom.key(' '); // resume
  assert.equal(snake.paused, false);
});

test('eating food grows the snake, scores, and saves the best score', () => {
  const realRandom = Math.random;
  Math.random = rngFor(312, 397); // free-cell 312 of 397 -> cell (15, 15)
  try {
    dom.el('start').dispatch('click');
    dom.runFrames(40);
    assert.deepEqual(snake.state.food, { x: 15, y: 15 });

    assert.ok(chaseFood(), 'the head reached the food');
    assert.equal(snake.state.score, 1);
    assert.equal(scoreText(), '1', 'the score display follows the state');
    assert.equal(length(), 4, 'the snake grew by one cell');
    assert.equal(bestText(), '1', 'the best display follows the score');
    assert.equal(dom.store.get('snake.best'), '1', 'best stored under snake.best');
    assert.equal(snake.bestKey, 'snake.best');
  } finally {
    Math.random = realRandom;
  }
});

test('a wall collision ends the game with a message; Space restarts it', () => {
  assert.ok(runUntilStopped('ArrowDown'), 'running down hits the bottom wall');
  assert.equal(snake.state.status, snake.Status.GAME_OVER);
  assert.equal(snake.running, false);
  assert.equal(statusKind(), 'over');
  assert.match(statusText(), /^Game over — score \d+\. Press Space to restart$/);
  assert.equal(dom.el('start').textContent, 'Start');

  dom.key(' ');
  assert.equal(snake.running, true);
  assert.equal(snake.state.score, 0);
  assert.equal(length(), 3, 'the snake is rebuilt');
  assert.equal(bestText(), '1', 'the best score survives the restart');
});

test('the speed selector sets the tick rate without restarting the game', () => {
  assert.deepEqual([...snake.speeds], [180, 120, 80]);

  dom.setSpeed(0); // Slow: 180 ms per tick
  dom.el('start').dispatch('click');
  const start = { ...head() };
  dom.runFrames(100);
  assert.deepEqual(head(), start, 'no tick yet at Slow after 100 ms');

  dom.setSpeed(2); // Fast: 80 ms per tick, applied to the running game
  dom.runFrames(100);
  assert.notDeepEqual(head(), start, 'Fast ticks inside 100 ms');
});

test('a best score read from localStorage is shown at boot', async () => {
  dom.store.set('snake.best', '7');
  await import('../main.js?reload=1'); // fresh module instance, same storage
  assert.equal(bestText(), '7');
  assert.equal(globalThis.window.snake.best, 7);
});
