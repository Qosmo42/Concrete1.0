// Pure game logic: no DOM, so it can be tested and reused.
export type Dir = 'up' | 'down' | 'left' | 'right';
export type Point = { x: number; y: number };
export type Game = { size: number; snake: Point[]; dir: Dir; food: Point; alive: boolean; score: number };

const DELTA: Record<Dir, Point> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
const OPPOSITE: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };

const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

function placeFood(size: number, snake: Point[], rng: () => number): Point {
  const free: Point[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!snake.some((p) => p.x === x && p.y === y)) free.push({ x, y });
    }
  }
  // A full board has nowhere left; keep the food where the head is (the game is won).
  if (free.length === 0) return snake[0];
  return free[Math.min(free.length - 1, Math.floor(rng() * free.length))];
}

export function createGame(size: number, rng: () => number): Game {
  const mid = Math.floor(size / 2);
  const snake = [{ x: mid, y: mid }, { x: mid - 1, y: mid }, { x: mid - 2, y: mid }];
  return { size, snake, dir: 'right', food: placeFood(size, snake, rng), alive: true, score: 0 };
}

export function turn(game: Game, dir: Dir): Game {
  if (dir === OPPOSITE[game.dir]) return game;
  return { ...game, dir };
}

export function step(game: Game, rng: () => number): Game {
  if (!game.alive) return game;
  const d = DELTA[game.dir];
  const head = { x: game.snake[0].x + d.x, y: game.snake[0].y + d.y };
  const eats = same(head, game.food);
  const body = eats ? game.snake : game.snake.slice(0, -1);
  const hitsWall = head.x < 0 || head.y < 0 || head.x >= game.size || head.y >= game.size;
  if (hitsWall || body.some((p) => same(p, head))) return { ...game, alive: false };
  const snake = [head, ...body];
  return {
    ...game,
    snake,
    food: eats ? placeFood(game.size, snake, rng) : game.food,
    score: eats ? game.score + 1 : game.score,
  };
}
