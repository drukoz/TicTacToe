# Tic-Tac-Toe

Play tic-tac-toe against the CPU: you are **X** and move first, the CPU plays **O**. Pick a
difficulty (**Easy** plays random moves, **Medium** wins when it can and blocks when it must,
**Hard** plays perfect minimax and never loses), click a square to move, and watch the session
score (Wins / Losses / Draws) in the panel below the board — it accumulates across games. Use
**New game** to clear the board at any time (scores are kept); changing the difficulty also starts
a fresh game.

## Run locally

`main.js` is an ES module, and browsers refuse to load ES modules from `file://` URLs, so serve
the folder over HTTP instead of opening `index.html` directly:

```sh
npx serve .          # then open http://localhost:3000
# or
python3 -m http.server 8000   # then open http://localhost:8000
```

## Test

```sh
npm test   # node --test tests/game.test.js
```
