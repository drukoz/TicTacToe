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
  for (const id of ['score', 'fill', 'best', 'status', 'start', 'speed']) {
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
const fillText = () => dom.el('fill').textContent;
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
  assert.equal(fillText(), '0%', 'the board fill starts at 0%');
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
    assert.equal(fillText(), '1%', '4 cells of 400 is 1% of the board');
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

/* ------------------------------------------------------------------ *
 * 3. the snake skin: colour, name, storage
 * ------------------------------------------------------------------ */

/** The markup tag carrying `id`, so a test can inspect its attributes. */
function tagOf(id) {
  const match = new RegExp(`<[a-z]+[^>]*id="${id}"[^>]*>`, 'i').exec(html);
  assert.ok(match, `#${id} is in the markup`);
  return match[0];
}

const nameText = () => dom.el('name').textContent;
const storedSkin = () => JSON.parse(dom.store.get('snake.skin'));

test('index.html offers a colour picker, a name field and a name in the HUD', () => {
  assert.ok(html.includes('<section class="skin"'), 'the skin section');
  assert.ok(html.includes('aria-label="Snake look"'), 'the section is labelled');

  const color = tagOf('snake-color');
  assert.match(color, /type="color"/);
  assert.match(color, /value="#4ade80"/);

  const field = tagOf('snake-name');
  assert.match(field, /type="text"/);
  assert.match(field, /maxlength="16"/);
  assert.match(field, /placeholder="Snake"/);
  assert.match(field, /autocomplete="off"/);
  assert.match(field, /spellcheck="false"/);

  // every field sits inside a <label> that names it
  assert.match(html, /<label[^>]*>\s*<span[^>]*>Colour<\/span>/);
  assert.match(html, /<label[^>]*>\s*<span[^>]*>Name<\/span>/);

  const stat = tagOf('name');
  assert.match(stat, /class="stat-value"/);
  assert.match(html, /<span class="stat-label">Name<\/span>/);

  // the page keeps driving every control it had before
  for (const id of ['score', 'fill', 'best', 'status', 'start', 'speed']) {
    assert.ok(html.includes(`id="${id}"`), `still has #${id}`);
  }
});

test('style.css styles the skin row and keeps a long name inside the HUD', () => {
  const skinRow = /\.skin\s*\{([^}]*)\}/.exec(css);
  assert.ok(skinRow, '.skin rules');
  assert.match(skinRow[1], /display:\s*flex/);
  assert.match(skinRow[1], /flex-wrap:\s*wrap/);
  assert.match(skinRow[1], /gap:/);
  assert.match(skinRow[1], /width:\s*100%/);

  const small = /@media\s*\(max-width:\s*360px\)\s*\{([\s\S]*)/.exec(css);
  assert.ok(small && /\.skin\s*\{/.test(small[1]), '.skin adapts under 360px');

  const name = /#name\s*\{([^}]*)\}/.exec(css);
  assert.ok(name, '#name rules');
  assert.match(name[1], /overflow:\s*hidden/);
  assert.match(name[1], /text-overflow:\s*ellipsis/);
  assert.match(name[1], /white-space:\s*nowrap/);
  assert.match(name[1], /max-width:/);
});

test('readme.md documents the colour picker, the name field and the skin key', () => {
  for (const needle of ['snake.skin', 'skin.js', 'tests/skin.test.js', 'Colour', 'Name']) {
    assert.ok(readme.includes(needle), `readme.md should mention ${needle}`);
  }
  assert.match(readme, /^\| Colour \|/m, 'a Controls row for the colour picker');
  assert.match(readme, /^\| Name \|/m, 'a Controls row for the name field');
});

test('boot shows the default skin in the HUD, in the fields and on the hook', () => {
  assert.equal(nameText(), 'Snake');
  assert.deepEqual({ ...snake.skin }, { name: 'Snake', color: '#4ade80' });
  assert.equal(dom.el('snake-color').value, '#4ade80');
  assert.equal(dom.el('snake-name').value, 'Snake');
  assert.equal(snake.skinKey, 'snake.skin');
});

test('picking a colour recolours the snake and is saved under snake.skin', () => {
  dom.setInput('snake-color', '#FF0000');
  assert.equal(snake.skin.color, '#ff0000', 'the colour is canonicalised');
  assert.equal(snake.skin.name, 'Snake', 'the name is untouched');
  assert.equal(dom.el('name').textContent, 'Snake');
  assert.deepEqual(storedSkin(), { name: 'Snake', color: '#ff0000' });
});

test('typing a name shows it in the HUD and the field cleans up on change', () => {
  dom.setInput('snake-name', '  Mr   Slither  ');
  assert.equal(nameText(), 'Mr Slither', 'the HUD shows the collapsed name');
  assert.equal(snake.skin.name, 'Mr Slither');
  assert.equal(
    dom.el('snake-name').value,
    '  Mr   Slither  ',
    'while typing the field keeps what the player typed',
  );

  dom.el('snake-name').dispatch('change');
  assert.equal(dom.el('snake-name').value, 'Mr Slither', 'change shows the cleaned name');
  assert.equal(storedSkin().name, 'Mr Slither');
  assert.equal(snake.skin.color, '#ff0000', 'the colour survives');
});

test('a colour that is not a hex value falls back to the default', () => {
  assert.doesNotThrow(() => dom.setInput('snake-color', 'not-a-colour'));
  assert.equal(snake.skin.color, '#4ade80');
  assert.equal(storedSkin().color, '#4ade80');
  assert.equal(dom.el('name').textContent, 'Mr Slither', 'the name survives');
});

test('changing the skin mid-game neither restarts nor unpauses the game', () => {
  dom.el('start').dispatch('click');
  dom.runFrames(200);
  assert.equal(snake.running, true);
  const score = snake.state.score;

  dom.setInput('snake-color', '#0000ff');
  dom.setInput('snake-name', 'Zigzag');
  assert.equal(snake.running, true, 'the game is still running');
  assert.equal(snake.paused, false);
  assert.equal(snake.state.score, score, 'no restart: the score is untouched');
  assert.equal(nameText(), 'Zigzag');

  dom.key(' '); // pause
  assert.equal(snake.paused, true);
  dom.setInput('snake-color', '#ff8800');
  assert.equal(snake.paused, true, 'a paused game stays paused while dressing up');
  assert.equal(snake.running, true);
  dom.runFrames(300);
  assert.equal(nameText(), 'Zigzag');

  dom.key(' '); // resume
  assert.equal(snake.paused, false);
  assert.ok(runUntilStopped('ArrowDown'), 'the game still plays on to the wall');
});

test('typing in the name field is never a game key and is never blocked', () => {
  const field = dom.el('snake-name');
  const before = {
    running: snake.running,
    paused: snake.paused,
    direction: snake.state.direction,
    score: snake.state.score,
    status: snake.state.status,
  };

  for (const keyName of [' ', 'ArrowLeft', 'a', 's', 'Enter']) {
    const event = dom.keyOn(keyName, field);
    assert.equal(event.prevented, false, `${keyName} must reach the field`);
  }

  assert.equal(snake.running, before.running, 'typing does not start a game');
  assert.equal(snake.paused, before.paused, 'typing does not pause');
  assert.equal(snake.state.direction, before.direction, 'typing does not steer');
  assert.equal(snake.state.score, before.score);
  assert.equal(snake.state.status, before.status);

  // a colour picker is a control, not a text field: it keeps the old behaviour
  assert.ok(dom.keyOn(' ', dom.el('snake-color')).prevented);
});

test('a stored skin is restored at boot, and a corrupt one falls back', async () => {
  dom.store.set('snake.skin', JSON.stringify({ name: 'Cobra', color: '#f0f' }));
  await import('../main.js?reload=2'); // fresh module instance, same storage
  const restored = globalThis.window.snake;
  assert.deepEqual({ ...restored.skin }, { name: 'Cobra', color: '#ff00ff' });
  assert.equal(dom.el('name').textContent, 'Cobra');
  assert.equal(dom.el('snake-color').value, '#ff00ff');
  assert.equal(dom.el('snake-name').value, 'Cobra');

  dom.store.set('snake.skin', '{bad');
  await import('../main.js?reload=3');
  const corrupt = globalThis.window.snake;
  assert.deepEqual({ ...corrupt.skin }, { name: 'Snake', color: '#4ade80' });
  assert.equal(nameText(), 'Snake', 'the HUD shows the default name again');
  assert.equal(dom.el('snake-color').value, '#4ade80');
});

test('a skin seeded in storage is picked up at boot', async () => {
  // a fresh stub, seeded before the page module runs (kept last: it replaces
  // the stub globals the tests above share)
  const seeded = installDom({
    cssSize: 480,
    dpr: 2,
    seedSkin: '{"name":"Vipera","color":"#0af"}',
  });
  assert.equal(seeded.el('snake-color').type, 'color');
  assert.equal(seeded.el('snake-name').type, 'text');

  await import('../main.js?reload=4');
  const page = globalThis.window.snake;
  assert.deepEqual({ ...page.skin }, { name: 'Vipera', color: '#00aaff' });
  assert.equal(seeded.el('name').textContent, 'Vipera');
  assert.equal(seeded.el('snake-color').value, '#00aaff');
  assert.equal(seeded.el('snake-name').value, 'Vipera');
});
