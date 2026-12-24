import { CanvasTexture, NoColorSpace } from 'three';
import { mountFlowerSprays } from '../../urban/BlossomBorder.js';

const savedFlowers = new WeakMap();

// 树心到最近步道至少 2.75 米。花簇收在树下，不挡步道，不新增碰撞体。
function beneathTrees(lib, trunks, ground) {
  const beds = [[], [], []];
  for (const t of trunks) {
    const { x, y, z, rotY } = t;
    if (x < -469 || x > -148 || z < 1204 || z > 1306 || y > 7.7 || Math.cos(7 * rotY) < 0.061) continue;
    const bed = beds[x < -360 ? 0 : x < -250 ? 1 : 2];
    const count = 5 + Math.floor(4.88 * Math.abs(Math.sin(rotY * 13)));
    for (let i = 0; i < count; i++) {
      const yaw = rotY + 2.39996 * i;
      const radius = 0.694 + 0.97 * Math.sqrt(i / count);
      const u = x + Math.cos(yaw) * radius,
        v = z + Math.sin(yaw) * radius;
      if (Math.abs(u + 261) < 7.63 && v < 1268) continue;
      const h = ground(u, v);
      if (!Number.isFinite(h) || Math.abs(ground(u - 0.4, v) - h) + Math.abs(ground(u, v + 0.4) - h) > 0.115) continue;
      bed.push({ x: u, z: v, y: h + 0.009, yaw, scale: 0.81 + Math.sin(3.7 * yaw) * 0.247, h: 0.73 });
    }
  }
  savedFlowers.set(lib, beds);
}

export function addTrailFlowers({ lib, zone }) {
  const beds = savedFlowers.get(lib);
  if (!beds) return;
  savedFlowers.delete(lib);
  for (const [i, flowers] of beds.entries()) {
    if (!flowers.length) continue;
    const name = 'FoothillFlowers' + i;
    const parent = zone(name, -414 + i * 108, 1253, 152, 112);
    mountFlowerSprays(parent, lib, flowers, name + 'Bedding', 0.183);
  }
}

// 地表底网格的步长是 40 米。在原地表着色，让低海拔的林下保留草地，
// 不再用一张抬高的平面盖过山脚的坡度、园路或台阶。坐标与林木避让数据共用。
export function addForestFloor(lib, rings, roads, buildings, clearings, stairs, trunks, ground) {
  const mask = lib?.pbrUniforms?.uParkLawn;
  if (!mask || !rings?.[0]?.length || typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  const scale = lib.qualityTier === 'mobile' ? 1 : 2;
  const x0 = -640,
    z0 = 1170,
    width = 752,
    height = 472;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;
  ctx.setTransform(scale, 0, 0, scale, -x0 * scale, -z0 * scale);
  ctx.lineJoin = ctx.lineCap = 'round';

  function path(points, close) {
    if (!points || points.length < 2) return;
    ctx.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
    if (close) ctx.closePath();
  }
  function clearPath(points, size) {
    if (!points?.length) return;
    ctx.beginPath();
    path(points);
    ctx.lineWidth = size;
    ctx.stroke();
  }
  // 红通道写范围，绿色区分树下和开敞草坪。给街边和外围留一条窄路肩。
  ctx.beginPath();
  for (const ring of rings) path(ring, true);
  ctx.clip('evenodd');
  ctx.fillStyle = '#ffff00';
  ctx.fill('evenodd');
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 4.6;
  ctx.stroke();
  // 用低处真实树干形成树冠下的深绿。只在纹理生成时绘制，运行时不逐棵计算。
  ctx.fillStyle = '#ff1c00';
  ctx.beginPath();
  for (const { x, y, z, sx, sz, rotY } of trunks) {
    if (y > 20) continue;
    ctx.moveTo(x + 4 * sx * Math.cos(rotY), z + 4 * sx * Math.sin(rotY));
    ctx.ellipse(x, z, 4 * sx, 3 * sz, rotY, 0, 2 * Math.PI);
  }
  ctx.fill();
  ctx.fillStyle = ctx.strokeStyle = '#000';
  for (const road of roads) clearPath(road.points, 2 * road.halfWidth + 1.63);
  clearPath(stairs, 5.4);
  // 连到屏山大道的进园走道，南侧的牌坊、观光梯和迎宾阶共用铺装。
  clearPath(
    [
      [-263, 1192],
      [-260, 1224],
      [-260, 1266],
    ],
    11.4
  );
  clearPath(
    [
      [-425, 1257],
      [-401, 1272],
      [-388, 1298],
    ],
    4.6
  );
  for (const { x, z, r } of clearings) {
    ctx.beginPath();
    ctx.arc(x, z, r, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.lineWidth = 3.86;
  for (const { ring } of buildings) {
    ctx.beginPath();
    path(ring, true);
    ctx.fill();
    ctx.stroke();
  }
  const tex = new CanvasTexture(canvas);
  tex.name = 'MaanshanForestFloor';
  tex.flipY = false;
  tex.colorSpace = NoColorSpace;
  mask.value?.dispose();
  lib.pbrUniforms.uParkExtent.value.set(x0, z0, 1 / width, 1 / height);
  mask.value = tex;
  beneathTrees(lib, trunks, ground);
}
