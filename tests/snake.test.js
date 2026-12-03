import test from 'node:test';
import assert from 'node:assert/strict';

import {
  Direction,
  Status,
  createGame,
  fillPercent,
  placeFood,
  changeDirection,
  step,
} from '../snake.js';

/** Deterministic rng helpers: always the same value in [0, 1). */
const zero = () => 0;
const max = () => 0.999999;

/** Build a state with explicit coordinates; food sits top-left by default. */
function makeState(overrides) {
  return {
    width: 10,
    height: 10,
    snake: [
      { x: 5, y: 5 },
      { x: 4, y: 5 },
      { x: 3, y: 5 },
    ],
    direction: Direction.RIGHT,
    nextDirection: Direction.RIGHT,
    food: { x: 0, y: 0 },
    score: 0,
    status: Status.PLAYING,
    ...overrides,
  };
}

test('Direction and Status expose the contracted numeric values, frozen', () => {
  assert.deepEqual({ ...Direction }, { UP: 0, RIGHT: 1, DOWN: 2, LEFT: 3 });
  assert.deepEqual({ ...Status }, { PLAYING: 0, GAME_OVER: 1, WON: 2 });
  assert.ok(Object.isFrozen(Direction));
  assert.ok(Object.isFrozen(Status));
});

test('snake.js is DOM-free and exports exactly the contract', async () => {
  const source = await import('node:fs/promises').then((fs) =>
    fs.readFile(new URL('../snake.js', import.meta.url), 'utf8'),
  );
  assert.ok(!/^\s*import\s/m.test(source), 'no import statements');
  assert.ok(!/require\(/.test(source), 'no require calls');
  assert.ok(!/\b(document|window|navigator|globalThis)\b/.test(source), 'no DOM access');
  assert.ok(
    !/\b(setTimeout|setInterval|requestAnimationFrame|Date\.now|performance)\b/.test(source),
    'no timers or clocks',
  );
  const names = Object.keys(await import('../snake.js')).sort();
  assert.deepEqual(names, [
    'Direction',
    'Status',
    'changeDirection',
    'createGame',
    'fillPercent',
    'placeFood',
    'step',
  ]);
});

test('createGame builds the initial 20x20 game', () => {
  const game = createGame(20, 20, zero);
  assert.equal(game.width, 20);
  assert.equal(game.height, 20);
  assert.equal(game.snake.length, 3);
  assert.deepEqual(game.snake, [
    { x: 10, y: 10 },
    { x: 9, y: 10 },
    { x: 8, y: 10 },
  ]);
  assert.equal(game.direction, Direction.RIGHT);
  assert.equal(game.nextDirection, Direction.RIGHT);
  assert.equal(game.score, 0);
  assert.equal(game.status, Status.PLAYING);
  assert.notEqual(game.food, null);
  assert.ok(!game.snake.some((p) => p.x === game.food.x && p.y === game.food.y));
});

test('createGame defaults to 20x20 with Math.random, food on a free in-bounds cell', () => {
  const game = createGame();
  assert.equal(game.width, 20);
  assert.equal(game.height, 20);
  assert.equal(game.snake.length, 3);
  assert.equal(game.direction, Direction.RIGHT);
  assert.equal(game.nextDirection, Direction.RIGHT);
  assert.equal(game.score, 0);
  assert.equal(game.status, Status.PLAYING);
  assert.ok(game.food.x >= 0 && game.food.x < 20);
  assert.ok(game.food.y >= 0 && game.food.y < 20);
  assert.ok(!game.snake.some((p) => p.x === game.food.x && p.y === game.food.y));
});

test('createGame honours a custom board size and picks food via the rng', () => {
  const game = createGame(5, 5, max);
  assert.deepEqual(game.snake, [
    { x: 2, y: 2 },
    { x: 1, y: 2 },
    { x: 0, y: 2 },
  ]);
  // 22 free cells, rng just below 1 -> last free cell in row-major order.
  assert.deepEqual(game.food, { x: 4, y: 4 });
});

test('step moves the head one cell in each of the four directions', () => {
  const moves = [
    { direction: Direction.UP, head: { x: 5, y: 5 }, expected: { x: 5, y: 4 } },
    { direction: Direction.RIGHT, head: { x: 5, y: 5 }, expected: { x: 6, y: 5 } },
    { direction: Direction.DOWN, head: { x: 5, y: 5 }, expected: { x: 5, y: 6 } },
    { direction: Direction.LEFT, head: { x: 5, y: 5 }, expected: { x: 4, y: 5 } },
  ];

  for (const { direction, head, expected } of moves) {
    // The body trails opposite the travel direction so the move is always legal.
    const opposite = { x: head.x - (expected.x - head.x), y: head.y - (expected.y - head.y) };
    const state = makeState({
      snake: [head, opposite, { x: opposite.x - (expected.x - head.x), y: opposite.y - (expected.y - head.y) }],
      direction,
      nextDirection: direction,
    });
    const next = step(state, zero);

    assert.equal(next.status, Status.PLAYING, `direction ${direction} stays in play`);
    assert.equal(next.direction, direction);
    assert.equal(next.snake.length, 3, 'length is unchanged without food');
    assert.deepEqual(next.snake[0], expected, 'head advanced one cell');
    assert.deepEqual(next.snake[1], head, 'the old head is the neck');
    assert.deepEqual(next.snake[2], opposite, 'the tail advanced, the last cell was dropped');
    assert.equal(next.score, 0);
    assert.deepEqual(next.food, { x: 0, y: 0 }, 'food untouched');
    assert.equal(next.width, 10);
    assert.equal(next.height, 10);
  }
});

test('changeDirection accepts 90° turns and same-direction requests', () => {
  const state = makeState({ direction: Direction.RIGHT, nextDirection: Direction.RIGHT });

  for (const dir of [Direction.UP, Direction.DOWN, Direction.RIGHT]) {
    const next = changeDirection(state, dir);
    assert.notEqual(next, state, 'a new state object is returned');
    assert.equal(next.nextDirection, dir);
    assert.equal(next.direction, Direction.RIGHT, 'the turn only takes effect on step');
    assert.equal(state.nextDirection, Direction.RIGHT, 'input untouched');
  }
});

test('changeDirection ignores a 180° reversal of the current direction', () => {
  const reversals = [
    { direction: Direction.UP, dir: Direction.DOWN },
    { direction: Direction.DOWN, dir: Direction.UP },
    { direction: Direction.LEFT, dir: Direction.RIGHT },
    { direction: Direction.RIGHT, dir: Direction.LEFT },
  ];

  for (const { direction, dir } of reversals) {
    const state = makeState({ direction, nextDirection: direction });
    const next = changeDirection(state, dir);
    assert.equal(next, state, 'the very same state comes back');
    assert.equal(next.nextDirection, direction, 'the queued direction is untouched');
  }
});

test('the queued direction applies on the next step, one turn per tick', () => {
  const state = makeState({ direction: Direction.RIGHT, nextDirection: Direction.UP });
  const turned = step(state, zero);
  assert.equal(turned.direction, Direction.UP);
  assert.deepEqual(turned.snake[0], { x: 5, y: 4 });

  // A reversal of the *new* direction is now legal, so a right-to-left U-turn
  // needs two ticks: right -> up -> left.
  const back = step(changeDirection(turned, Direction.LEFT), zero);
  assert.equal(back.direction, Direction.LEFT);
  assert.deepEqual(back.snake[0], { x: 4, y: 4 });
  assert.deepEqual(back.snake, [
    { x: 4, y: 4 },
    { x: 5, y: 4 },
    { x: 5, y: 5 },
  ]);
});

test('changeDirection is a no-op once the game is over', () => {
  for (const status of [Status.GAME_OVER, Status.WON]) {
    const state = makeState({ status });
    assert.equal(changeDirection(state, Direction.UP), state);
  }
});

test('eating food grows the snake, scores a point and places food off the snake', () => {
  const state = makeState({
    width: 5,
    height: 5,
    snake: [
      { x: 2, y: 2 },
      { x: 1, y: 2 },
      { x: 0, y: 2 },
    ],
    direction: Direction.RIGHT,
    nextDirection: Direction.RIGHT,
    food: { x: 3, y: 2 },
    score: 4,
  });
  const next = step(state, zero);

  assert.equal(next.status, Status.PLAYING);
  assert.equal(next.snake.length, 4, 'grew by exactly one cell');
  assert.deepEqual(next.snake, [
    { x: 3, y: 2 },
    { x: 2, y: 2 },
    { x: 1, y: 2 },
    { x: 0, y: 2 },
  ], 'the tail was kept: no tail drop while eating');
  assert.equal(next.score, 5, 'score incremented by one');
  assert.notEqual(next.food, null, 'new food placed');
  assert.ok(!next.snake.some((p) => p.x === next.food.x && p.y === next.food.y));
  assert.deepEqual(next.food, { x: 0, y: 0 }, 'rng() === 0 -> first free cell');
});

test('food is placed on a free cell for a range of rng values', () => {
  for (const value of [0, 0.1, 0.25, 0.5, 0.75, 0.999999]) {
    const state = makeState({
      width: 4,
      height: 4,
      snake: [
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ],
      direction: Direction.RIGHT,
      nextDirection: Direction.RIGHT,
      food: { x: 2, y: 1 },
    });
    const next = step(state, () => value);
    assert.ok(next.food.x >= 0 && next.food.x < 4);
    assert.ok(next.food.y >= 0 && next.food.y < 4);
    assert.ok(!next.snake.some((p) => p.x === next.food.x && p.y === next.food.y));
  }
});

test('running into each of the four walls ends the game', () => {
  const walls = [
    { direction: Direction.UP, snake: [{ x: 5, y: 0 }, { x: 4, y: 0 }, { x: 3, y: 0 }] },
    { direction: Direction.RIGHT, snake: [{ x: 9, y: 5 }, { x: 8, y: 5 }, { x: 7, y: 5 }] },
    { direction: Direction.DOWN, snake: [{ x: 5, y: 9 }, { x: 4, y: 9 }, { x: 3, y: 9 }] },
    { direction: Direction.LEFT, snake: [{ x: 0, y: 5 }, { x: 1, y: 5 }, { x: 2, y: 5 }] },
  ];

  for (const { direction, snake } of walls) {
    const state = makeState({
      snake,
      direction,
      nextDirection: direction,
      score: 2,
      food: { x: 9, y: 9 },
    });
    const next = step(state, zero);

    assert.equal(next.status, Status.GAME_OVER, `direction ${direction} hits a wall`);
    assert.deepEqual(next.snake, snake, 'the snake did not move into the wall');
    assert.equal(next.direction, direction);
    assert.equal(next.score, 2, 'no point scored on death');
    assert.deepEqual(next.food, { x: 9, y: 9 }, 'food untouched');
  }
});

test('running into its own body ends the game', () => {
  const state = makeState({
    width: 3,
    height: 3,
    snake: [
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 2, y: 2 },
      { x: 1, y: 2 },
    ],
    direction: Direction.RIGHT,
    nextDirection: Direction.RIGHT,
    food: { x: 0, y: 0 },
    score: 3,
  });
  const next = step(state, zero);

  assert.equal(next.status, Status.GAME_OVER);
  assert.deepEqual(next.snake, state.snake, 'the snake did not move onto itself');
  assert.equal(next.score, 3);
});

