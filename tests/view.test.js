import test from 'node:test';
import assert from 'node:assert/strict';

import { Direction, Mark } from '../crossword.js';
import { escapeHtml, renderGrid, renderClues } from '../view.js';

/* -------------------------------- fixtures -------------------------------- */

/**
 * A hand-built 3x3 puzzle: CAT across at row 0 and CAR down from (0,0),
 * crossing on the shared C at (0,0). That cell starts both words so it carries
 * the single number 1; every other letter is mid-word and stays unnumbered.
 */
function fixturePuzzle() {
  return {
    width: 3,
    height: 3,
    grid: [
      ['C', 'A', 'T'],
      ['A', null, null],
      ['R', null, null],
    ],
    numbers: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ],
    placements: [
      // CAT clue carries HTML-significant characters to exercise escaping.
      { number: 1, answer: 'CAT', clue: 'Feline <b>cute</b> & "purring"', x: 0, y: 0, direction: Direction.ACROSS },
      // CAR clue is empty to exercise the "(no clue)" fallback.
      { number: 1, answer: 'CAR', clue: '', x: 0, y: 0, direction: Direction.DOWN },
    ],
    unplaced: [],
  };
}

/**
 * A placements-only fixture, deliberately out of number order and mixing
 * directions, to check renderClues filtering, ordering and lengths.
 */
function cluesPuzzle() {
  return {
    width: 5,
    height: 5,
    grid: [],
    numbers: [],
    placements: [
      { number: 3, answer: 'SUN', clue: 'star', x: 0, y: 2, direction: Direction.ACROSS },
      { number: 1, answer: 'CAT', clue: 'feline', x: 0, y: 0, direction: Direction.ACROSS },
      { number: 2, answer: 'AUTO', clue: 'vehicle', x: 0, y: 1, direction: Direction.ACROSS },
      { number: 1, answer: 'CAR', clue: 'auto', x: 0, y: 0, direction: Direction.DOWN },
      { number: 4, answer: 'AXE', clue: 'tool', x: 2, y: 0, direction: Direction.DOWN },
      { number: 5, answer: 'TOOLBOX', clue: 'kit', x: 3, y: 0, direction: Direction.DOWN },
    ],
    unplaced: [],
  };
}

const emptyPuzzle = {
  width: 0,
  height: 0,
  grid: [],
  numbers: [],
  placements: [],
  unplaced: [],
};

/* count occurrences of `needle` in `hay` */
function count(hay, needle) {
  let n = 0;
  let i = hay.indexOf(needle);
  while (i !== -1) {
    n += 1;
    i = hay.indexOf(needle, i + needle.length);
  }
  return n;
}

/* ------------------------------- escapeHtml ------------------------------- */

test('escapeHtml escapes the five significant characters', () => {
  assert.equal(escapeHtml('&'), '&amp;');
  assert.equal(escapeHtml('<'), '&lt;');
  assert.equal(escapeHtml('>'), '&gt;');
  assert.equal(escapeHtml('"'), '&quot;');
  assert.equal(escapeHtml("'"), '&#39;');
});

test('escapeHtml handles mixed text, & never double-escapes', () => {
  assert.equal(escapeHtml('<b>a & b</b>'), '&lt;b&gt;a &amp; b&lt;/b&gt;');
  assert.equal(escapeHtml('Tom\'s "x" & y'), 'Tom&#39;s &quot;x&quot; &amp; y');
  assert.equal(escapeHtml('plain text 123'), 'plain text 123');
});

test('escapeHtml tolerates non-string input', () => {
  assert.equal(escapeHtml(''), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(42), '42');
});

/* ------------------------------- renderGrid ------------------------------- */

test('renderGrid: empty puzzle renders an empty string', () => {
  assert.equal(renderGrid(emptyPuzzle, [], []), '');
  assert.equal(renderGrid({ width: 0, height: 0, grid: [], numbers: [] }, [], []), '');
  assert.equal(renderGrid(undefined), '');
});

test('renderGrid: emits exactly width*height cells', () => {
  const html = renderGrid(fixturePuzzle(), [], []);
  assert.equal(count(html, 'class="cw-cell'), 3 * 3);
});

