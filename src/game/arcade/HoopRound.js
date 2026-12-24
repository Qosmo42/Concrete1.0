import { advanceBall, hoopTargets, shotArc, BALL_HZ } from './HoopArc.js';

export const ROUND_DURATION = 45;
export const MONEYBALL_WINDOW = 10;
export const BUZZER_MS = 1500;
const END = ROUND_DURATION * 1000;
const COOLDOWN = 340;

// 从按下时刻计算蓄力，帧率、缩放和后台恢复不会改变同一次出手。
export function chargeAt(ms) {
  const up = .86, down = .78;
  const t = Math.max(0, ms) / 1000 - .92 / up;
  if (t <= 0) return 1 + up * t;
  const fall = .86 / down;
  const r = t % (fall + .86 / up);
  return r <= fall ? 1 - down * r : .14 + up * (r - fall);
}

export function streakMultiplier(st) {
  return st >= 8 ? 3 : st >= 5 ? 2 : st >= 3 ? 1.5 : 1;
}

export function createHoopRound(station, feedback) {
  const r = {
    station, targets: station.targets || hoopTargets(station), tick: 0, ready: 0,
    shots: [], flying: [], score: 0, maxStreak: 0, streak: 0, swishCount: 0, bankCount: 0,
    shotsMade: 0, bonusSide: 0, bonusHits: 0, bonusChain: 0,
  };
  r.event = (type, b, speed) => {
    if (type === 'score') {
      r.shotsMade++;
      r.maxStreak = Math.max(r.maxStreak, ++r.streak);
      if (!b.hitRim) {
        if (b.hitBoard) r.bankCount++;
        else r.swishCount++;
      }
      if (b.bonus) {
        r.bonusHits++;
        if (b.side === r.bonusSide && (++r.bonusChain >= 2 || b.isMoneyball)) {
          r.bonusChain = 0;
          r.bonusSide = 1 - r.bonusSide;
        }
      }
      const base = (b.bonus ? 4 : 2) + (b.hitRim ? 0 : 1);
      b.gained = Math.round(base * streakMultiplier(r.streak) * (b.isMoneyball ? 2 : 1));
      r.score += b.gained;
    } else if (type === 'miss') {
      r.streak = r.bonusChain = 0;
    }
    feedback?.(type, b, speed);
  };
  return r;
}

// 同时在空中的球按同一条时间轴逐步推进，避免低帧率下后投的球抢先刷新连击。
export function advanceRound(r, ms) {
  const stop = Math.floor(Math.min(END + BUZZER_MS, ms) * BALL_HZ / 1000);
  while (r.tick < stop && r.flying.length) {
    r.tick++;
    for (let i = 0; i < r.flying.length;) {
      const b = r.flying[i];
      advanceBall(b, 1 / BALL_HZ, r.event);
      if (b.scored || b.bouncedGround || b.returned) {
        b.judging = false;
        r.flying.splice(i, 1);
      } else i++;
    }
  }
  if (r.tick < stop) r.tick = stop;
}

// 上行只传按下、松手的毫秒数、选筐和水平偏角。亮筐、花球、力度及命中全部自行计算。
export function throwBall(r, input, b = {}) {
  if (!Array.isArray(input) || input.length !== 4 || !input.every(Number.isSafeInteger)) return false;
  const [start, release, side, microRad] = input;
  if (start < r.ready || release < start || release > END || (side !== 0 && side !== 1) ||
      Math.abs(microRad) > 348000 || r.tick > Math.floor(release * BALL_HZ / 1000)) return false;
  advanceRound(r, release);
  if (b.judging) return false;
  const tr = r.targets[side];
  const aim = microRad / 1e6, power = Math.max(.22, chargeAt(release - start));
  const velocity = {};
  shotArc(r.station, tr, power, aim, b, velocity);
  Object.assign(b, {
    vx: velocity.x, vy: velocity.y, vz: velocity.z, groundY: r.station.y, spinRate: 9.2,
    age: 0, gained: 0, remainder: 0, side, power, aim, targetRim: tr, hoopRef: r.station,
    isMoneyball: release >= END - MONEYBALL_WINDOW * 1000, bonus: side === r.bonusSide,
    hitBoard: false, hitRim: false, scored: false, bouncedGround: false, offBoard: false, returned: false, judging: true,
  });
  r.ready = release + COOLDOWN;
  r.shots.push(input);
  r.flying.push(b);
  return true;
}

export function replayHoops(station, inputs) {
  if (station?.kind !== 'hoops' || !Array.isArray(inputs) || inputs.length < 3 ||
      inputs.length > 1 + Math.floor(END / COOLDOWN)) return null;
  const r = createHoopRound(station);
  for (const input of inputs) if (!throwBall(r, input)) return null;
  advanceRound(r, END + BUZZER_MS);
  return r;
}