test('moving into the cell the tail is leaving is allowed', () => {
  const state = makeState({
    width: 3,
    height: 3,
    snake: [
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 2, y: 2 },
      { x: 1, y: 2 },
    ],
    direction: Direction.DOWN,
    nextDirection: Direction.DOWN,
    food: { x: 0, y: 0 },
  });
  const next = step(state, zero);

  assert.equal(next.status, Status.PLAYING, 'the tail cell is free when not eating');
  assert.deepEqual(next.snake, [
    { x: 1, y: 2 },
    { x: 1, y: 1 },
    { x: 2, y: 1 },
    { x: 2, y: 2 },
  ]);
  assert.equal(next.score, 0);
});

test('moving onto the tail cell while eating ends the game', () => {
  const state = makeState({
    width: 3,
    height: 3,
    snake: [
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 2, y: 2 },
      { x: 1, y: 2 },
    ],
    direction: Direction.DOWN,
    nextDirection: Direction.DOWN,
    food: { x: 1, y: 2 },
  });
  const next = step(state, zero);

  assert.equal(next.status, Status.GAME_OVER, 'the tail stays in place while eating');
  assert.equal(next.score, 0);
});

test('step after GAME_OVER or WON returns the state unchanged', () => {
  for (const status of [Status.GAME_OVER, Status.WON]) {
    const state = makeState({ status, score: 7 });
    assert.equal(step(state, zero), state);
    assert.equal(step(state, max), state);
    assert.equal(state.score, 7);
  }
});

