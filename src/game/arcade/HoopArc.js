import { HOOP } from './ArcadePlan.js';

// 以米、秒为单位。篮板尺寸与双筐机模型对齐，0 是右筐，1 是左筐。
export const BALL_RADIUS = 0.125;
export const GRAVITY = 9.81;
export const POWER_SWISH_CENTER = 0.64;
export const POWER_BANK_CENTER = 0.79;
export const POWER_SWISH_MIN = 0.575;
export const POWER_SWISH_MAX = 0.705;
export const POWER_BANK_MIN = 0.735;
export const POWER_BANK_MAX = 0.845;
export const BALL_HZ = 180;
const STEP = 1 / BALL_HZ;
const BOUNCE = 0.54;

export function hoopTargets(station) {
  return [1,-1].map(side => ({
    rimX:station.x + side * HOOP.spacing, rimY:station.y + HOOP.y, rimZ:station.z + HOOP.z,
    boardX:station.x + side * HOOP.spacing, boardY:station.y + HOOP.boardY, boardZ:station.z + HOOP.boardZ,
    dirInX:0, dirInZ:1, rimRadius:HOOP.radius, boardW:1.55, boardH:1.04, boardHalfThick:0.045,
  }));
}

function solve(a, x, y, z, rise, out) {
  const apex = Math.max(a.y,y) + rise;
  const up = Math.sqrt(2 * (apex-a.y)/GRAVITY);
  const t = up + Math.sqrt(2 * (apex-y)/GRAVITY);
  out.x = (x-a.x)/t;
  out.y = GRAVITY * up;
  out.z = (z-a.z)/t;
  return t;
}

// 绿区和橙区在表盘上有足够的松手时间。实际速度连续插值，不把偏移投篮吸附到筐心。
const knots = [
  [0,0], [POWER_SWISH_MIN,0.630], [POWER_SWISH_CENTER,0.64], [POWER_SWISH_MAX,0.660],
  [POWER_BANK_MIN,0.752], [POWER_BANK_CENTER,0.776], [POWER_BANK_MAX,0.790], [1,1],
];
function calibratedPower(value) {
  for (let i=1; i<knots.length; i++) {
    const [x,y] = knots[i];
    if (value > x) continue;
    const [a,b] = knots[i-1];
    return b + (value-a)*(y-b)/(x-a);
  }
  return 1;
}
const swish = {}, bank = {};
export function shotArc(station, tr, power, aim, origin, velocity) {
  const dx = tr.rimX - station.line.x, dz = tr.rimZ - station.line.z;
  const distance = Math.hypot(dx,dz);
  origin.x = station.line.x + (dx * 0.36 - dz * 0.14) / distance;
  origin.z = station.line.z + (dz * 0.36 + dx * 0.14) / distance;
  origin.y = station.y + 1.82;
  const swishTime = solve(origin,tr.rimX,tr.rimY,tr.rimZ,0.86,swish);
  const face = tr.boardZ + tr.boardHalfThick + BALL_RADIUS;
  const reflection = face - (tr.rimZ - face) / BOUNCE;
  const bankTime = solve(origin,tr.rimX,tr.rimY + 0.04,reflection,1.08,bank);
  const p = calibratedPower(Math.max(0,Math.min(1,power)));
  let f = 0, scale = 1;
  if (p < POWER_SWISH_CENTER) scale = 0.62 + 0.38 * p / POWER_SWISH_CENTER;
  else if (p < POWER_BANK_CENTER) f = (p-POWER_SWISH_CENTER)/(POWER_BANK_CENTER-POWER_SWISH_CENTER);
  else {
    f = 1;
    scale = 1 + (p-POWER_BANK_CENTER) * 0.22 / (1-POWER_BANK_CENTER);
  }
  const vx = (swish.x + f * (bank.x-swish.x)) * scale;
  const vz = (swish.z + f * (bank.z-swish.z)) * scale;
  // 朝 -Z 投篮，屏幕右移对应 +X。
  velocity.x = vx * Math.cos(aim) - vz * Math.sin(aim);
  velocity.z = vx * Math.sin(aim) + vz * Math.cos(aim);
  velocity.y = (swish.y + f * (bank.y-swish.y)) * scale;
  return (swishTime + f * (bankTime - swishTime)) * Math.min(1,scale);
}

