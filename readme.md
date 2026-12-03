# Snake

A tiny Snake game that runs in the browser: steer the snake around a 20 × 20
board, eat the food to grow and score, and stay clear of the walls and of your
own tail. The game rules live in [snake.js](snake.js) as a pure, DOM-free ES
module; [main.js](main.js) only draws the board on a `<canvas>` and wires up the
controls, and [style.css](style.css) keeps the layout centred and responsive.

## Controls

| Action | Keyboard | On screen |
| --- | --- | --- |
| Steer | Arrow keys or `W` / `A` / `S` / `D` | The ▲ ◀ ▼ ▶ d-pad buttons |
| Start / restart | `Space` or `Enter` (when not playing) | **Start** button |
| Pause / resume | `Space` (while playing) | — |
| Speed | — | **Speed** selector: Slow (180 ms), Normal (120 ms), Fast (80 ms) |

Reversing straight back into yourself (a 180° turn) is ignored. Your best score
is kept in `localStorage` under the key `snake.best` and survives a reload. The
game pauses automatically when the tab is hidden. Filling the whole board wins
the game.

## Run it locally

ES modules are blocked on the `file://` protocol, so serve the folder over HTTP:

```sh
python3 -m http.server 8000   # or: npx serve .
```

Then open <http://localhost:8000> and press **Space** (or click **Start**).

## Run the tests

```sh
npm test        # runs node --test tests/*.test.js
```

## Files

- `index.html` — page shell: canvas, score/best, status overlay, start, speed, d-pad
- `style.css` — responsive layout (usable from 320 px wide up to desktop)
- `main.js` — the game loop, rendering, keyboard/touch input, best score
- `snake.js` — game rules (`createGame`, `changeDirection`, `step`, `Direction`, `Status`)
- `tests/snake.test.js` — unit tests for the rules module
