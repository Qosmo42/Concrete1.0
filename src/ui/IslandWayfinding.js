// Rotating inset for a pedestrian on the island. Keep the normal HUD arrow,
// zoom, waypoint and multiplayer markers in world space above this layer.
import { ISLAND_FRAME as F } from '../map/landmarks/luobozhou-sunset-bar/IslandFrame.js';
import { DICE_TABLE_SPECS, POOL_TABLES } from '../map/landmarks/luobozhou-sunset-bar/ClubTables.js';
import {
  BOWL,
  EAST_BAYS,
  GALLERY,
  LAGOON,
  JUMP,
  SLIDE_LENGTH,
  flumeAt,
  inLagoon,
} from '../map/landmarks/luobozhou-sunset-bar/ClubPlan.js';
import { RIVER_ROUTES, VILLA_SPECS, waterHouseAt } from '../map/landmarks/luobozhou-sunset-bar/RiverPlan.js';

export function islandSpot(p) {
  const { lx: x, ly: y, lz: z } = F.worldToLocal(p.x, p.y, p.z);
  if (z > 99) return '登岛码头';
  if (y < 1.5 && x > 3.6 && x < 12 && z > -17.35 && z < -9.3) return '八号球房';
  for (const t of DICE_TABLE_SPECS) {
    if (Math.abs(y - t.ly) < 1.35 && (x - t.lx) ** 2 + (z - t.lz) ** 2 < 2.87 ** 2) return t.name;
  }
  const cape = F.ZONES.northLighthouse;
  if (z < -120 || Math.hypot(x - cape.cx, z - cape.cz) <= cape.radius) return '北岬灯塔';
  if (z < -83) return x < -21 ? '江畔秋千' : '北岸';
  if (x > 31 && z < 9) {
    const s = waterHouseAt(x, z);
    if (s) return s.no + ' · ' + s.theme;
    if (x > 80) return '望江台';
    if (z < -68 || (x > 55 && x < 60 && z < -66)) return '月弯桥';
    return x > 60 ? '江面栈道' : '水屋栈桥';
  }
  if (x > 22 && z < -74) return '月弯桥';
  if (x >= 16 && x <= 31 && z >= -72 && z <= 9) {
    for (const bay of EAST_BAYS) if (Math.abs(z - bay.z) < 3.15 && Math.abs(x - bay.x) < 2.94) return bay.label;
    return '东岸卡座';
  }
  if (x >= -36.35 && x < -29 && z < -21.15 && z > -50.85) return '沿江后台';
  if (x < -14 && z < -30 && z > -42) return '紫荆舞台';
  if (y > 2.7 && z < 12 && x > -30 && x < 17 && z > -60) return '紫荆环廊';
  if (y > 2.8 && z >= 21 && z <= 37 && Math.abs(x - JUMP.x) < 2.8) return '西翼跳台';
  if (y > 1 && z > 33.4 && z < 43 && x > -18 && x < -8) return '水滑道';
  if (inLagoon(x, z)) return z < LAGOON.front ? '水帘洞' : '月落潭';
  if (x >= -19.8 && x <= -13 && z >= 10 && z <= 27 && y < 2.65) return '水帘洞吧';
  if (z >= 12 && z < 45 && x > -26 && x < 13) return y > 2.6 ? '落日露台' : '落日主吧';
  if (z > 44 && z < 72 && Math.abs(x) < 25) return '无边泳池';
  if (Math.hypot(x - BOWL.x, z - BOWL.z) < BOWL.radius + 0.6) return '紫荆舞池';
  if (z > -20 && z < 12 && x > -11 && x < 12) return '夜航里';
  if (x < -10 && z > -10 && z < 11) return '篝火沙滩';
  return '萝卜洲';
}

const scale = 3,
  x0 = -50,
  z0 = -170;
