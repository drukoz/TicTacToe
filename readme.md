# Tic-Tac-Toe

A static web page where you play **X** against a computer opponent (**O**).

- **3x3** board — 3 in a row wins. The CPU plays a perfect minimax game: it can
  never lose, so the best you can do is a draw.
- **5x5** board — 4 in a row wins. The CPU uses a depth-limited alpha-beta
  search and plays sharply, but it can be beaten.

Score (wins / losses / draws) is kept per mode for the page session — nothing
is stored on disk.

## Run it

The page uses native ES modules, which browsers refuse to load from `file://`,
so serve the folder over HTTP:

```sh
npx serve .
```

or with Python:

```sh
python3 -m http.server
```

then open <http://localhost:8000>. No build step, no dependencies.

## How to play

- Pick a board size with the **3x3** / **5x5** buttons (this starts a new game).
- Choose who opens with **You** / **CPU**; **New game** restarts the current mode.
- Click a cell, or move focus with `Tab` / arrow keys and press `Enter` /
  `Space`. Cells announce themselves to screen readers, e.g.
  "Row 1, column 2, empty".
- Clicks are ignored while the CPU is thinking and after the game ends.
- The winning line is highlighted when the game is over.

## Test

```sh
npm test
```

runs the Node test runner over the game-logic and CPU suites in `tests/`.

## Layout

| Path          | Role                                            |
| ------------- | ----------------------------------------------- |
| `index.html`  | page skeleton: controls, status, board, score    |
| `styles.css`  | layout, theming, responsive board, focus styles  |
| `src/game.js` | rules, status, CPU opponent (pure module, no DOM)|
| `src/ui.js`   | DOM rendering and the click / CPU game loop      |
