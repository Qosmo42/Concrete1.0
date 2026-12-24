import { arcFrame, expoArc, steel, silver, porcelain, honey, mint, ice } from './LiudongKit.js';

// 以中庭圆心展开 24 榀径向框架。首层收进留出步行雨廊，上檐分段折起。
// 两翼与主厅共用同一组弧线，因此远摄看不到独立方盒相交的接缝。
import { EXPO_STEP as step } from './LiudongPlan.js';
const up = [0, 1, 0],
  down = [0, -1, 0];
function shadeWing(parts, a, b, front, back, h0, h1, depth, edge) {
  const p = expoArc;
  const A = p(a, front, h0),
    B = p(b, front, h0),
    C = p(b, back, h1),
    D = p(a, back, h1);
  const E = p(a, front, h0 - depth),
    F = p(b, front, h0 - depth),
    G = p(b, back, h1 - depth),
    H = p(a, back, h1 - depth);
  const yaw = (a + b) * 0.5;
  const out = [-Math.sin(yaw), 0, Math.cos(yaw)];
  const below = parts(steel);
  parts(porcelain).pushQuad(A, B, C, D, up);
  below.pushQuad(E, F, G, H, down);
  parts(edge).pushQuad(A, E, F, B, out);
  below.pushQuad(
    C,
    G,
    H,
    D,
    out.map((n) => -n)
  );
  parts(silver).pushQuad(A, D, H, E, [-1, 0, 0]);
  parts(silver).pushQuad(B, C, G, F, [1, 0, 0]);
}

