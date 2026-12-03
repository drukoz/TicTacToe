import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  Direction,
  Mark,
  normalizeAnswer,
  parseWordList,
  generateCrossword,
  checkLetters,
} from '../crossword.js';

/* --------------------------------- helpers -------------------------------- */

/** Deterministic rng (mulberry32) so every test run sees the same puzzles. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORD_LIST = [
  'TRAIN: on the tracks',
  'STATION: where trains stop',
  'RAILWAY: the lines',
  'TRAVEL: go far',
  'TICKET: you buy it first',
  'JOURNEY: the trip itself',
  'PASSENGER: not the driver',
].join('\n');

/** A hand-made puzzle: CAT with an R below the A. */
function tinyPuzzle() {
  return {
    width: 3,
    height: 2,
    grid: [
      ['C', 'A', 'T'],
      [null, 'R', null],
    ],
    numbers: [
      [1, 0, 0],
      [0, 0, 0],
    ],
    placements: [
      { number: 1, answer: 'CAT', clue: 'feline', x: 0, y: 0, direction: Direction.ACROSS },
      { number: 2, answer: 'AR', clue: 'letter pair', x: 1, y: 0, direction: Direction.DOWN },
    ],
    unplaced: [],
  };
}

/** Every maximal horizontal (dir=ACROSS) / vertical (dir=DOWN) run of letters. */
function letterRuns(puzzle, direction) {
  const runs = [];
  const scan = (line, x0, y0, vertical) => {
    let i = 0;
    while (i < line.length) {
      if (line[i] === null) {
        i += 1;
        continue;
      }
      let j = i;
      while (j < line.length && line[j] !== null) j += 1;
      if (j - i >= 2) {
        runs.push({
          x: vertical ? x0 : x0 + i,
          y: vertical ? y0 + i : y0,
          text: line.slice(i, j).join(''),
        });
      }
      i = j + 1;
    }
  };
  if (direction === Direction.ACROSS) {
    for (let y = 0; y < puzzle.height; y++) scan(puzzle.grid[y], 0, y, false);
  } else {
    for (let x = 0; x < puzzle.width; x++) {
      const column = [];
      for (let y = 0; y < puzzle.height; y++) column.push(puzzle.grid[y][x]);
      scan(column, x, 0, true);
    }
  }
  return runs;
}

/** Row-major numbering recomputed from the placements alone. */
function expectedNumbers(puzzle) {
  const starts = new Map();
  for (const p of puzzle.placements) {
    const cell = p.x + ',' + p.y;
    const entry = starts.get(cell) ?? { across: false, down: false, number: 0 };
    if (p.direction === Direction.ACROSS) entry.across = true;
    else entry.down = true;
    starts.set(cell, entry);
  }
  const numbers = [];
  for (let y = 0; y < puzzle.height; y++) numbers.push(new Array(puzzle.width).fill(0));
  let next = 0;
  const byCell = new Map();
  for (let y = 0; y < puzzle.height; y++) {
    for (let x = 0; x < puzzle.width; x++) {
      const entry = starts.get(x + ',' + y);
      if (!entry) continue;
      next += 1;
      numbers[y][x] = next;
      entry.number = next;
      byCell.set(x + ',' + y, next);
    }
  }
  const perPlacement = puzzle.placements.map(
    (p) => byCell.get(p.x + ',' + p.y) ?? 0,
  );
  return { numbers, perPlacement };
}

function lettersOfSolution(puzzle, blank = '') {
  return puzzle.grid.map((row) => row.map((cell) => cell ?? blank));
}

/** "x,y" -> index of that cell inside the placement's answer. */
function answerCells(placement) {
  const dx = placement.direction === Direction.ACROSS ? 1 : 0;
  const dy = placement.direction === Direction.DOWN ? 1 : 0;
  const cells = new Map();
  for (let i = 0; i < placement.answer.length; i++) {
    cells.set(placement.x + i * dx + ',' + (placement.y + i * dy), i);
  }
  return cells;
}

/* --------------------------------- exports -------------------------------- */