test('placeFood avoids the snake, uses the rng index and returns null on a full board', () => {
  // 3x1 board, snake on x=1 -> free cells are [{0,0}, {2,0}].
  const snake = [{ x: 1, y: 0 }];
  assert.deepEqual(placeFood(3, 1, snake, zero), { x: 0, y: 0 });
  assert.deepEqual(placeFood(3, 1, snake, () => 0.5), { x: 2, y: 0 });
  assert.deepEqual(placeFood(3, 1, snake, max), { x: 2, y: 0 });

  assert.deepEqual(placeFood(2, 2, [], zero), { x: 0, y: 0 });
  assert.equal(placeFood(2, 2, [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
  ], zero), null, 'no free cell left');
  assert.equal(placeFood(1, 1, [{ x: 0, y: 0 }], zero), null);
  assert.equal(placeFood(0, 0, [], zero), null, 'empty board has no cell to offer');
});

test('eating the last free cell fills the board, scores and sets WON', () => {
  const state = makeState({
    width: 2,
    height: 2,
    snake: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
    ],
    direction: Direction.RIGHT,
    nextDirection: Direction.DOWN,
    food: { x: 0, y: 1 },
    score: 2,
  });
  const next = step(state, zero);

  assert.equal(next.status, Status.WON, 'no room left for food');
  assert.equal(next.score, 3);
  assert.equal(next.food, null);
  assert.equal(next.snake.length, 4);
  assert.deepEqual(next.snake, [
    { x: 0, y: 1 },
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
  ]);
});