export function conventionCenter(k) {
  const { detail, block, glass, light, lights, screen, shell, solid } = k;
  const wingNames = [
    ['南厅   A', null, honey],
    ['中央展厅', null, ice],
    ['南厅   B', null, honey],
  ];
  const doors = ['柳 州 国 际 会 展 中 心', null, 0xffd183, 81];
  const english = ['LIUZHOU INTERNATIONAL CONVENTION & EXHIBITION CENTER', null, 0xffe6ab, 63];
  for (let i = -12; i < 12; i++) {
    const t = (i + 0.5) * step,
      p = arcFrame(t, 0);
    const a = i * step,
      b = (i + 1) * step;
    const w = (r) => r * 2 * Math.tan(step / 2) + 0.018;
    const bay = Math.abs(i + 0.5);
    const bayId = bay < 3 ? 1 : i < 0 ? 0 : 2;
    const gate = bay < 2 || Math.abs(bay - 8) < 1;
    const dim = bay > 10;
    const canopy = dim ? 189 : bay > 4 ? 186 : 182;
    const roofFront = bay > 7 ? 189 : bay > 4 ? 192 : 193;
    const rise = bay > 7 ? -1.45 : bay > 4 ? -1.06 : 0;
    const upper = 18.4 + rise;
    // 结构内核。蓝玻璃贴面由同一弧段导出。柱底穿过翼端缓坡，避免悬空。
    block(p, steel, 0, 7, -221.45, w(244), 15.6, 44.9);
    p.box(glass(0x437e99), 0, 8.41, -198.88, w(199), 14.36, 0.36);
    p.box(solid(steel), 0, 1.32, -199.05, w(199), 0.62, 0.78);
    p.box(glass(0x52889f), 0, 7.27, -243.99, w(244), 14.3, 0.3);
    p.box(detail(silver), 0, 12.04, -198.6, w(199), 0.234, 0.23);
    for (let m = 0; m < 5; m++) p.box(detail(steel), 0, 9.38 + 1.32 * m, -198.14, w(199), 0.39, 1.2);
    for (let j = -2; j <= 2; j++) {
      const x = (j * w(199)) / 5;
      p.box(detail(0x7c939d), x, 4.43, -198.62, 0.125, 6.92, 0.28);
      if (gate) {
        p.box(light(0xffecb1), x, 5.52, -198.558, 1.25, 0.091, 0.33);
        p.box(detail(porcelain), x - 0.12, 2.78, -198.37, 0.067, 0.74, 0.15);
      }
    }
    const q = arcFrame(a, 195);
    block(q, 0xc5c7be, 0, 4.24, 0, 0.56, 8.5, 0.62);
    q.box(detail(steel), 0, 0.79, 0, 0.71, 1.75, 0.76);
    q.box(light(honey), 0, 5.15, 0.314, 0.117, 5.11, 0.068);
    q.box(shell(steel), 0, 7.49, 1, 0.46, 0.51, 11.7);
    if (gate) lights.pool(p(0, 1.292, -193), 6.66, 7.8, 0xffb658, 0.9, p.yaw);
    if (bay < 1.6 || Math.abs(bay - 8) < 1.1) {
      p.box(light(0xffedb9), 0, 6.87, -198.32, w(199) - 0.32, 0.61, 0.174);
      p.box(detail(0x4b392a), 0, 6.87, -198.22, w(199) - 0.49, 0.498, 0.15);
      screen(p, 0, 6.884, -198.11, 4.3, 0.55, wingNames[bayId]);
    }
    // 入口挑檐、暖色下沿和线状泛光。
    shadeWing(shell, a, b, canopy, 203, 8.2, 8.97, 0.82, silver);
    p.box(light(0xffcf82), 0, 7.578, -canopy + 0.12, w(canopy), 0.163, 0.341);
    const lines = bay > 10 ? 2 : 4;
    for (let j = 0; j < lines; j++) {
      const r = canopy + 2.33 + j * 2.87;
      p.box(light(0xffe8a8), 0, 7.32 + 0.04 * (r - canopy), -r, w(r) * 0.58, 0.13, 0.13);
    }
    shadeWing(shell, a, b, roofFront, 221, upper - 1, upper + 1.1, 0.78, 0xb3c7cf);
    p.box(light(ice), 0, upper - 1.56, -roofFront + 0.091, w(roofFront), 0.101, 0.25);
    shadeWing(shell, a, b, 220, 248, 21.65, 20.67, 0.82, porcelain);
    p.box(shell(steel), 0, 16, -232, w(246), 9.3, 22.92);
    p.box(glass(0x324e5f), 0, 19.14, -220.37, w(221), 3.73, 0.27);
    p.box(light(mint), 0, 20.52, -220.028, w(220), 0.144, 0.27);
    const angle = Math.atan(2.1 / (221 - roofFront));
    for (let j = 0; j < 4; j++) {
      const r = roofFront + 3.15 + j * 5.93;
      const y = upper - 0.817 + (r - roofFront) * Math.tan(angle);
      const f = arcFrame(t, r);
      detail(0x7a878e).pushOrientedBox(...f(0, y, 0), 3.2, 0.207, 3.72, angle, f.yaw, 0);
      detail(0x43576a).pushOrientedBox(...f(0, y + 0.103, 0), 2.74, 0.16, 3.37, angle, f.yaw, 0);
      detail(0x9fb5c4).pushOrientedBox(...f(0, y + 0.189, 0), 0.09, 0.08, 3.37, angle, f.yaw, 0);
    }
    detail(0x9ea7ae).pushTube(expoArc(a, roofFront, upper - 0.99), expoArc(a, 221, upper + 1.13), 0.061, 5);
    if (i % 2 === 0) detail(steel).pushTube(p(-2.5, 8.12, -189), p(0, 14.73, -197), 0.114, 6);
  }
  const p = arcFrame(0, 180);
  p.box(shell(0x24333e), 0, 10.088, -1.61, 48, 3.98, 0.49);
  p.box(detail(silver), 0, 12.02, -1.61, 48.14, 0.17, 0.53);
  for (const x of [-22, -12, 0, 12, 22]) {
    p.box(shell(steel), x, 9.91, -2.77, 0.32, 3.38, 2.456);
  }
  screen(p, 0, 10.648, -1.301, 43.3, 2.84, doors);
  screen(p, 0, 8.988, -1.301, 44.8, 1.18, english);
}