test('the module exports exactly the contracted names', async () => {
  const modulePath = fileURLToPath(new URL('../crossword.js', import.meta.url));
  const source = readFileSync(modulePath, 'utf8');
  const names = Object.keys(await import('../crossword.js')).sort();
  assert.deepEqual(names, [
    'Direction',
    'Mark',
    'checkLetters',
    'generateCrossword',
    'normalizeAnswer',
    'parseWordList',
  ]);
  // Pure module: with comments stripped, no browser globals and no imports.
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|\s)\/\/[^\n]*/g, ' ');
  for (const banned of [
    'document',
    'window',
    'localStorage',
    'navigator',
    'globalThis',
    'require(',
  ]) {
    assert.equal(code.includes(banned), false, `crossword.js must not use ${banned}`);
  }
  assert.equal(/(^|\n)\s*import\s+/.test(code), false, 'crossword.js must have no imports');
});

test('Direction and Mark are frozen with the contracted values', () => {
  assert.deepEqual({ ...Direction }, { ACROSS: 0, DOWN: 1 });
  assert.deepEqual({ ...Mark }, { NONE: 0, CORRECT: 1, WRONG: 2 });
  assert.ok(Object.isFrozen(Direction));
  assert.ok(Object.isFrozen(Mark));
});

/* ----------------------------- normalizeAnswer ---------------------------- */

test('normalizeAnswer uppercases, drops accents, spaces, digits and punctuation', () => {
  assert.equal(normalizeAnswer('café'), 'CAFE');
  assert.equal(normalizeAnswer('  Nàïve  '), 'NAIVE');
  assert.equal(normalizeAnswer('hello, world!'), 'HELLOWORLD');
  assert.equal(normalizeAnswer('Ünïcodé 123'), 'UNICODE');
  assert.equal(normalizeAnswer('a-b_c.d'), 'ABCD');
  assert.equal(normalizeAnswer(''), '');
  assert.equal(normalizeAnswer('12345 !?'), '');
  assert.equal(normalizeAnswer(null), '');
  assert.equal(normalizeAnswer(undefined), '');
  assert.equal(normalizeAnswer(7), '');
});

/* ------------------------------ parseWordList ----------------------------- */

test('parseWordList reads one entry per non-empty line, splitting on the first colon', () => {
  const text = [
    'CRAN: a big red fruit',
    'line without a colon',
    '  APPLE  :   red fruit  ',
    'A: too short',
    'apple: a duplicate answer',
    'x2y: stripped answer',
    '',
    '   ',
    'KETTLE: boils: at 100°C',
    'Café: coffee house',
  ].join('\n');
  assert.deepEqual(parseWordList(text), [
    { answer: 'CRAN', clue: 'a big red fruit' },
    { answer: 'LINEWITHOUTACOLON', clue: '' },
    { answer: 'APPLE', clue: 'red fruit' },
    { answer: 'XY', clue: 'stripped answer' },
    { answer: 'KETTLE', clue: 'boils: at 100°C' },
    { answer: 'CAFE', clue: 'coffee house' },
  ]);
  assert.deepEqual(parseWordList(''), []);
  assert.deepEqual(parseWordList(null), []);
  assert.deepEqual(parseWordList('\n \n\t\n'), []);
});

test('parseWordList normalises line endings the same way', () => {
  const crlf = parseWordList('TRAIN: a\r\nRAIL: b\r\n');
  assert.deepEqual(crlf, [
    { answer: 'TRAIN', clue: 'a' },
    { answer: 'RAIL', clue: 'b' },
  ]);
});

/* --------------------------- generateCrossword ---------------------------- */

test('an empty entry list yields the empty puzzle', () => {
  assert.deepEqual(generateCrossword([]), {
    width: 0,
    height: 0,
    grid: [],
    numbers: [],
    placements: [],
    unplaced: [],
  });
});

test('a single word becomes one across answer', () => {
  const puzzle = generateCrossword([{ answer: 'CAT', clue: 'feline' }], {
    rng: mulberry32(1),
  });
  assert.equal(puzzle.width, 3);
  assert.equal(puzzle.height, 1);
  assert.deepEqual(puzzle.grid, [['C', 'A', 'T']]);
  assert.deepEqual(puzzle.numbers, [[1, 0, 0]]);
  assert.deepEqual(puzzle.placements, [
    { number: 1, answer: 'CAT', clue: 'feline', x: 0, y: 0, direction: Direction.ACROSS },
  ]);
  assert.deepEqual(puzzle.unplaced, []);
});

test('a 7 word list places every word', () => {
  const entries = parseWordList(WORD_LIST);
  assert.equal(entries.length, 7);
  const puzzle = generateCrossword(entries, { rng: mulberry32(3) });
  assert.equal(puzzle.unplaced.length, 0);
  assert.equal(puzzle.placements.length, 7);
  assert.deepEqual(
    puzzle.placements.map((p) => p.answer).sort(),
    entries.map((e) => e.answer).sort(),
  );
});

