# Crossword Generator

A tiny crossword generator that runs in the browser: enter a list of words with
clues, choose a grid size, generate a crossword, type answers, and check the
grid. The crossword rules live in [crossword.js](crossword.js) as a pure,
DOM-free ES module; [view.js](view.js) renders the grid and clues as HTML
strings; [main.js](main.js) wires the page controls to those modules; and
[style.css](style.css) keeps the layout centred and responsive.

## Word format

Each non-empty line in the **Words** textarea is one entry:

```text
ANSWER: clue text
```

The part before the first `:` is the answer; the part after it is the clue.
Answers are upper-cased, accents are reduced to plain letters, and non-letter
characters are removed. At least two valid entries are needed to make a puzzle.

## Controls

| Control | What it does |
| --- | --- |
| **Words** textarea | One crossword entry per line, using `answer: clue` |
| **Size** | Grid size: 11 Small, 15 Medium, or 21 Large |
| **Generate** | Builds a new crossword from the current word list |
| **Check** | Grades the typed letters and colour-codes the grid |
| **Reveal** | Fills every playable cell with the solution letter |
| **Clear** | Empties all answer cells and removes check marks |

Type a letter in a grid cell to fill it and move to the next cell. Click a cell
to select it; click the same cell again to switch between Across and Down. Arrow
keys move between cells, and Backspace on an empty cell moves backward.

## Run it locally

ES modules are blocked on the `file://` protocol, so the folder must be served
over HTTP (the page says so in plain text if you open it from disk):

```sh
npm start                     # node serve.mjs, no dependencies, port 8000
npm run serve                 # python3 -m http.server 8000
npx serve .                   # any other static server works too

node serve.mjs 3000           # another port
```

Then open <http://localhost:8000>, edit the word list if you like, and press
**Generate**.

## Run the tests

```sh
npm test                      # runs node --test tests/*.test.js
```

- `tests/crossword.test.js` — the rules module: parsing, generation, checking
- `tests/view.test.js` — the pure HTML renderer: grid, clues, escaping
- `tests/page.test.js` — the page: markup contract (ids, size options,
  stylesheet, file:// warning, readme, package, naming) plus the behaviour of
  `main.js` driven through a small DOM stub (`tests/dom-stub.js`)
- `tests/serve.test.js` — `serve.mjs` answers over HTTP with the MIME types the
  browser needs for ES modules, and refuses paths outside the project folder

No dependencies: Node's built-in test runner and a hand-written DOM stub.

## Debug hook

`window.crossword` in the browser console exposes the live puzzle and controls,
which is handy when inspecting the page (and is what `tests/page.test.js` uses):

```js
window.crossword.puzzle;        // width, height, grid, numbers, placements, unplaced
window.crossword.letters;       // player letters, same shape as the grid
window.crossword.marks;         // check marks from the last Check
window.crossword.generate('ONE: One\nTWO: Two');
window.crossword.setLetter(3, 2, 'A');
window.crossword.check();
window.crossword.reveal();
window.crossword.clear();
```

## Files

- `index.html` — page shell: word list, size, buttons, status, grid, clues
- `serve.mjs` — zero-dependency static server used by `npm start`
- `style.css` — responsive layout (usable from 320 px wide up to desktop)
- `main.js` — browser wiring: events, status, rendering, `window.crossword`
- `crossword.js` — crossword rules (`Direction`, `Mark`, `parseWordList`,
  `generateCrossword`, `checkLetters`)
- `view.js` — pure renderer (`renderGrid`, `renderClues`, `escapeHtml`)
- `tests/` — unit tests for the rules, renderer, page, and server