function buildInset(upper) {
  const c = document.createElement('canvas');
  c.width = 148 * scale;
  c.height = 324 * scale;
  const ctx = c.getContext('2d');
  ctx.scale(scale, scale);
  ctx.translate(-x0, -z0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const ink = '#364065',
    pool = '#3ed6da',
    gold = '#ffbc43',
    lamp = '#fa666c';
  function line(points, w, color) {
    ctx.beginPath();
    for (const [x, z] of points) ctx.lineTo(x, z);
    ctx.lineWidth = w;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  function deck(points, w, color = '#ffda8d') {
    line(points, w + 1.35, ink);
    line(points, w, color);
  }
  function disc(x, z, r, color) {
    ctx.beginPath();
    ctx.arc(x, z, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function block(x, z, w, d, color, rot = 0) {
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(-rot);
    ctx.fillStyle = color;
    ctx.fillRect(-w / 2, -d / 2, w, d);
    ctx.restore();
  }
  ctx.beginPath();
  for (const [x, z] of F.LOCAL_POLYGON) ctx.lineTo(x, z);
  ctx.closePath();
  ctx.fillStyle = '#f9ebc7';
  ctx.fill();
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = '#f9fafc';
  ctx.stroke();
  const pier = F.ZONES.pier;
  for (const [pad, color] of [[1.35, ink], [0, '#ffda8d']]) {
    block((pier.minX + pier.maxX) / 2, (pier.minZ + pier.maxZ) / 2,
      pier.maxX - pier.minX + pad, pier.maxZ - pier.minZ + pad, color);
    for (const b of pier.branches) block(b.lx, b.lz, b.halfW * 2 + pad, b.halfL * 2 + pad, color);
  }
  block(0.1, 57.4, 35.4, 25.6, pool);
  for (const x of [-5.8, 5.8])
    deck(
      [
        [x, 44],
        [x, 72],
      ],
      2.3,
      '#fffaf0'
    );
  block(-0.15, 28.1, 24.5, 30, '#cf9572');
  block(-0.15, 28.1, 18.5, 22, '#f5bb89');
  const { left, right, front, end, cave, throatL } = LAGOON;
  block((left + right) / 2, (front + end) / 2, right - left, end - front, pool);
  block((throatL + right) / 2, (cave + front) / 2, right - throatL, front - cave, pool);
  block(-16.375, 22.4, 5.75, 9.5, '#357f9a');
  block(-17, 2.2, 7.8, 7.8, '#ff9263');
  for (const x of [-6.2, 7.8]) {
    block(x, -2.9, 8.4, 11.15, ink);
    block(x, -13.22, 8.4, 8.35, x > 0 ? '#6e8999' : '#745877');
  }
  deck(
    [
      [-24.5, -30],
      [-33.6, -30],
      [-33.6, -42],
      [-24.5, -42],
    ],
    4
  );
  block(-33.15, -36, 6.3, 29.6, '#5089a8');
  block(-31.7, -90, 9, 3, '#558aaf');
  block(-34.7, -90, 3, 4.8, lamp);
  for (const bay of EAST_BAYS) block(bay.x, bay.z, 4.9, 5.4, ink, bay.yaw);
  block(-21, -36, 17, 13, ink);
  block(-19, -36, 7.2, 9, '#dd6991');
  for (const [r, col] of [
    [BOWL.radius + 1, ink],
    [BOWL.radius, lamp],
    [BOWL.inner, '#753d88'],
    [3, '#ff9bc5'],
  ]) {
    disc(BOWL.x, BOWL.z, r, col);
  }
  for (const route of RIVER_ROUTES) deck(route.points, route.width);
  for (const s of VILLA_SPECS) {
    block(s.x, s.z, 9.25, 8.25, ink, s.yaw);
    block(s.x, s.z, 7.15, 6.1, s.no === '03' || s.no === '06' ? lamp : '#fff5e4', s.yaw);
  }
  disc(83.75, -27.5, 4.46, ink);
  disc(83.75, -27.5, 3.34, gold);
  const { cx, cz, radius } = F.ZONES.northLighthouse;
  block(cx - 20.75, cz, 14.5, 8.4, '#7995d5');
  block(cx, cz + 23, 8, 18, '#99b5e4');
  disc(cx, cz, radius, '#86a4df');
  disc(cx, cz, radius - 1.2, '#e7ecff');
  disc(cx, cz, 7.72, ink);
  disc(cx, cz, 5.45, '#4fe6ff');
  disc(cx, cz, 3.86, ink);
  disc(cx, cz, 2.35, '#ff5ca9');
  const line2 = [
    [GALLERY.west, 24],
    [GALLERY.west, -22.2],
    [BOWL.x, -22.2],
  ];
  for (let j = 1; j <= 26; j++) {
    const a = Math.PI / 2 - (Math.PI * j) / 26;
    line2.push([BOWL.x + 13.8 * Math.cos(a), BOWL.z + 13.8 * Math.sin(a)]);
  }
  line2.push([-17, -49.8]);
  ctx.globalAlpha = upper ? 1 : 0.62;
  for (const path of [
    line2,
    [
      [JUMP.x, JUMP.end],
      [JUMP.x, 24],
      [-9.45, 24],
      [-9.45, 38],
    ],
    [
      [-2, -62.4],
      [-2, -49.8],
    ],
    [
      [-1.26, -22.2],
      [-1.26, -9.6],
    ],
    [
      [-27.5, -49.8],
      [-17, -49.8],
    ],
    [
      [-16.95, 24],
      [-16.95, 11.2],
    ],
  ])
    deck(path, upper ? 3.75 : 2.58, upper ? gold : '#fdcd81');
  deck(
    Array.from({ length: 15 }, (_, i) => flumeAt((SLIDE_LENGTH * i) / 14)),
    2.28,
    pool
  );
  for (const [x, z] of [
    [-1.26, -9.6],
    [-2, -62.4],
    [-27.5, -49.8],
    [-16.95, 11.2],
    [-8.65, 28],
    [8.65, 28],
  ]) {
    disc(x, z, 2.5, ink);
    disc(x, z, 1.55, '#fff');
  }
  // Paint the same physical tables here once per floor, not on every HUD tick.
  if (!upper) {
    for (const t of POOL_TABLES) {
      block(t.lx, t.lz, 3.04, 5.56, '#162439');
      block(t.lx, t.lz, 2, 4.48, '#20d8aa');
      disc(t.lx, t.lz + 1, 0.59, '#fff');
    }
  }
  for (const { lx, ly, lz } of DICE_TABLE_SPECS) {
    if ((ly > 2.7) !== Boolean(upper)) continue;
    block(lx, lz, 5.96, 5.96, ink);
    block(lx, lz, 4.58, 4.58, '#fff');
    disc(lx, lz, 0.62, '#d12760');
    for (const side of [-1, 1]) disc(lx + side * 1.34, lz - side * 1.34, 0.6, ink);
  }
  return c;
}
const insets = [null, null];
export function drawIslandInset(ctx, p, ppm, r, rot, upper) {
  const i = Number(upper);
  const image = insets[i] || (insets[i] = buildInset(upper));
  const { lx, lz } = F.worldToLocal(p.x, p.y, p.z);
  ctx.save();
  ctx.beginPath();
  ctx.arc(r, r, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(r, r);
  ctx.rotate(rot - F.ISLAND_YAW);
  ctx.scale(ppm, ppm);
  ctx.drawImage(image, x0 - lx, z0 - lz, image.width / scale, image.height / scale);
  ctx.restore();
}
