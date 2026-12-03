# Snake

A tiny Snake game that runs in the browser: steer the snake around a 20 × 20
board, eat the food to grow and score, and stay clear of the walls and of your
own tail. The game rules live in [snake.js](snake.js) as a pure, DOM-free ES
module, and the snake-skin rules (colour and name) in [skin.js](skin.js), just
as pure; [main.js](main.js) only draws the board on a `<canvas>` and wires up the
controls, and [style.css](style.css) keeps the layout centred and responsive.

## Controls

| Action | Keyboard | On screen |
| --- | --- | --- |
| Steer | Arrow keys or `W` / `A` / `S` / `D` | The ▲ ◀ ▼ ▶ d-pad buttons |
| Start / restart | `Space` or `Enter` (when not playing) | **Start** button |
| Pause / resume | `Space` (while playing) | — |
| Speed | — | **Speed** selector: Slow (180 ms), Normal (120 ms), Fast (80 ms) |
| Colour | — | **Colour** picker: the snake's body colour (the head is a darker shade) |
| Name | Typing in the field (keys there never steer the game) | **Name** field, up to 16 characters |

The colour and the name are applied the moment you change them — while idle,
playing or paused, the game is never restarted or unpaused by it — and both are
kept in `localStorage` under the key `snake.skin` and restored on reload. The
name also shows in the HUD and on the board, next to the snake's head.

Reversing straight back into yourself (a 180° turn) is ignored. Your best score
is kept in `localStorage` under the key `snake.best` and survives a reload. The
game pauses automatically when the tab is hidden. Filling the whole board wins
the game.

## Run it locally

ES modules are blocked on the `file://` protocol, so the folder must be served
over HTTP (the page says so in plain text if you open it from disk):

```sh
npm start                     # node serve.mjs, no dependencies, port 8000
npm run serve                 # python3 -m http.server 8000
npx serve .                   # any other static server works too

node serve.mjs 3000           # another port
```

Then open <http://localhost:8000> and press **Space** (or click **Start**).

## Run the tests

```sh
npm test                      # runs node --test tests/*.test.js
```

- `tests/snake.test.js` — the rules module: movement, food, collisions, winning
- `tests/skin.test.js` — the skin module: colour and name normalisation, shading,
  serialising and parsing stored skins (nothing ever throws)
- `tests/page.test.js` — the page: markup contract (ids, d-pad, speed options,
  messages, skin fields, stylesheet) plus the behaviour of `main.js` driven
  through a small DOM stub (`tests/dom-stub.js`): start, steering, pause, eating,
  best score, snake colour and name
- `tests/serve.test.js` — `serve.mjs` answers over HTTP with the MIME types the
  browser needs for ES modules, and refuses paths outside the project folder

No dependencies: Node's built-in test runner and a hand-written DOM stub.

## Debug hook

`window.snake` in the browser console exposes the live state and the controls,
which is handy when inspecting the page (and is what `tests/page.test.js` uses):

```js
window.snake.state;      // { snake, food, score, direction, status, ... }
window.snake.skin;       // { name, color } — the snake you dressed up
window.snake.start();    // start a new game
window.snake.turn(0);    // queue a turn (Direction.UP)
window.snake.togglePause();
window.snake.speeds;     // [180, 120, 80]
window.snake.bestKey;    // 'snake.best'
window.snake.skinKey;    // 'snake.skin'
```

## Project layout

- `index.html` — page shell: canvas, HUD with score / board fill % / best / name, status overlay, start, speed, colour + name fields, d-pad
- `style.css` — responsive layout and theme
- `main.js` — game loop, rendering, keyboard/touch input, HUD, best score, snake skin
- `snake.js` — pure game rules: `createGame`, `changeDirection`, `step`, `placeFood`, `fillPercent`, `Direction`, `Status`
- `skin.js` — pure skin rules: `makeSkin`, `parseSkin`, `serializeSkin`, `normalizeColor`, `normalizeName`, `shadeColor`, `headColor`, `SKIN_KEY`, `NAME_MAX`, `DEFAULT_SKIN`
- `serve.mjs` — zero-dependency static server for `npm start`, plus `GET /healthz` → `ok`
- `package.json` — npm scripts start/serve/test, no dependencies
- `readme.md` — this file: how to play, run and test
- `tests/snake.test.js` — the rules module: movement, food, collisions, winning
- `tests/skin.test.js` — the skin module: colour and name rules, shading, stored skins
- `tests/page.test.js` — the page: markup/stylesheet/readme contract, plus `main.js` driven through the DOM stub
- `tests/serve.test.js` — the static server: HTTP responses, MIME types, path traversal refusal
- `tests/dom-stub.js` — hand-written DOM stub used by the page tests
