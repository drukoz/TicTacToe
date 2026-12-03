/**
 * Page tests for the Crossword Generator.
 *
 * Two layers:
 *  1. the markup, stylesheet, package, and readme contract checked against the
 *     source files;
 *  2. the behaviour of main.js driven through the DOM stub in dom-stub.js.
 *
 * The crossword rules are covered by tests/crossword.test.js and the renderer
 * contract by tests/view.test.js; these tests only check that the page wires
 * those modules into the real DOM ids and events.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { installDom } from './dom-stub.js';

const read = (name) => readFile(new URL(`../${name}`, import.meta.url), 'utf8');

const html = await read('index.html');
const css = await read('style.css');
const mainSource = await read('main.js');
const readme = await read('readme.md');
const packageSource = await read('package.json');
const serveSource = await read('serve.mjs');
const domStubSource = await read('tests/dom-stub.js');
const pageSource = await read('tests/page.test.js');
const packageJson = JSON.parse(packageSource);

const OLD_NAME = new RegExp(['s', 'n', 'a', 'k', 'e'].join(''), 'i');
const SMALL_WORDS = 'CAT: Feline\nBAT: Winged mammal\nRAT: Vermin';
const TOO_SHORT = 'Add at least two words (one per line, answer: clue)';

/** All playable cells in a generated puzzle. */
function letterCells(puzzle) {
  const cells = [];
  for (let y = 0; y < puzzle.height; y += 1) {
    for (let x = 0; x < puzzle.width; x += 1) {
      if (typeof puzzle.grid[y]?.[x] === 'string') cells.push({ x, y });
    }
  }
  return cells;
}

/* ------------------------------------------------------------------ *
 * 1. markup, stylesheet, package, and readme contract
 * ------------------------------------------------------------------ */

test('index.html exposes every element the crossword page drives', () => {
  assert.match(html, /<title>Crossword Generator<\/title>/);
  for (const id of [
    'words',
    'size',
    'generate',
    'check',
    'reveal',
    'clear',
    'grid',
    'clues-across',
    'clues-down',
    'status',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  }
  assert.match(html, /<script type="module" src="main\.js"><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="style\.css"/);
});

test('the size selector offers 11, 15, and 21 with 15 selected', () => {
  const options = [...html.matchAll(/<option value="(\d+)"( selected)?>([^<]+)<\/option>/g)].map(
    (match) => ({
      value: match[1],
      selected: Boolean(match[2]),
      label: match[3],
    }),
  );
  assert.deepEqual(options, [
    { value: '11', selected: false, label: 'Small' },
    { value: '15', selected: true, label: 'Medium' },
    { value: '21', selected: false, label: 'Large' },
  ]);
});

test('index.html explains itself when opened over file://', () => {
  assert.match(html, /location\.protocol === 'file:'/);
  assert.match(html, /python3 -m http\.server 8000/);
});

test('style.css makes square cells and handles narrow screens', () => {
  const cell = /\.cw-cell\s*\{([^}]*)\}/.exec(css);
  assert.ok(cell, '.cw-cell rules');
  assert.match(cell[1], /aspect-ratio:\s*1\s*\/\s*1/);
  assert.match(css, /@media\s*\(max-width:\s*360px\)/);
});

test('main.js imports the crossword rules and renderer modules', () => {
  assert.match(mainSource, /from '\.\/crossword\.js'/);
  assert.match(mainSource, /from '\.\/view\.js'/);
  assert.match(mainSource, /window\.crossword/);
});

test('package.json names the crossword project', () => {
  assert.equal(packageJson.name, 'crossword');
});

test('readme.md tells a newcomer how to use, run, and test the generator', () => {
  for (const needle of [
    'Crossword Generator',
    'answer: clue',
    'Words',
    'Size',
    'Generate',
    'Check',
    'Reveal',
    'Clear',
    'python3 -m http.server 8000',
    'npm start',
    'npm test',
    'tests/crossword.test.js',
    'tests/view.test.js',
    'tests/page.test.js',
    'tests/serve.test.js',
    'window.crossword',
    'serve.mjs',
  ]) {
    assert.ok(readme.includes(needle), `readme.md should mention ${needle}`);
  }
});

test('the page sources use the crossword naming everywhere', () => {
  for (const [name, source] of Object.entries({
    'index.html': html,
    'main.js': mainSource,
    'style.css': css,
    'readme.md': readme,
    'package.json': packageSource,
    'serve.mjs': serveSource,
    'tests/dom-stub.js': domStubSource,
    'tests/page.test.js': pageSource,
  })) {
    assert.doesNotMatch(source, OLD_NAME, `${name} must not mention the old project name`);
  }
});

/* ------------------------------------------------------------------ *
 * 2. behaviour of main.js against the DOM stub
 * ------------------------------------------------------------------ */

let importSeq = 0;

/** Install a fresh DOM, import a fresh main.js instance, and expose the hook. */
async function boot(sourceHtml = html, words = undefined) {
  const dom = installDom({ html: sourceHtml });
  if (words !== undefined) dom.el('words').value = words;
  importSeq += 1;
  await import(`../main.js?boot=${importSeq}`);
  return { dom, crossword: globalThis.window.crossword };
}

