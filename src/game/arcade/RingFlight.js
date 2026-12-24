/** 10 件由近到远（易 -> 难）3D 室内套圈奖品清单（局部坐标：+Z 为投掷线前侧，-Z 为摊位深处） */
export const RING_TOSS_PRIZES = Object.freeze([
  // 第一排（前排，Tier 1 y=0.08，z=+0.65，易）
  Object.freeze({
    id: 'soda_green',
    kind: 'soda',
    name: '青柠汽水瓶',
    tier: 1,
    reward: 18,
    x: -1.25,
    yBase: 0.08,
    z: 0.65,
    height: 0.34,
    captureR: 0.168,
    lipR: 0.25,
    colorHex: 0x10b981,
  }),
  Object.freeze({
    id: 'luosifen_1',
    kind: 'luosifen',
    name: '网红螺蛳粉桶',
    tier: 1,
    reward: 24,
    x: -0.42,
    yBase: 0.08,
    z: 0.65,
    height: 0.27,
    captureR: 0.162,
    lipR: 0.25,
    colorHex: 0xef4444,
  }),
  Object.freeze({
    id: 'soda_orange',
    kind: 'soda',
    name: '冰桔汽水瓶',
    tier: 1,
    reward: 18,
    x: 0.42,
    yBase: 0.08,
    z: 0.65,
    height: 0.34,
    captureR: 0.168,
    lipR: 0.25,
    colorHex: 0xf97316,
  }),
  Object.freeze({
    id: 'luosifen_2',
    kind: 'luosifen',
    name: '秘制红油粉桶',
    tier: 1,
    reward: 24,
    x: 1.25,
    yBase: 0.08,
    z: 0.65,
    height: 0.27,
    captureR: 0.162,
    lipR: 0.25,
    colorHex: 0xe11d48,
  }),
  // 第二排（中排，Tier 2 y=0.24，z=-0.25，中）
  Object.freeze({
    id: 'duck_1',
    kind: 'duck',
    name: '柳江毛绒鸭',
    tier: 2,
    reward: 36,
    x: -1.08,
    yBase: 0.24,
    z: -0.25,
    height: 0.34,
    captureR: 0.155,
    lipR: 0.25,
    colorHex: 0xfacc15,
  }),
  Object.freeze({
    id: 'goose_king',
    kind: 'goose',
    name: '摇摆大白鹅',
    tier: 2,
    reward: 78,
    swayAmp: 0.28,
    swaySpeed: 1.94,
    x: 0.0,
    yBase: 0.24,
    z: -0.25,
    height: 0.58,
    captureR: 0.15,
    lipR: 0.245,
    colorHex: 0xffffff,
  }),
  Object.freeze({
    id: 'duck_2',
    kind: 'duck',
    name: '柠檬毛绒鸭',
    tier: 2,
    reward: 36,
    x: 1.08,
    yBase: 0.24,
    z: -0.25,
    height: 0.34,
    captureR: 0.155,
    lipR: 0.25,
    colorHex: 0xfde047,
  }),
  // 第三排（后排，Tier 3 y=0.42，z=-1.10，稀有大奖）
  Object.freeze({
    id: 'miniev_pink',
    kind: 'miniev',
    name: '五菱樱粉车模',
    swayAmp: 0.16,
    swaySpeed: 1.25,
    tier: 3,
    reward: 110,
    x: -1.0,
    yBase: 0.42,
    z: -1.1,
    height: 0.30,
    captureR: 0.14,
    lipR: 0.25,
    colorHex: 0xf48fb1,
  }),
  Object.freeze({
    id: 'ninebot_box',
    kind: 'ninebot_box',
    name: '九号隐藏潮改礼盒',
    tier: 3,
    reward: 195,
    unlocksNinebotMod: true,
    swayAmp: 0.29,
    swaySpeed: 2.16,
    x: 0.0,
    yBase: 0.42,
    z: -1.1,
    height: 0.38,
    captureR: 0.114,
    lipR: 0.25,
    colorHex: 0xccf73a,
  }),
  Object.freeze({
    id: 'miniev_jade',
    kind: 'miniev',
    name: '五菱青釉车模',
    swayAmp: 0.16,
    swaySpeed: 1.45,
    tier: 3,
    reward: 110,
    x: 1.0,
    yBase: 0.42,
    z: -1.1,
    height: 0.30,
    captureR: 0.14,
    lipR: 0.25,
    colorHex: 0x34d399,
  }),
]);