test('the crossing search pairs every placed cell with every answer index', () => {
  // Degenerate rng: every attempt shuffles identically, so the greedy build is
  // fully determined and the crossing search is exercised head-on.
  const build = (list) =>
    generateCrossword(list, { maxSize: 15, attempts: 30, rng: () => 0.5 });

  // CAT + AR share the 'A' at index 1 of CAT and index 0 of AR: the offsets do
  // not line up, so this only interlocks if placed cells are paired with every
  // index of the new answer.
  const catAr = build([
    { answer: 'CAT', clue: 'Feline' },
    { answer: 'AR', clue: 'Letter pair' },
  ]);
  assert.deepEqual(catAr.unplaced, []);
  assert.deepEqual(catAr.grid, [
    ['C', 'A', 'T'],
    [null, 'R', null],
  ]);
  assert.deepEqual(
    catAr.placements.map((p) => [p.answer, p.x, p.y, p.direction]),
    [
      ['CAT', 0, 0, Direction.ACROSS],
      ['AR', 1, 0, Direction.DOWN],
    ],
  );

  // CAT + ACE share 'A' (index 1 vs 0) and 'C' (index 0 vs 2): both misaligned.
  const catAce = build([
    { answer: 'CAT', clue: 'Feline' },
    { answer: 'ACE', clue: 'One' },
  ]);
  assert.deepEqual(catAce.unplaced, []);
  assert.equal(catAce.placements.length, 2);
  assert.ok(catAce.width <= 15 && catAce.height <= 15);

  // The case that always worked: the shared 'A' sits at index 1 of both words.
  const catTar = build([
    { answer: 'CAT', clue: 'Feline' },
    { answer: 'TAR', clue: 'Sticky' },
  ]);
  assert.deepEqual(catTar.unplaced, []);
  assert.equal(catTar.placements.length, 2);

  for (const puzzle of [catAr, catAce, catTar]) {
    const [first, second] = puzzle.placements;
    const cellsFirst = answerCells(first);
    const cellsSecond = answerCells(second);
    const shared = [...cellsFirst.keys()].filter((cell) => cellsSecond.has(cell));
    assert.ok(shared.length >= 1, `${first.answer} and ${second.answer} must cross`);
    for (const cell of shared) {
      const [x, y] = cell.split(',').map(Number);
      assert.equal(puzzle.grid[y][x], first.answer[cellsFirst.get(cell)]);
      assert.equal(puzzle.grid[y][x], second.answer[cellsSecond.get(cell)]);
    }
  }
});

test('realistic word lists interlock with every word placed', () => {
  const lists = [
    [
      'PROGRAMMING: writing code',
      'PUZZLE: this is one',
      'SOLVER: works it out',
      'GRID: squares to fill',
      'MATRIX: number table',
      'ZEBRA: striped runner',
      'ORB: glowing sphere',
      'BRAIN: thinks it through',
    ].join('\n'),
    [
      'REFRIGERATOR: keeps food cold',
      'KNIFE: cuts things',
      'KETTLE: boils water',
      'SPOON: for soup',
      'FORK: for pasta',
      'PLATE: dinner sits on it',
      'BLENDER: makes smoothies',
    ].join('\n'),
    [
      'ELEPHANT: big ears',
      'GIRAFFE: long neck',
      'ZEBRA: striped runner',
      'LION: king of beasts',
      'TIGER: striped cat',
      'MONKEY: swings in trees',
    ].join('\n'),
    WORD_LIST,
  ];
  for (const text of lists) {
    const entries = parseWordList(text);
    for (let seed = 1; seed <= 5; seed++) {
      const puzzle = generateCrossword(entries, {
        maxSize: 15,
        attempts: 30,
        rng: mulberry32(seed),
      });
      assert.deepEqual(puzzle.unplaced, [], `${entries[0].answer} seed ${seed}`);
      assert.equal(puzzle.placements.length, entries.length);
      assert.ok(puzzle.width <= 15 && puzzle.height <= 15);
      // The classic layout rules still hold for every one of them.
      for (const direction of [Direction.ACROSS, Direction.DOWN]) {
        const runs = letterRuns(puzzle, direction);
        const answers = puzzle.placements
          .filter((p) => p.direction === direction)
          .map((p) => `${p.x},${p.y}|${p.answer}`)
          .sort();
        assert.deepEqual(
          runs.map((r) => `${r.x},${r.y}|${r.text}`).sort(),
          answers,
          `seed ${seed}: ${direction === 0 ? 'across' : 'down'} runs`,
        );
      }
      const { numbers } = expectedNumbers(puzzle);
      assert.deepEqual(puzzle.numbers, numbers);
    }
  }
});