// 使用固定步长，低帧率与旁观端保持相同的打板、擦框和压哨判定。
export function advanceBall(b, elapsed, feedback) {
  b.remainder = (b.remainder || 0) + elapsed;
  while (b.remainder + 1e-10 >= STEP) {
    b.remainder -= STEP;
    const { targetRim:tr, hoopRef:s } = b;
    const beforeY = b.y, beforeZ = b.z;
    b.x += b.vx * STEP;
    b.z += b.vz * STEP;
    b.y += b.vy * STEP - 0.5 * GRAVITY * STEP * STEP;
    b.vy -= GRAVITY * STEP;
    if (!b.scored && !b.bouncedGround && !b.offBoard) {
      const face = tr.boardZ + tr.boardHalfThick + BALL_RADIUS;
      if (beforeZ >= face && b.z <= face && b.vz < 0 &&
          Math.abs(b.x - tr.boardX) <= tr.boardW * 0.5 + BALL_RADIUS * 0.65 &&
          Math.abs(b.y - tr.boardY) <= tr.boardH * 0.5 + BALL_RADIUS * 0.65) {
        b.z = face + (face-b.z) * BOUNCE;
        b.vx *= 0.92;
        b.vz *= -BOUNCE;
        b.vy *= 0.94;
        b.spinRate *= -0.6;
        if (!b.hitBoard) feedback?.('board', b);
        b.hitBoard = true;
      }
      const dx = b.x-tr.rimX, dz = b.z-tr.rimZ, height = b.y-tr.rimY;
      const radius = Math.hypot(dx,dz);
      if (Math.abs(height) < 0.155 && radius > 0.12 && radius < 0.40) {
        const distance = Math.hypot(radius-tr.rimRadius,height);
        const contact = 0.12;
        if (distance < contact && distance > 1e-5) {
          const normal = (radius - tr.rimRadius) / (radius * distance);
          const nx = dx * normal, ny = height / distance, nz = dz * normal;
          const overlap = contact-distance;
          b.x += nx * overlap;
          b.y += ny * overlap;
          b.z += nz * overlap;
          const speed = b.vx*nx + b.vy*ny + b.vz*nz;
          if (speed < 0) {
            b.vx -= 1.58 * speed * nx;
            b.vy -= 1.58 * speed * ny;
            b.vz -= 1.58 * speed * nz;
            b.hitRim = true;
            if (speed < -0.9) feedback?.('rim', b, -speed);
          }
        }
      }
      const plane = tr.rimY - 0.03;
      if (beforeY >= plane && b.y < plane && b.vy < -0.35 && Math.hypot(b.x-tr.rimX,b.z-tr.rimZ) <= 0.153) {
        b.scored = true;
        b.vx *= 0.34;
        b.vz *= 0.34;
        b.vy *= 0.72;
        feedback?.('score', b);
      }
    }

    // 装饰背板、侧网和回球斜面。碰到回球坡后不再参与记分。
    if (b.z < s.z-1.19 && b.vz < 0) {
      b.offBoard = true;
      b.z = s.z-1.19;
      b.vz *= -0.32;
    }
    if (b.z < s.z+1.72 && Math.abs(b.x-s.x)>2.03) {
      b.x = s.x + Math.sign(b.x-s.x)*2.03;
      b.vx *= -0.42;
    }
    const ramp = b.z <= s.z+1.83;
    const floor = b.groundY + (ramp ? 0.94 - (b.z-s.z)*0.145 : 0);
    if (b.y-BALL_RADIUS <= floor && b.vy < 0) {
      const impact = -b.vy;
      b.y = floor+BALL_RADIUS;
      if (!b.bouncedGround) {
        b.bouncedGround = true;
        if (!b.scored) feedback?.('miss',b);
      }
      b.vx *= 0.72;
      b.vz = ramp ? Math.max(0.92,b.vz * 0.8 + 0.48) : b.vz * 0.7;
      b.vy = impact > 0.62 ? impact * 0.46 : 0;
      b.spinRate *= 0.77;
      if (impact > 0.9) feedback?.('bounce', b, impact);
    }
    if (b.bouncedGround && b.z > s.z + 1.53) {
      b.z = s.z+1.53;
      b.vz = 0;
      b.returned = true;
      break;
    }
  }
}

