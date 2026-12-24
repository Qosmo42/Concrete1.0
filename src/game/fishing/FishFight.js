// 模拟与回放共用的固定步长。玩家只能上报输入变化，重量、鱼性和计分来自开竿时锁定的鱼。
export const HZ = 60;
export const REEL = 1;
export const LEFT = 2;
export const RIGHT = 4;
const clamp = (n, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
export const BEHAVIOUR = {
  cruise: '巡游', warn: '蓄力', run: '冲刺', rest: '力竭', dive: '下潜', drift: '随流',
};
export function fishChallenge(item, weightKg, rodLevel, price) {
  const size = clamp((weightKg - item.minWeight) / Math.max(0.01, item.maxWeight - item.minWeight));
  const rarity = { common: 0.08, rare: 0.49, boss: 0.81, curio: 0.06 }[item.rarity];
  const value = clamp(Math.log2(Math.max(1, price / 14)) / 4.7);
  const power = clamp(0.50 * rarity + 0.24 * item.difficulty + 0.15 * value + 0.14 * size + 0.05 * clamp(weightKg / 14));
  // 高阶竿只略微增加容错，不能把鱼王变成小鱼。
  const assist = clamp((rodLevel - 1) / 4);
  const half = 0.24 - power * 0.115 + assist * 0.032;
  return {
    power, size, assist, half,
    // 大鱼需要先化解横冲才能靠岸。装备改善容错，但不会免去反压。
    required: item.rarity === 'boss' ? (size >= .76 ? 3 : 2) : item.rarity === 'rare' ? 1 : 0,
    counterGoal: Math.round(HZ * (.22 + power * .23 - assist * .04)),
    label: power >= 0.75 ? '极限' : power >= 0.45 ? '强劲' : power >= 0.29 ? '活跃' : '轻快',
    biteMs: Math.round(1780 - power * 950 + assist * 100),
    perfectMs: Math.round(570 - power * 335 + assist * 40),
    distance: 6 + 10 * power,
    maxTicks: Math.round((21 + power * 25) * HZ),
    kind: item.rarity === 'curio' ? 'drift'
      : ['catfish', 'turtle', 'shrimp', 'eel'].includes(item.artType) ? 'dive'
      : ['longfish', 'perch', 'koi'].includes(item.artType) ? 'dart' : 'run',
  };
}

export function createFight(cast, hookMs) {
  const c = cast.challenge;
  return {
    ...c, seed: cast.seed >>> 0, tick: 0, hookMs,
    perfect: hookMs <= c.perfectMs,
    tension: 0.43, centre: 0.51, progress: hookMs <= c.perfectMs ? 0.135 : 0.055,
    flow: 0.5, dir: 0, state: c.kind === 'drift' ? 'drift' : 'cruise',
    remaining: c.kind === 'drift' ? c.maxTicks : Math.round(HZ * (2.95 - c.power * 1.85)),
    danger: 0, bias: (cast.seed % 9) - 4, controlTicks: 0, counters: 0, cycle: 0,
    outcome: '', score: 0, counterTicks: 0, lastCounter: false, input: 0, missedRuns: 0,
  };
}

function change(s, state, seconds) {
  s.state = state;
  s.remaining = Math.round(seconds * HZ);
}
function nextPhase(s) {
  const p = s.power;
  s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0;
  const r = s.seed / 4294967296;
  if (s.state === 'cruise') {
    s.cycle++;
    s.dir = r < 0.5 ? -1 : 1;
    s.counterTicks = 0;
    s.lastCounter = false;
    change(s, 'warn', 1.20 - p * 0.51);
  } else if (s.state === 'warn') {
    const dives = s.kind === 'dive' || (s.power > 0.7 && s.cycle % 3 === 2);
    change(s, dives ? 'dive' : 'run', (dives ? 1.3 : s.kind === 'dart' ? 0.64 : 0.92) + p * 0.40 + r * 0.24);
  } else if (s.state === 'run' || s.state === 'dive') {
    s.lastCounter = s.counterTicks >= s.counterGoal;
    if (s.lastCounter) {
      s.counters++;
      s.missedRuns = 0;
    } else if (s.counters < s.required) {
      s.progress = Math.max(0, s.progress - (.07 + .12 * p));
      if (++s.missedRuns >= 2) s.outcome = 'escape';
    }
    s.dir = 0;
    change(s, 'rest', 1.7 - p * 0.55 + (s.lastCounter ? 0.65 : 0) + r * 0.25);
  } else {
    // 游速快的鱼会在第一次力竭后折返，重鱼再次下潜前仍会给完整预告。
    const sprint = s.kind === 'dart' && s.counters < s.required;
    change(s, 'cruise', sprint ? .62 + r * .54 : 2.6 - p * 1.1 + r * .92);
  }
}

// 按住收线，松开泄力。冲刺时向反方向压竿可以防止回线，赢得更长的力竭窗口。
export function advanceFight(s, input) {
  if (s.outcome) return;
  const t = ++s.tick / HZ;
  if (--s.remaining <= 0) nextPhase(s);
  if (s.outcome) return;
  const p = s.power;
  const pulling = (input & REEL) !== 0;
  const steer = input & LEFT ? -1 : input & RIGHT ? 1 : 0;
  const surge = s.state === 'run' || s.state === 'dive';
  const rest = s.state === 'rest';
  const counter = surge && steer === -s.dir;
  s.input = input;
  if (counter && !pulling) s.counterTicks++;
  const wave = Math.sin(t * (1.45 + p * 1.9) + s.bias);
  const flowTarget = surge ? 0.5 + s.dir * (0.21 + p * 0.26) :
    s.state === 'warn' ? 0.5 + s.dir * 0.14 : 0.5 + (rest ? 0.04 : 0.10 + 0.12 * p) * wave;
  s.flow += (flowTarget - s.flow) * (surge ? 0.115 : 0.046);
  s.centre = surge ? 0.58 : rest ? 0.44 : 0.49 + (0.03 + 0.085 * p) * wave;
  const rush = s.state === 'dive' ? 0.85 : 1;
  const fishPull = surge ? (0.22 + p * 0.48) * rush * (counter ? 0.58 : steer === s.dir ? 1.18 : 1) :
    s.state === 'warn' ? 0.06 : rest ? -0.045 : wave * (0.035 + p * 0.092);
  const force = (pulling ? 0.28 + 0.27 * p : -0.26 - 0.19 * p) * (1 - 0.09 * s.assist);
  s.tension = clamp(s.tension + (force + fishPull) / HZ);
  const error = Math.abs(s.tension - s.centre);
  const controlled = error <= s.half;
  if (controlled) s.controlTicks++;
  const unsafe = s.tension < 0.065 || s.tension > 0.935;
  s.danger = clamp(s.danger + (unsafe ? 1 / (0.85 - 0.43 * p + 0.10 * s.assist) : -2.5) / HZ);
  let speed = 0;
  if (surge) {
    speed = counter && !pulling ? 0.016 : -0.018 - 0.044 * p;
  } else if (pulling && controlled) {
    speed = (0.335 - 0.235 * p) * (1 + s.assist * 0.115) * (rest ? 1.62 : 1);
    if (error < s.half * 0.42) speed *= 1.14;
  } else if (s.tension < 0.22 || s.tension > 0.84) {
    speed = -0.045 - p * 0.038;
  }
  // 还有力气的鱼到近岸会再次折返，避免出现抵达 0 米却无法上鱼的死等。
  const needsRun = s.counters < s.required;
  const nearShore = 1 - (s.required - s.counters) * .09;
  if (needsRun && s.progress >= nearShore - .03 && s.state === 'cruise') s.remaining = Math.min(s.remaining, 7);
  s.progress = clamp(s.progress + speed / HZ, 0, needsRun ? nearShore : 1);
  if (s.danger >= 1) s.outcome = s.tension > 0.5 ? 'snap' : 'slack';
  else if (s.progress >= 1) s.outcome = 'land';
  else if (s.tick >= s.maxTicks) s.outcome = 'timeout';
  if (s.outcome) {
    const control = s.controlTicks / s.tick;
    const defence = s.cycle ? s.counters / s.cycle : 1;
    s.score = Math.round(70 * control + defence * 20 + (s.perfect ? 10 : 0));
  }
}

// 输入轨迹为 [生效帧, 按键位]，不接受结果、鱼重或报价。
export function replayFight(cast, proof, elapsedMs) {
  const { hookMs, moves } = proof || {};
  if (!Number.isInteger(hookMs) || hookMs < 0 || hookMs >= cast.challenge.biteMs ||
      !Array.isArray(moves) || !moves.length || moves.length > 720) return null;
  let last = -1;
  for (const pair of moves) {
    if (!Array.isArray(pair) || pair.length !== 2) return null;
    const [tick, input] = pair;
    if (!Number.isInteger(tick) || tick <= last || tick >= cast.challenge.maxTicks ||
        !Number.isInteger(input) || input < 0 || input > 5) return null;
    last = tick;
  }
  const s = createFight(cast, hookMs);
  let index = 0, input = 0;
  while (!s.outcome) {
    if (moves[index]?.[0] === s.tick) input = moves[index++][1];
    advanceFight(s, input);
  }
  const minMs = cast.waitMs + 580 + hookMs + Math.floor(s.tick * 1000 / HZ);
  if (index !== moves.length || s.outcome !== 'land' || elapsedMs + 200 < minMs) return null;
  return s;
}