test('a game played to the win on a 3x1 board', () => {
  const state = makeState({
    width: 3,
    height: 1,
    snake: [{ x: 1, y: 0 }, { x: 0, y: 0 }],
    direction: Direction.RIGHT,
    nextDirection: Direction.RIGHT,
    food: { x: 2, y: 0 },
    score: 0,
  });
  const won = step(state, zero);
  assert.equal(won.status, Status.WON);
  assert.equal(won.score, 1);
  assert.equal(won.food, null);
  assert.deepEqual(won.snake, [{ x: 2, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0 }]);
});

test('no exported function mutates the state, its arrays or its points', () => {
  const state = makeState({
    width: 4,
    height: 4,
    snake: [
      { x: 2, y: 1 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
    direction: Direction.RIGHT,
    nextDirection: Direction.RIGHT,
    food: { x: 3, y: 1 },
    score: 1,
  });
  const snapshot = structuredClone(state);

  const turned = changeDirection(state, Direction.DOWN);
  const eaten = step(state, zero);
  const moved = step(turned, zero);
  const played = step(moved, zero);

  assert.deepEqual(state, snapshot, 'the input state is byte-for-byte untouched');

  assert.notEqual(turned, state, 'changeDirection returns a new object');
  assert.deepEqual(turned.snake, state.snake);

  for (const result of [eaten, moved, played]) {
    assert.notEqual(result, state, 'results are new objects');
    assert.notEqual(result.snake, state.snake, 'the snake array is not shared');
    for (const cell of result.snake) {
      assert.ok(!state.snake.includes(cell), 'points are not shared');
    }
  }

  // Stepping from the same state with the same rng is deterministic.
  assert.deepEqual(step(state, zero), eaten);
  assert.deepEqual(step(state, zero), eaten);

  // Poking at a result cannot reach back into the input.
  eaten.snake[0].x = 99;
  eaten.snake.push({ x: 7, y: 7 });
  eaten.score = 99;
  moved.food = { x: 9, y: 9 };
  assert.deepEqual(state, snapshot, 'the input state is byte-for-byte untouched');
  assert.deepEqual(moved.snake, [
    { x: 2, y: 2 },
    { x: 2, y: 1 },
    { x: 1, y: 1 },
  ], 'the state behind a result is untouched too');

  // placeFood must not reorder, clear or touch the snake it is given.
  const occupied = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
  ];
  const occupiedSnapshot = structuredClone(occupied);
  placeFood(2, 2, occupied, zero);
  assert.deepEqual(occupied, occupiedSnapshot);
});

test('fillPercent returns the floored integer percent of the board covered', () => {
  const cases = [
    { label: 'fresh 20x20 game (3/400)', state: createGame(20, 20, zero), expected: 0 },
    { label: 'fresh 10x10 game (3/100)', state: createGame(10, 10, zero), expected: 3 },
    {
      label: 'three quarters of a 2x2 board',
      state: {
        width: 2,
        height: 2,
        snake: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 0, y: 1 },
        ],
      },
      expected: 75,
    },
    {
      label: 'one quarter of a 4x1 board',
      state: { width: 4, height: 1, snake: [{ x: 0, y: 0 }] },
      expected: 25,
    },
    {
      label: 'full 3x1 board',
      state: {
        width: 3,
        height: 1,
        snake: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 2, y: 0 },
        ],
      },
      expected: 100,
    },
  ];

  for (const { label, state, expected } of cases) {
    const snapshot = structuredClone(state);
    const percent = fillPercent(state);
    assert.equal(percent, expected, label);
    assert.ok(Number.isInteger(percent), `${label}: result is an integer`);
    assert.ok(percent >= 0 && percent <= 100, `${label}: result lies in 0..100`);
    assert.deepEqual(state, snapshot, `${label}: the state is not mutated`);
  }
});