test('renderGrid: renders the right number of blocks and letter inputs', () => {
  const html = renderGrid(fixturePuzzle(), [], []);
  // 3x3 grid with 5 letters (C A T / A / R) => 4 blocks.
  assert.equal(count(html, 'cw-block'), 4);
  assert.equal(count(html, '<input class="cw-input"'), 5);
});

test('renderGrid: renders a number only where numbers[y][x] > 0', () => {
  const html = renderGrid(fixturePuzzle(), [], []);
  assert.equal(count(html, '<span class="cw-num">1</span>'), 1);
  assert.equal(count(html, 'cw-num'), 1); // only the (0,0) cell is numbered
});

test('renderGrid: wrapper carries size, role and accessible label', () => {
  const html = renderGrid(fixturePuzzle(), [], []);
  assert.ok(html.startsWith('<div class="cw-grid" style="--cols:3;--rows:3" role="grid" aria-label="Crossword, 3 by 3">'));
  assert.ok(html.endsWith('</div>'));
});

test('renderGrid: input attributes carry coordinates and a11y label', () => {
  const html = renderGrid(fixturePuzzle(), [], []);
  assert.ok(html.includes('data-x="2" data-y="0"'));
  assert.ok(html.includes('aria-label="Row 1, column 3"'));
  assert.ok(html.includes('maxlength="1" autocomplete="off" spellcheck="false"'));
});

test('renderGrid: marks map to is-correct / is-wrong classes', () => {
  const letters = [
    ['C', 'X', ''],
    ['A', '', ''],
    ['R', '', ''],
  ];
  const marks = [
    [Mark.CORRECT, Mark.WRONG, Mark.NONE],
    [Mark.NONE, Mark.NONE, Mark.NONE],
    [Mark.NONE, Mark.NONE, Mark.NONE],
  ];
  const html = renderGrid(fixturePuzzle(), letters, marks);
  // (0,0) -> C correct, (1,0) -> X wrong.
  assert.ok(html.includes('class="cw-cell is-correct"'));
  assert.ok(html.includes('class="cw-cell is-wrong"'));
  assert.equal(count(html, 'is-correct'), 1);
  assert.equal(count(html, 'is-wrong'), 1);
});

test('renderGrid: Mark.NONE leaves the cell with no state class', () => {
  const letters = [['C', 'A', 'T'], ['A', '', ''], ['R', '', '']];
  const marks = [
    [Mark.NONE, Mark.NONE, Mark.NONE],
    [Mark.NONE, Mark.NONE, Mark.NONE],
    [Mark.NONE, Mark.NONE, Mark.NONE],
  ];
  const html = renderGrid(fixturePuzzle(), letters, marks);
  assert.equal(count(html, 'is-correct'), 0);
  assert.equal(count(html, 'is-wrong'), 0);
});

test('renderGrid: player letters are HTML-escaped in the value attribute', () => {
  const letters = [['<', 'A', 'T'], ['A', '', ''], ['R', '', '']];
  const html = renderGrid(fixturePuzzle(), letters, []);
  assert.ok(html.includes('value="&lt;"'));
  assert.ok(!html.includes('value="<"'));
});

test('renderGrid: omits marks entirely -> no state classes, empty values', () => {
  const html = renderGrid(fixturePuzzle()); // letters and marks undefined
  assert.equal(count(html, 'is-correct'), 0);
  assert.equal(count(html, 'is-wrong'), 0);
  assert.equal(count(html, 'value=""'), 5); // every letter cell starts empty
});

test('renderGrid: full markup for an empty, unmarked grid', () => {
  const expected =
    '<div class="cw-grid" style="--cols:3;--rows:3" role="grid" aria-label="Crossword, 3 by 3">' +
    '<div class="cw-cell"><span class="cw-num">1</span><input class="cw-input" data-x="0" data-y="0" maxlength="1" autocomplete="off" spellcheck="false" aria-label="Row 1, column 1" value=""></div>' +
    '<div class="cw-cell"><input class="cw-input" data-x="1" data-y="0" maxlength="1" autocomplete="off" spellcheck="false" aria-label="Row 1, column 2" value=""></div>' +
    '<div class="cw-cell"><input class="cw-input" data-x="2" data-y="0" maxlength="1" autocomplete="off" spellcheck="false" aria-label="Row 1, column 3" value=""></div>' +
    '<div class="cw-cell"><input class="cw-input" data-x="0" data-y="1" maxlength="1" autocomplete="off" spellcheck="false" aria-label="Row 2, column 1" value=""></div>' +
    '<div class="cw-cell cw-block" aria-hidden="true"></div>' +
    '<div class="cw-cell cw-block" aria-hidden="true"></div>' +
    '<div class="cw-cell"><input class="cw-input" data-x="0" data-y="2" maxlength="1" autocomplete="off" spellcheck="false" aria-label="Row 3, column 1" value=""></div>' +
    '<div class="cw-cell cw-block" aria-hidden="true"></div>' +
    '<div class="cw-cell cw-block" aria-hidden="true"></div>' +
    '</div>';
  assert.equal(renderGrid(fixturePuzzle(), [], []), expected);
});