export function getCarpetFloorY(lx, lz) {
  if (Math.abs(lx) > 2.08 || lz > 1.54 || lz < -1.62) return 0.01;
  if (lz > 0.28) return 0.08;
  if (lz > -0.68) return 0.24;
  return 0.42;
}

/** 计算给定时刻某奖品的实时局部 X 坐标（含 VIP 大白鹅晃头偏移，供 3D 网格与命中判定 1:1 共享） */
export function getPrizeLiveX(prize, swayTime = 0) {
  if (!prize) return 0;
  const amp = Number(prize.swayAmp) || 0;
  if (amp <= 0) return prize.x;
  const spd = Number(prize.swaySpeed) || 1.45;
  return prize.x + Math.sin(swayTime * spd) * amp;
}


export const AIM_MAX_YAW = 0.89;
export const GRAVITY = 9.8;
const ELEVATION = 0.84;

export function computeLaunchKinematics(yaw, power) {
  const speed = 1.83 + Math.min(1, Math.max(0, power)) * 3.54;
  const forward = speed * Math.cos(ELEVATION);
  return {
    p0x: Math.sin(yaw) * 0.44, p0y: 1.32, p0z: 1.72,
    vx: Math.sin(yaw) * forward, vy: speed * Math.sin(ELEVATION), vz: -Math.cos(yaw) * forward,
  };
}

// 预览和出手使用同一条抛物线。依次比较下降穿过奖品顶部、台阶和围挡的时间，
// 计算飞行期间的横移量。落地后的反弹只表现失手，不会把擦边变成第二次抽奖。
export function predictLandingPoint(yaw, power, swayTime = 0, collected) {
  const k = computeLaunchKinematics(yaw, power);
  const { p0x, p0y, p0z, vx, vy, vz } = k;
  const downAt = h => (vy + Math.sqrt(vy * vy + 2 * GRAVITY * (p0y - h))) / GRAVITY;
  const xAt = t => p0x + vx * t;
  const zAt = t => p0z + vz * t;
  const yAt = t => p0y + vy * t - 0.5 * GRAVITY * t * t;
  const side = Math.abs(vx) < 1e-9 ? Infinity : (2.01 - Math.abs(p0x)) / Math.abs(vx);
  const rear = (-1.54 - p0z) / vz;
  let t = Math.min(side, rear, downAt(0.03));
  let type = t === side ? 'side' : t === rear ? 'rear' : 'floor';
  // 从前往后三层，圈下缘触地或撞到下一层的立面就停止。
  for (const [z, h] of [[1.54, 0.08], [0.28, 0.24], [-0.68, 0.42]]) {
    const contact = Math.max((z - p0z) / vz, downAt(h + 0.02));
    if (contact < t) { t = contact; type = 'floor'; }
  }
  let target = null, offset = null;
  for (const spec of RING_TOSS_PRIZES) {
    if (collected?.has(spec.id)) continue;
    const impact = downAt(spec.yBase + spec.height + 0.02);
    if (impact > t) continue;
    const dx = xAt(impact) - getPrizeLiveX(spec, swayTime + impact);
    const dz = zAt(impact) - spec.z;
    const d = Math.hypot(dx, dz);
    if (d > spec.lipR) continue;
    t = impact;
    type = d <= spec.captureR ? 'capture' : 'edge';
    target = spec;
    offset = { dx, dz, d };
  }
  return { x:xAt(t), y:yAt(t), z:zAt(t), t, type, target, offset, k };
}

