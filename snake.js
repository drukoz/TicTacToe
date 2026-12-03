/**
 * Snake game rules — pure, DOM-free ES module.
 *
 * Coordinates: Point = { x, y } where x is the column (0..width-1) and y is the
 * row (0..height-1). (0, 0) is the top-left cell, +y goes down, +x goes right.
 *
 * Every exported function is pure: the state passed in (and every array and
 * point inside it) is never mutated. Results are freshly built objects.
 */

/** The four cardinal directions. */
export const Direction = Object.freeze({ UP: 0, RIGHT: 1, DOWN: 2, LEFT: 3 });

/** Outcome of a game. */
export const Status = Object.freeze({ PLAYING: 0, GAME_OVER: 1, WON: 2 });

/** Per-direction cell offset applied to the head on each step. */
const DELTA = Object.freeze({
  [Direction.UP]: Object.freeze({ x: 0, y: -1 }),
  [Direction.RIGHT]: Object.freeze({ x: 1, y: 0 }),
  [Direction.DOWN]: Object.freeze({ x: 0, y: 1 }),
  [Direction.LEFT]: Object.freeze({ x: -1, y: 0 }),
});

/** A plain copy of a point, so callers never share objects with our results. */
function copyPoint(point) {
  return { x: point.x, y: point.y };
}

/** True when two points name the same cell. */
function samePoint(a, b) {
  return a.x === b.x && a.y === b.y;
}

/**
 * Place food on a uniformly random cell that the snake does not occupy.
 *
 * @param {number} width board width in cells
 * @param {number} height board height in cells
 * @param {{x:number,y:number}[]} snake occupied cells (head first)
 * @param {() => number} [rng] random source in [0, 1)
 * @returns {{x:number,y:number}|null} the free cell, or null when the board is full
 */
export function placeFood(width, height, snake, rng = Math.random) {
  const occupied = snake ?? [];
  const free = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const cell = { x, y };
      if (!occupied.some((p) => samePoint(p, cell))) {
        free.push(cell);
      }
    }
  }
  if (free.length === 0) return null;
  const index = Math.floor(rng() * free.length);
  return copyPoint(free[index]);
}

/**
 * Create a fresh game: snake of length 3 on the middle row, head in the centre,
 * body trailing to the left, heading right.
 *
 * @param {number} [width=20]
 * @param {number} [height=20]
 * @param {() => number} [rng=Math.random] random source used to place the first food
 * @returns object describing the game state
 */
export function createGame(width = 20, height = 20, rng = Math.random) {
  const head = { x: Math.floor(width / 2), y: Math.floor(height / 2) };
  const snake = [
    head,
    { x: head.x - 1, y: head.y },
    { x: head.x - 2, y: head.y },
  ];
  return {
    width,
    height,
    snake,
    direction: Direction.RIGHT,
    nextDirection: Direction.RIGHT,
    food: placeFood(width, height, snake, rng),
    score: 0,
    status: Status.PLAYING,
  };
}

/**
 * Queue a direction change for the next step.
 *
 * A 180° reversal of the current direction is ignored, as is any change once the
 * game is over; in both cases the very same state object is handed back.
 *
 * @param {object} state current state (not mutated)
 * @param {number} dir requested Direction
 * @returns a new state, or `state` unchanged when the turn is illegal
 */
export function changeDirection(state, dir) {
  if (state.status !== Status.PLAYING) return state;
  if ((dir + 2) % 4 === state.direction) return state;
  return { ...state, nextDirection: dir };
}

/**
 * Advance the game by one tick.
 *
 * @param {object} state current state (not mutated)
 * @param {() => number} [rng=Math.random] random source used when food is eaten
 * @returns a new state, or `state` unchanged when the game is already over
 */
export function step(state, rng = Math.random) {
  if (state.status !== Status.PLAYING) return state;

  const direction = state.nextDirection;
  const snake = state.snake;
  const delta = DELTA[direction];
  const head = { x: snake[0].x + delta.x, y: snake[0].y + delta.y };

  // The head leaves the board: game over, the snake has not moved.
  const outside =
    head.x < 0 || head.x >= state.width || head.y < 0 || head.y >= state.height;
  if (outside) {
    return {
      ...state,
      snake: snake.map(copyPoint),
      direction,
      status: Status.GAME_OVER,
    };
  }

  const eating = state.food !== null && samePoint(head, state.food);

  // Body collision. The tail cell is free when not eating: it is vacated this tick.
  const body = eating ? snake : snake.slice(0, snake.length - 1);
  if (body.some((p) => samePoint(p, head))) {
    return {
      ...state,
      snake: snake.map(copyPoint),
      direction,
      status: Status.GAME_OVER,
    };
  }

  // Move: prepend the new head, drop the tail unless the snake just ate.
  const moved = eating
    ? [head, ...snake.map(copyPoint)]
    : [head, ...snake.slice(0, snake.length - 1).map(copyPoint)];

  if (!eating) {
    return {
      ...state,
      snake: moved,
      direction,
      score: state.score,
      food: state.food === null ? null : copyPoint(state.food),
    };
  }

  const food = placeFood(state.width, state.height, moved, rng);
  return {
    ...state,
    snake: moved,
    direction,
    score: state.score + 1,
    food,
    // No free cell left: the board is full and the snake has won.
    status: food === null ? Status.WON : Status.PLAYING,
  };
}

/**
 * Share of the board the snake currently covers.
 *
 * Integer maths only: `snake.length * 100` is computed before the division, so
 * a quarter of the board is exactly 25. The result is floored and clamped to
 * the 0..100 range; a board whose area is not a positive number yields 0.
 *
 * @param {{width:number,height:number,snake:{x:number,y:number}[]}} state
 * @returns {number} integer 0..100 = floor(snake.length * 100 / (width * height))
 */
export function fillPercent(state) {
  const area = state.width * state.height;
  if (!(area > 0)) return 0;
  const percent = Math.floor((state.snake.length * 100) / area);
  return Math.min(100, Math.max(0, percent));
}