test('a 30 word list fills a large grid', () => {
  const bank =
    'TRAIN STATION RAILWAY TRAVEL TICKET JOURNEY PASSENGER PYTHON GARDEN RIVER BRIDGE SAILOR LIGHT TOWERS ORANGE BANANA CHERRY GRAPE MELON LEMON PEAR HOUSE MOUSE GOAT FISH FOREST BRANCH CHESS CHECK KING'.split(
      ' ',
    );
  const entries = parseWordList(bank.map((word) => `${word}: clue`).join('\n'));
  assert.equal(entries.length, 30);
  for (let seed = 1; seed <= 4; seed++) {
    const puzzle = generateCrossword(entries, {
      maxSize: 21,
      attempts: 30,
      rng: mulberry32(seed),
    });
    assert.ok(
      puzzle.placements.length >= 25,
      `seed ${seed}: placed ${puzzle.placements.length} of ${entries.length}`,
    );
    assert.ok(puzzle.width <= 21 && puzzle.height <= 21);
    assert.equal(puzzle.placements.length + puzzle.unplaced.length, entries.length);
  }
});

test('placements reproduce the grid letters exactly and cover it fully', () => {
  const puzzle = generateCrossword(parseWordList(WORD_LIST), { rng: mulberry32(3) });
  const covered = new Set();
  for (const p of puzzle.placements) {
    const dx = p.direction === Direction.ACROSS ? 1 : 0;
    const dy = p.direction === Direction.DOWN ? 1 : 0;
    for (let i = 0; i < p.answer.length; i++) {
      const x = p.x + i * dx;
      const y = p.y + i * dy;
      assert.ok(x >= 0 && x < puzzle.width && y >= 0 && y < puzzle.height);
      assert.equal(puzzle.grid[y][x], p.answer[i], `${p.answer} cell ${i}`);
      covered.add(x + ',' + y);
    }
  }
  let letterCells = 0;
  for (let y = 0; y < puzzle.height; y++) {
    for (let x = 0; x < puzzle.width; x++) {
      if (puzzle.grid[y][x] === null) continue;
      letterCells += 1;
      assert.ok(covered.has(x + ',' + y), `cell ${x},${y} is not part of any answer`);
    }
  }
  assert.ok(letterCells > 0);
});

test('every answer crosses another one and the letters form one component', () => {
  const puzzle = generateCrossword(parseWordList(WORD_LIST), { rng: mulberry32(3) });
  const cells = new Map();
  for (const p of puzzle.placements) {
    const dx = p.direction === Direction.ACROSS ? 1 : 0;
    const dy = p.direction === Direction.DOWN ? 1 : 0;
    const mine = new Set();
    for (let i = 0; i < p.answer.length; i++) mine.add(p.x + i * dx + ',' + (p.y + i * dy));
    cells.set(p.answer + p.x + p.y, mine);
  }
  for (const [name, mine] of cells) {
    let crossings = 0;
    for (const [other, theirs] of cells) {
      if (other === name) continue;
      for (const cell of mine) if (theirs.has(cell)) crossings += 1;
    }
    assert.ok(crossings >= 1, `${name} crosses no other answer`);
  }

  // 4-neighbour flood fill over the letter cells.
  const letterCells = new Set();
  for (let y = 0; y < puzzle.height; y++) {
    for (let x = 0; x < puzzle.width; x++) {
      if (puzzle.grid[y][x] !== null) letterCells.add(x + ',' + y);
    }
  }
  const start = [...letterCells][0];
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length > 0) {
    const [x, y] = queue.shift().split(',').map(Number);
    for (const [nx, ny] of [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ]) {
      const cell = nx + ',' + ny;
      if (!letterCells.has(cell) || seen.has(cell)) continue;
      seen.add(cell);
      queue.push(cell);
    }
  }
  assert.equal(seen.size, letterCells.size, 'letters are not one connected component');
});

