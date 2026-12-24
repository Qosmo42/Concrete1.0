import { advanceFight, createFight, HZ, LEFT, REEL, RIGHT } from '../../src/game/fishing/FishFight.js';

// 每 100 ms 根据玩家能看到的张力与冲刺预告决定下一步，生成同实机格式的输入。
export function reelInput(s) {
  if (s.state === 'warn' && s.remaining < HZ * 0.35) return s.tension < 0.37 ? REEL : 0;
  if (s.state === 'run' || s.state === 'dive') return (s.dir === 1 ? LEFT : RIGHT) | (s.tension < 0.20 ? REEL : 0);
  return s.tension < s.centre ? REEL : 0;
}
export function playFishing(cast, controller = reelInput, hookMs = 175) {
  const s = createFight(cast, hookMs);
  const moves = [];
  let input = -1;
  while (!s.outcome) {
    if (s.tick % 6 === 0) {
      const next = controller(s);
      if (next !== input) moves.push([s.tick, input = next]);
    }
    advanceFight(s, input);
  }
  const elapsedMs = cast.waitMs + 580 + hookMs + Math.ceil(1000 * s.tick / HZ);
  return { state: s, elapsedMs, proof: { moves, hookMs } };
}
