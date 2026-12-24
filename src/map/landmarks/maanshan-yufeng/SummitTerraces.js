// 马鞍山看台的平面和踏步。模型、角色和游人共用，原点是木台中轴上 r=32 的位置。
export const TIER1_DECK_Y = 178.6;
export const TEA_BAR_Y = 178.8;
export const AMPHI_Y_A = 179.6;
export const AMPHI_Y_B = 180.4;
export const AMPHI_Y_C = 181.2;
export const LINGYUN_FLOOR_Y = 181.6;
export const AMPHITHEATER = {
  x: -275,
  z: 1453.5,
  yaw: 0.06,
  focus: -32,
  halfAngle: 0.41,
  divisions: 18,
  tiers: [
    { rIn: 24, rOut: 29.5, y: AMPHI_Y_A, bench: true },
    { rIn: 29.5, rOut: 35, y: AMPHI_Y_B, bench: true },
    { rIn: 35, rOut: 40.3, y: AMPHI_Y_C, bench: false },
  ],
};
const { x: cx, z: cz, yaw, focus, halfAngle, tiers } = AMPHITHEATER;
const c = Math.cos(yaw),
  s = Math.sin(yaw);

export function amphitheaterPoint(r, angle = 0) {
  return [cx + focus * s + Math.sin(angle + yaw) * r, cz + focus * c + Math.cos(angle + yaw) * r];
}

function flight(a, b, y0, y1, w, stepCount, cheekWidth, cheekHeight, cheekEndPullback) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    length = Math.hypot(dx, dz);
  return {
    a,
    b,
    y0,
    y1,
    w,
    stepCount,
    cheekWidth,
    cheekHeight,
    cheekEndPullback,
    length,
    ux: dx / length,
    uz: dz / length,
  };
}

const point = amphitheaterPoint;
export const TERRACE_STAIRS = [
  flight(point(19.6), point(23.96), TIER1_DECK_Y, AMPHI_Y_A, 5.4, 6, 0.24, 0.22, 0.22),
  flight(point(27.6), point(29.46), AMPHI_Y_A, AMPHI_Y_B, 4.8, 5, 0.24, 0.22, 0.16),
  flight(point(33.1), point(34.96), AMPHI_Y_B, AMPHI_Y_C, 4.8, 5, 0.24, 0.22, 0.14),
  flight(point(19.6, -0.34), point(23.96, -0.34), TIER1_DECK_Y, AMPHI_Y_A, 3.6, 6, 0.24, 0.22, 0.14),
  flight([-264.12, 1444.2], [-265.06, 1444.66], 179.4, AMPHI_Y_A, 2.8, 2, 0, 0, 0),
  flight([-261.8, 1441.96], [-261.8, 1439.2], 179.4, TIER1_DECK_Y, 3.4, 5, 0.22, 0.2, 0.04),
  flight([-258, 1455.8], [-260.35, 1455.3], LINGYUN_FLOOR_Y, AMPHI_Y_C, 3, 3, 0.26, 0.24, 0.06),
];

// 保留中间各踏面上的脚感，只在交界处插值，吸收踏面渲染预留的伸缩缝。
export function stepHeight(stair, x, z) {
  const { a, ux, uz, length, w, y0, y1, stepCount, cheekWidth } = stair;
  const dx = x - a[0],
    dz = z - a[1],
    along = dx * ux + dz * uz;
  if (along < -0.16 || along > length + 0.18 || Math.abs(dx * uz - dz * ux) > w * 0.5 + cheekWidth + 0.025) return null;
  const stride = length / (stepCount - 1),
    k = Math.min(stepCount - 1, Math.max(0, Math.round(along / stride)));
  const blend = Math.max(0, Math.min(1, 0.5 + (along - k * stride) / Math.min(0.23, stride * 0.69)));
  return y0 + ((y1 - y0) * (k + blend)) / stepCount;
}

// 剧场两翼草坡及步行区。控制点同时决定三角面与步行高度。
export const LAWN_PROFILE = [
  [1433, 178.515],
  [1441.25, 178.515],
  [1451.12, 179.493],
  [1456.66, 180.326],
  [1462.6, 181.118],
];

export function summitLawnHeight(z) {
  const profile = LAWN_PROFILE;
  if (z <= profile[0][0]) return profile[0][1];
  for (let i = 1; i < profile.length; i++) {
    const [end, top] = profile[i];
    if (z <= end) {
      const [start, base] = profile[i - 1];
      return base + ((top - base) * (z - start)) / (end - start);
    }
  }
  return profile[profile.length - 1][1];
}

function surface(y, zone, surfaceName) {
  return { y, surfaceType: 'scenic_deck', zone, surfaceName };
}

export function sampleTerraces(x, z) {
  if (z >= 1438.95 && x >= -294 && x <= -247) {
    for (const flight of TERRACE_STAIRS) {
      const h = stepHeight(flight, x, z);
      if (h !== null) return surface(h, 'stone_steps', '马鞍山顶石阶');
    }

    if (Math.hypot(x + 253.5, z - 1456.5) <= 4.65) return surface(LINGYUN_FLOOR_Y, 'lingyun', '马鞍山凌云阁');
    if (x >= -264.3 && x <= -259.42 && z >= 1441.85 && z <= 1445.6)
      return surface(179.4, 'saddle_link', '马鞍山顶登山口');

    // 扇面按与模型相同的 18 段弦长校正内外径，避免阶沿两侧的高度误差。
    const dx = x - cx,
      dz = z - cz;
    const u = dx * c - dz * s,
      v = dx * s + dz * c - focus,
      a = Math.atan2(u, v);
    if (Math.abs(a) <= halfAngle + 0.001) {
      const pitch = (2 * halfAngle) / AMPHITHEATER.divisions;
      const rel = ((a + halfAngle) % pitch) - pitch * 0.5;
      const r = (Math.hypot(u, v) * Math.cos(rel)) / Math.cos(pitch * 0.5);
      if (r >= tiers[0].rIn - 0.038) {
        for (let i = 0; i < tiers.length; i++) {
          if (r <= tiers[i].rOut + 0.001)
            return surface(tiers[i].y, 'tier2_' + (i + 1), '马鞍山云端阶梯剧场·' + '一二三'[i] + '阶');
        }
      }
    }
  }
  if (x >= -259.42 && z > 1436.8 && z < 1445.5) return surface(178.515, 'approach', '马鞍山东翼步道');
  if (z >= 1441.2 || (z > 1434.2 && x < -299)) return surface(summitLawnHeight(z), 'saddle_link', '马鞍山顶林荫坡');
  return null;
}