test('no two letters touch unless they belong to the same answer', () => {
  const puzzle = generateCrossword(parseWordList(WORD_LIST), { rng: mulberry32(3) });
  for (const direction of [Direction.ACROSS, Direction.DOWN]) {
    // Every maximal run of >= 2 letters is exactly one placement, and every
    // placement shows up as exactly one run.
    const runs = letterRuns(puzzle, direction);
    const answers = puzzle.placements
      .filter((p) => p.direction === direction)
      .map((p) => `${p.x},${p.y}|${p.answer}`);
    assert.deepEqual(runs.map((r) => `${r.x},${r.y}|${r.text}`).sort(), answers.sort());
  }
});

test('the grid is numbered row-major and the numbers match the placements', () => {
  const puzzle = generateCrossword(parseWordList(WORD_LIST), { rng: mulberry32(5) });
  const { numbers, perPlacement } = expectedNumbers(puzzle);
  assert.deepEqual(puzzle.numbers, numbers);
  assert.deepEqual(
    puzzle.placements.map((p) => p.number),
    perPlacement,
  );
  const sorted = puzzle.placements.map((p) => [p.direction, p.number]);
  const expectedSorted = sorted.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  assert.deepEqual(sorted, expectedSorted, 'placements are direction-then-number ordered');
  const max = Math.max(...puzzle.placements.map((p) => p.number));
  assert.equal(max, numbers.flat().filter((n) => n > 0).length);
});

test('the layout never exceeds maxSize', () => {
  const entries = parseWordList(WORD_LIST);
  for (const maxSize of [6, 8, 10, 15]) {
    for (let seed = 1; seed <= 12; seed++) {
      const puzzle = generateCrossword(entries, { maxSize, rng: mulberry32(seed) });
      assert.ok(puzzle.width <= maxSize, `width ${puzzle.width} > ${maxSize}`);
      assert.ok(puzzle.height <= maxSize, `height ${puzzle.height} > ${maxSize}`);
      assert.equal(puzzle.grid.length, puzzle.height);
      assert.equal(puzzle.numbers.length, puzzle.height);
      for (const row of puzzle.grid) assert.equal(row.length, puzzle.width);
      for (const row of puzzle.numbers) assert.equal(row.length, puzzle.width);
    }
  }
});

test('an answer sharing no letters with the rest ends up in unplaced', () => {
  const entries = [
    ...parseWordList(WORD_LIST),
    { answer: 'MQZFX', clue: 'no shared letters' },
  ];
  const puzzle = generateCrossword(entries, { rng: mulberry32(3) });
  assert.ok(puzzle.unplaced.includes('MQZFX'), 'MQZFX cannot be placed');
  assert.equal(
    puzzle.placements.some((p) => p.answer === 'MQZFX'),
    false,
  );
  assert.equal(puzzle.placements.length + puzzle.unplaced.length, entries.length);
  // unplaced keeps input order and holds exactly the answers not on the grid.
  assert.deepEqual(
    puzzle.unplaced,
    entries
      .map((e) => e.answer)
      .filter((answer) => !puzzle.placements.some((p) => p.answer === answer)),
  );
  for (const row of puzzle.grid) {
    for (const cell of row) {
      if (cell === null) continue;
      assert.ok(!'MQZFX'.includes(cell), `stray ${cell} in the grid`);
    }
  }
});

test('the same seed produces the identical puzzle, a fresh rng stream is consumed per run', () => {
  const entries = parseWordList(WORD_LIST);
  const first = generateCrossword(entries, { rng: mulberry32(11) });
  const second = generateCrossword(entries, { rng: mulberry32(11) });
  assert.deepEqual(first, second);
  // A shared rng stream (not reseeded) makes the second call differ, proving
  // the generator only uses the rng it is handed.
  const shared = mulberry32(11);
  const a = generateCrossword(entries, { rng: shared });
  const b = generateCrossword(entries, { rng: shared });
  assert.deepEqual(a, first);
  assert.notDeepEqual(b, a);
});