test('crossword page behaviour', { concurrency: 1 }, async (t) => {
  await t.test('boot renders a grid and both clue lists from the sample words', async () => {
    const { dom, crossword } = await boot();
    const cells = letterCells(crossword.puzzle);
    const grid = dom.el('grid');

    assert.ok(grid.querySelector('.cw-grid'));
    assert.ok(cells.length > 0);
    assert.equal(grid.querySelectorAll('.cw-input').length, cells.length);
    assert.equal(
      dom.el('clues-across').querySelectorAll('li').length +
        dom.el('clues-down').querySelectorAll('li').length,
      crossword.puzzle.placements.length,
    );
    assert.match(dom.el('status').textContent, /^Placed \d+ of 10 words/);
  });

  await t.test('generate with one word sets the short-list status', async () => {
    const { dom, crossword } = await boot();
    crossword.generate('one word');
    assert.equal(dom.el('words').value, 'one word');
    assert.equal(dom.el('status').textContent, TOO_SHORT);
  });

  await t.test('setLetter plus check marks cells and reports counts', async () => {
    const { dom, crossword } = await boot(html, SMALL_WORDS);
    const cells = letterCells(crossword.puzzle);
    assert.ok(cells.length >= 2);

    for (const { x, y } of cells) crossword.setLetter(x, y, 'Z');
    const result = crossword.check();

    assert.equal(result.correct, 0);
    assert.equal(result.wrong, cells.length);
    assert.equal(result.empty, 0);
    assert.equal(dom.el('status').textContent, `0 correct, ${cells.length} wrong, 0 empty`);
    assert.equal(dom.el('grid').querySelectorAll('.cw-cell.is-wrong').length, cells.length);
    assert.equal(dom.el('grid').querySelectorAll('.cw-cell.is-correct').length, 0);
  });

  await t.test('reveal fills the solution and check solves the puzzle', async () => {
    const { dom, crossword } = await boot(html, SMALL_WORDS);
    const cells = letterCells(crossword.puzzle);

    crossword.reveal();
    assert.equal(dom.el('status').textContent, 'Revealed');
    for (const { x, y } of cells) {
      assert.equal(crossword.letters[y][x], crossword.puzzle.grid[y][x]);
    }

    const result = crossword.check();
    assert.equal(result.solved, true);
    assert.equal(dom.el('status').textContent, 'Solved!');
    assert.equal(dom.el('grid').querySelectorAll('.cw-cell.is-correct').length, cells.length);
  });

  await t.test('clear empties letters and removes marks', async () => {
    const { dom, crossword } = await boot(html, SMALL_WORDS);
    const cells = letterCells(crossword.puzzle);

    crossword.reveal();
    crossword.clear();

    assert.equal(dom.el('status').textContent, 'Cleared');
    for (const { x, y } of cells) assert.equal(crossword.letters[y][x], '');
    assert.equal(dom.el('grid').querySelectorAll('.cw-cell.is-correct, .cw-cell.is-wrong').length, 0);
    for (const input of dom.el('grid').querySelectorAll('.cw-input')) {
      assert.equal(input.value, '');
    }
  });

  await t.test('clicking #generate regenerates from the word list', async () => {
    const { dom, crossword } = await boot();
    dom.el('words').value = SMALL_WORDS;
    dom.el('generate').dispatch('click');

    assert.match(dom.el('status').textContent, /^Placed \d+ of 3 words/);
    assert.ok(crossword.puzzle.placements.length >= 2);
    for (const placement of crossword.puzzle.placements) {
      assert.ok(['CAT', 'BAT', 'RAT'].includes(placement.answer));
    }
    assert.ok(dom.el('grid').querySelectorAll('.cw-input').length > 0);
  });

  await t.test('typing into grid cells fills letters and steps forward', async () => {
    const { dom, crossword } = await boot(html, SMALL_WORDS);
    const grid = dom.el('grid');
    const across = crossword.puzzle.placements.find(
      (placement) => placement.direction === crossword.Direction.ACROSS,
    );
    assert.ok(across);

    for (let i = 0; i < across.answer.length; i += 1) {
      const x = across.x + i;
      const y = across.y;
      const input = grid.querySelector(`.cw-input[data-x="${x}"][data-y="${y}"]`);
      assert.ok(input, `missing cell input for ${x},${y}`);
      dom.input(input, across.answer[i]);
      assert.equal(crossword.letters[y][x], across.answer[i]);
    }
  });

  await t.test('arrow keys and backspace move the grid focus', async () => {
    const { dom, crossword } = await boot(html, SMALL_WORDS);
    const grid = dom.el('grid');
    const across = crossword.puzzle.placements.find(
      (placement) => placement.direction === crossword.Direction.ACROSS,
    );
    assert.ok(across);

    const first = grid.querySelector(`.cw-input[data-x="${across.x}"][data-y="${across.y}"]`);
    const second = grid.querySelector(
      `.cw-input[data-x="${across.x + 1}"][data-y="${across.y}"]`,
    );
    assert.ok(first && second);

    dom.click(first);
    const arrow = dom.key(first, 'ArrowRight');
    assert.equal(arrow.prevented, true);
    assert.equal(second.focused, true);

    dom.key(second, 'Backspace');
    assert.equal(first.focused, true);
  });

  await t.test('clicking a cell twice toggles Across and Down', async () => {
    const { dom, crossword } = await boot(html, SMALL_WORDS);
    const input = dom.el('grid').querySelector('.cw-input');
    assert.ok(input);

    assert.equal(crossword.direction, crossword.Direction.ACROSS);
    dom.click(input);
    assert.equal(crossword.direction, crossword.Direction.ACROSS);
    dom.click(input);
    assert.equal(crossword.direction, crossword.Direction.DOWN);
    dom.click(input);
    assert.equal(crossword.direction, crossword.Direction.ACROSS);
  });
});
