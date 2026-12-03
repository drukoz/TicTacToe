/**
 * view.js — a pure, DOM-free renderer that turns a crossword Puzzle (from
 * crossword.js) into HTML strings: the grid and the two clue lists.
 *
 * Plain data in, plain string out: no DOM, no window, no dependencies beyond
 * the Direction / Mark constants of crossword.js. Every piece of user-supplied
 * text (clues, player letters) is escaped before it reaches the markup.
 */

import { Direction, Mark } from './crossword.js';

/** Characters that must not appear raw in HTML text or attribute values. */
const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Escape the five HTML-significant characters. A single pass over the string
 * so `&` never double-escapes the entities it introduces.
 *
 * @param {unknown} text
 * @returns {string}
 */
export function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

/* -------------------------------------------------------------------------- */
/* Grid                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Render the grid as one row-major run of cells.
 *
 * @param {object} puzzle puzzle from generateCrossword()
 * @param {string[][]} [letters] player's letters, same shape as puzzle.grid,
 *   '' for an empty cell
 * @param {number[][]} [marks] optional Mark values for the same cells
 * @returns {string} the grid markup, '' for an empty (0-wide) puzzle
 */
export function renderGrid(puzzle, letters, marks) {
  const p = puzzle || {};
  const width = Number.isFinite(p.width) ? p.width : 0;
  const height = Number.isFinite(p.height) ? p.height : 0;
  if (width <= 0 || height <= 0) return '';

  const grid = Array.isArray(p.grid) ? p.grid : [];
  const numbers = Array.isArray(p.numbers) ? p.numbers : [];
  const letterRows = Array.isArray(letters) ? letters : [];
  const markRows = Array.isArray(marks) ? marks : [];

  const cells = [];
  for (let y = 0; y < height; y++) {
    const gridRow = Array.isArray(grid[y]) ? grid[y] : [];
    const numRow = Array.isArray(numbers[y]) ? numbers[y] : [];
    const letterRow = Array.isArray(letterRows[y]) ? letterRows[y] : [];
    const markRow = Array.isArray(markRows[y]) ? markRows[y] : [];

    for (let x = 0; x < width; x++) {
      const solution = x < gridRow.length ? gridRow[x] : null;

      // A cell is playable only where the solution holds a letter.
      if (typeof solution !== 'string') {
        cells.push('<div class="cw-cell cw-block" aria-hidden="true"></div>');
        continue;
      }

      const num = numRow[x];
      const numSpan = num > 0 ? `<span class="cw-num">${num}</span>` : '';

      const mark = markRow[x];
      let cls = 'cw-cell';
      if (mark === Mark.CORRECT) cls += ' is-correct';
      else if (mark === Mark.WRONG) cls += ' is-wrong';

      const value = escapeHtml(String(letterRow[x] ?? ''));
      const input =
        '<input class="cw-input"' +
        ` data-x="${x}" data-y="${y}"` +
        ' maxlength="1" autocomplete="off" spellcheck="false"' +
        ` aria-label="Row ${y + 1}, column ${x + 1}"` +
        ` value="${value}">`;

      cells.push(`<div class="${cls}">${numSpan}${input}</div>`);
    }
  }

  const open =
    `<div class="cw-grid" style="--cols:${width};--rows:${height}"` +
    ` role="grid" aria-label="Crossword, ${width} by ${height}">`;
  return open + cells.join('') + '</div>';
}

/* -------------------------------------------------------------------------- */
/* Clues                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Render the clue list for one direction, ordered by clue number.
 *
 * @param {object} puzzle puzzle from generateCrossword()
 * @param {number} direction a Direction value (ACROSS or DOWN)
 * @returns {string} the concatenated <li> items, '' when there are none
 */
export function renderClues(puzzle, direction) {
  if (direction !== Direction.ACROSS && direction !== Direction.DOWN) return '';

  const placements =
    puzzle && Array.isArray(puzzle.placements) ? puzzle.placements : [];

  const rows = placements
    .filter((pl) => pl && pl.direction === direction)
    .slice()
    .sort((a, b) => (a.number || 0) - (b.number || 0));

  const items = [];
  for (const pl of rows) {
    const number = pl.number;
    const clue = typeof pl.clue === 'string' ? pl.clue : '';
    const clueText = clue === '' ? '(no clue)' : escapeHtml(clue);
    const len = typeof pl.answer === 'string' ? pl.answer.length : 0;

    items.push(
      `<li value="${number}" data-number="${number}" data-direction="${direction}">` +
        `${clueText} <span class="cw-len">(${len})</span></li>`,
    );
  }
  return items.join('');
}