/* ------------------------------- renderClues ------------------------------ */

test('renderClues: only lists placements of the requested direction', () => {
  const across = renderClues(cluesPuzzle(), Direction.ACROSS);
  const down = renderClues(cluesPuzzle(), Direction.DOWN);

  assert.equal(count(across, '<li '), 3); // CAT, AUTO, SUN
  assert.equal(count(down, '<li '), 3); // CAR, AXE, TOOLBOX
  assert.equal(count(across, 'data-direction="0"'), 3);
  assert.equal(count(down, 'data-direction="1"'), 3);
  assert.ok(!across.includes('AXE'));
  assert.ok(!down.includes('feline'));
});

test('renderClues: lists clues in ascending number order', () => {
  const across = renderClues(cluesPuzzle(), Direction.ACROSS);
  const i1 = across.indexOf('data-number="1"');
  const i2 = across.indexOf('data-number="2"');
  const i3 = across.indexOf('data-number="3"');
  assert.ok(i1 >= 0 && i1 < i2 && i2 < i3, '1 before 2 before 3');

  const down = renderClues(cluesPuzzle(), Direction.DOWN);
  const d1 = down.indexOf('data-number="1"');
  const d4 = down.indexOf('data-number="4"');
  const d5 = down.indexOf('data-number="5"');
  assert.ok(d1 >= 0 && d1 < d4 && d4 < d5, '1 before 4 before 5');
});

test('renderClues: renders answer length in a cw-len span', () => {
  const across = renderClues(cluesPuzzle(), Direction.ACROSS);
  assert.ok(across.includes('<span class="cw-len">(3)</span>')); // CAT
  assert.ok(across.includes('<span class="cw-len">(4)</span>')); // AUTO
  const down = renderClues(cluesPuzzle(), Direction.DOWN);
  assert.ok(down.includes('<span class="cw-len">(7)</span>')); // TOOLBOX
});

test('renderClues: a full across list matches the contract exactly', () => {
  const expected =
    '<li value="1" data-number="1" data-direction="0">feline <span class="cw-len">(3)</span></li>' +
    '<li value="2" data-number="2" data-direction="0">vehicle <span class="cw-len">(4)</span></li>' +
    '<li value="3" data-number="3" data-direction="0">star <span class="cw-len">(3)</span></li>';
  assert.equal(renderClues(cluesPuzzle(), Direction.ACROSS), expected);
});

test('renderClues: clue text is HTML-escaped', () => {
  const across = renderClues(fixturePuzzle(), Direction.ACROSS);
  assert.ok(across.includes('Feline &lt;b&gt;cute&lt;/b&gt; &amp; &quot;purring&quot;'));
  assert.ok(!across.includes('<b>'));
});

test('renderClues: an empty clue falls back to "(no clue)"', () => {
  const down = renderClues(fixturePuzzle(), Direction.DOWN);
  assert.ok(down.includes('<li value="1" data-number="1" data-direction="1">(no clue) <span class="cw-len">(3)</span></li>'));
});

test('renderClues: direction with no placements, and empty puzzle, -> ""', () => {
  // The fixture has one ACROSS and one DOWN placement, nothing for a 5-wide
  // fixture that lists none:
  const none = { width: 2, height: 2, grid: [], numbers: [], placements: [], unplaced: [] };
  assert.equal(renderClues(none, Direction.ACROSS), '');
  assert.equal(renderClues(emptyPuzzle, Direction.DOWN), '');
});