test('the invariants hold for every seed and grid size', () => {
  const entries = parseWordList(WORD_LIST);
  for (const maxSize of [10, 15]) {
    for (let seed = 1; seed <= 15; seed++) {
      const puzzle = generateCrossword(entries, { maxSize, rng: mulberry32(seed) });
      assert.ok(puzzle.width <= maxSize && puzzle.height <= maxSize);
      // Grid letters come from the placements, and every run is one answer.
      for (const direction of [Direction.ACROSS, Direction.DOWN]) {
        const runs = letterRuns(puzzle, direction);
        const answers = puzzle.placements
          .filter((p) => p.direction === direction)
          .map((p) => `${p.x},${p.y}|${p.answer}`);
        assert.deepEqual(
          runs.map((r) => `${r.x},${r.y}|${r.text}`).sort(),
          answers.sort(),
          `seed ${seed} maxSize ${maxSize} ${direction === 0 ? 'across' : 'down'} runs`,
        );
      }
      const { numbers } = expectedNumbers(puzzle);
      assert.deepEqual(puzzle.numbers, numbers);
      assert.deepEqual(
        puzzle.unplaced,
        entries
          .map((e) => e.answer)
          .filter(
            (answer) => !puzzle.placements.some((p) => p.answer === answer),
          ),
      );
    }
  }
});

/* ------------------------------ checkLetters ------------------------------ */

test('checkLetters reports an empty answer sheet', () => {
  const puzzle = tinyPuzzle();
  const result = checkLetters(puzzle, [
    ['', '', ''],
    ['', '', ''],
  ]);
  assert.deepEqual(result, {
    marks: [
      [Mark.NONE, Mark.NONE, Mark.NONE],
      [Mark.NONE, Mark.NONE, Mark.NONE],
    ],
    correct: 0,
    wrong: 0,
    empty: 4,
    solved: false,
  });
});

test('checkLetters grades a partly wrong sheet, case-insensitively', () => {
  const puzzle = tinyPuzzle();
  const result = checkLetters(puzzle, [
    ['c', '', 'x'],
    ['', 'R', ''],
  ]);
  assert.deepEqual(result.marks, [
    [Mark.CORRECT, Mark.NONE, Mark.WRONG],
    [Mark.NONE, Mark.CORRECT, Mark.NONE],
  ]);
  assert.equal(result.correct, 2);
  assert.equal(result.wrong, 1);
  assert.equal(result.empty, 1);
  assert.equal(result.solved, false);
});

test('checkLetters solves a correct sheet', () => {
  const puzzle = tinyPuzzle();
  const result = checkLetters(puzzle, [
    ['C', 'A', 'T'],
    ['', 'R', ''],
  ]);
  assert.equal(result.correct, 4);
  assert.equal(result.wrong, 0);
  assert.equal(result.empty, 0);
  assert.equal(result.solved, true);
});

test('checkLetters on a generated puzzle: filled grid solves, one typo does not', () => {
  const puzzle = generateCrossword(parseWordList(WORD_LIST), { rng: mulberry32(3) });
  const letters = lettersOfSolution(puzzle);
  const total = letters.reduce(
    (sum, row) => sum + row.filter((c) => c !== '').length,
    0,
  );
  const perfect = checkLetters(puzzle, letters);
  assert.deepEqual(perfect, {
    marks: puzzle.grid.map((row) => row.map((c) => (c === null ? Mark.NONE : Mark.CORRECT))),
    correct: total,
    wrong: 0,
    empty: 0,
    solved: true,
  });

  const letterCells = [];
  for (let y = 0; y < puzzle.height; y++) {
    for (let x = 0; x < puzzle.width; x++) {
      if (puzzle.grid[y][x] !== null) letterCells.push({ x, y });
    }
  }
  assert.ok(letterCells.length >= 2);

  const [first, second] = letterCells;
  letters[first.y][first.x] = puzzle.grid[first.y][first.x] === 'Z' ? 'Y' : 'Z';
  letters[second.y][second.x] = '';
  const typos = checkLetters(puzzle, letters);
  assert.equal(typos.solved, false);
  assert.equal(typos.wrong, 1);
  assert.equal(typos.empty, 1);
  assert.equal(typos.correct, total - 2);
  assert.equal(typos.correct + typos.wrong + typos.empty, total);
});

test('checkLetters never says solved for a puzzle without letter cells', () => {
  const result = checkLetters(
    { width: 1, height: 1, grid: [[null]], numbers: [[0]], placements: [], unplaced: [] },
    [['']],
  );
  assert.deepEqual(result, { marks: [[Mark.NONE]], correct: 0, wrong: 0, empty: 0, solved: false });
  // Missing rows/cells in the sheet count as empty.
  const partial = checkLetters(tinyPuzzle(), [['c']]);
  assert.equal(partial.correct, 1);
  assert.equal(partial.empty, 3);
  assert.equal(partial.solved, false);
});
