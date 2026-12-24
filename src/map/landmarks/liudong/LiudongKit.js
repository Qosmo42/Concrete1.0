import { LD_X, LD_Z, LD_Y, EXPO_X, EXPO_Z, plazaY } from './LiudongPlan.js';
import { streetFrame, streetParts, signs, streetAtlas } from '../../urban/StreetKit.js';
import { createLightPools } from '../../urban/StreetLight.js';
import { streetCameraBox } from '../../urban/StreetCamera.js';
import { curtainWalls } from '../../urban/CurtainWalls.js';

export const localPoint = (u, h, v) => [LD_X + u, LD_Y + h, LD_Z + v];
export const groundFrame = (u, v, yaw = 0) => streetFrame(LD_X + u, plazaY(u, v), LD_Z + v, yaw);
export const expoArc = (a, r, h) => localPoint(EXPO_X + r * Math.sin(a), h, EXPO_Z - r * Math.cos(a));
export const arcFrame = (a, r) => streetFrame(...expoArc(a, r, 0), -a);
export const steel = 0x243343,
  steelBlue = 0x496774,
  porcelain = 0xe8e7df,
  silver = 0xacb6bd;
export const honey = 0xffc572,
  mint = 0x5af1f1,
  ice = 0xd8f7ff;

export function liudongKit(group, lib) {
  const floor = streetFrame(LD_X, LD_Y, LD_Z);
  const solid = streetParts(),
    detail = streetParts(),
    light = streetParts(),
    lights = createLightPools(lib);
  const shell = streetParts(),
    glass = curtainWalls(lib);
  const labels = [];
  function screen(p, u, h, d, w, height, art) {
    labels.push([p.face(u, h, d, w, height), art]);
  }
  function block(p, tone, x, h, z, w, height, depth, camera = true) {
    p.box(solid(tone), x, h, z, w, height, depth);
    if (camera) streetCameraBox(lib, ...p(x, h - height / 2, z), p.yaw, w, height, depth);
  }
  function install() {
    // 实体和高架檐口按碰撞分层。人在连廊下可正常行走，墙、柱、桌椅都参与障碍栅格。
    solid.finish(group, 'LiudongBases', lib, { fill: 0.193 }, { obstacle: true, thin: true, shadow: true });
    glass.install(group, 'LiudongWallGlazing');
    shell.finish(group, 'LiudongSkins', lib, { day: 0.15, fill: 0.264, tint: 0xb3d2ef }, { shadow: true });
    detail.finish(group, 'LiudongDetail', lib, { day: 0.156, fill: 0.298, tint: 0xd0ecff });
    light.finish(group, 'LiudongLamps', lib, { day: 0.38, fill: 1.66, tint: 0xffffff });
    lights.finish(group, 'LiudongPools');
    if (labels.length) lettering(group, lib, labels);
  }
  return { lib, group, floor, solid, shell, detail, glass, light, lights, screen, block, install };
}

function lettering(group, lib, labels) {
  const rows = [...new Set(labels.map((l) => l[1]))];
  const w = 1024,
    h = 96,
    H = h * rows.length,
    parts = signs(w, H);
  for (const [face, row] of labels) parts.face(face, [0, h * rows.indexOf(row), w, h]);
  const texture = streetAtlas(w, H, (g) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    rows.forEach(([title, fill, ink = 0xffffff, size = 74], i) => {
      const y = i * h;
      if (fill != null) {
        g.fillStyle = '#' + fill.toString(16).padStart(6, '0');
        g.fillRect(0, y, w, h);
      }
      g.font = '900 ' + size + 'px "PingFang SC","Microsoft YaHei",Arial,sans-serif';
      g.fillStyle = 'rgba(12,24,44,.8)';
      g.fillText(title, w / 2 + 2, y + 53, w - 14);
      g.fillStyle = '#' + ink.toString(16).padStart(6, '0');
      g.fillText(title, w / 2, y + 49, w - 14);
    });
  });
  const mesh = parts.finish(group, 'LiudongTitles', lib, texture, { day: 0.34, fill: 1.31, tint: 0xfff5e4 });
  if (mesh) mesh.material.alphaTest = 0.46;
}
