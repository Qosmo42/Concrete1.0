import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, turn, type Game } from '../src/content/projects/example-snake/snake.ts';

const rng = () => 0;

test('step moves the head one cell and keeps length', () => {
  const g = createGame(10, rng);
  const next = step(g, rng);
  assert.equal(next.snake[0].x, g.snake[0].x + 1);
  assert.equal(next.snake.length, 3);
});

test('eating food grows the snake and scores', () => {
  const g = createGame(10, rng);
  const head = g.snake[0];
  const next = step({ ...g, food: { x: head.x + 1, y: head.y } }, rng);
  assert.equal(next.snake.length, 4);
  assert.equal(next.score, 1);
});

test('new food lands on the only free cell', () => {
  const g: Game = {
    size: 3,
    snake: [{ x: 1, y: 1 }, { x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 2 }, { x: 1, y: 2 }],
    dir: 'right',
    food: { x: 2, y: 1 },
    alive: true,
    score: 0,
  };
  // Head eats at (2,1); length 8 on a 9-cell board leaves exactly (2,2) free.
  const next = step(g, rng);
  assert.deepEqual(next.food, { x: 2, y: 2 });
});

test('a direct reversal is ignored', () => {
  const g = createGame(10, rng);
  assert.equal(turn(g, 'left').dir, 'right');
});

test('hitting a wall ends the game', () => {
  let g: Game = { size: 3, snake: [{ x: 2, y: 1 }, { x: 1, y: 1 }], dir: 'right', food: { x: 0, y: 0 }, alive: true, score: 0 };
  g = step(g, rng);
  assert.equal(g.alive, false);
});

test('running into itself ends the game', () => {
  const g: Game = {
    size: 5,
    snake: [{ x: 2, y: 2 }, { x: 3, y: 2 }, { x: 3, y: 3 }, { x: 2, y: 3 }, { x: 1, y: 3 }],
    dir: 'down',
    food: { x: 0, y: 0 },
    alive: true,
    score: 0,
  };
  assert.equal(step(g, rng).alive, false);
});

test('a dead game does not change', () => {
  const g: Game = { ...createGame(10, rng), alive: false };
  assert.deepEqual(step(g, rng), g);
});
