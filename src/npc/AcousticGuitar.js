import * as THREE from 'three';
import { mergeWithVertexColors } from '../player/ProceduralAssetUtils.js';

// 琴桥、音孔和琴颈都按琴身的局部轴线制作。用这一变换也能求两只手在胸骨空间的目标点。
const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.049, 0.323));
const center = new THREE.Vector3(-0.082, -0.115, 0.223);
export const onStrings = (v, x, y, z) => v.set(x, y, z).applyQuaternion(tilt).add(center);

// 小圆肩民谣琴。合并包边、护板、弦钮和背带，三处街演共用一个网格原型。
export function makeGuitar() {
  const parts = [];
  const put = (geo, color, x, y, z) => {
    geo.translate(x, y, z).applyQuaternion(tilt).translate(center.x, center.y, center.z);
    parts.push({ geo, color, disposeSource: true });
  };
  const box = (color, x, y, z, w, h, d) => put(new THREE.BoxGeometry(w, h, d), color, x, y, z);
  const disc = (color, x, y, z, r, count = 24) => put(new THREE.CircleGeometry(r, count), color, x, y, z);
  const wood = 0x9e4528,
    neck = 0x48272b,
    ivory = 0xffedbe,
    gold = 0xe7b062;
  const shape = new THREE.Shape();
  shape.moveTo(-0.302, 0);
  shape.bezierCurveTo(-0.302, 0.192, -0.207, 0.233, -0.077, 0.18);
  shape.bezierCurveTo(0.027, 0.135, -0.001, 0.108, 0.114, 0.144);
  shape.bezierCurveTo(0.221, 0.176, 0.259, 0.094, 0.259, 0);
  shape.bezierCurveTo(0.259, -0.094, 0.221, -0.176, 0.114, -0.144);
  shape.bezierCurveTo(-0.001, -0.108, 0.027, -0.135, -0.077, -0.18);
  shape.bezierCurveTo(-0.207, -0.233, -0.302, -0.192, -0.302, 0);
  put(new THREE.ExtrudeGeometry(shape, { depth: 0.105, bevelEnabled: false, curveSegments: 7 }), wood, 0, 0, -0.0525);
  for (const [s, z, col] of [
    [1, 0.053, ivory],
    [0.965, 0.054, neck],
    [0.942, 0.055, 0xf0aa53],
  ]) {
    put(new THREE.ShapeGeometry(shape, 7).scale(s, s, 1), col, 0, 0, z);
  }
  for (const [i, r] of [0.076, 0.071, 0.066, 0.061].entries())
    disc([neck, ivory, wood, 0x291822][i], 0.022, 0, 0.056 + i * 0.0007, r);
  disc(0x71352e, 0.059, -0.093, 0.057, 0.038, 12);
  box(neck, -0.149, 0, 0.061, 0.041, 0.151, 0.011);
  box(ivory, -0.152, 0, 0.068, 0.008, 0.103, 0.005);
  box(wood, 0.467, 0, 0.024, 0.441, 0.069, 0.061);
  box(neck, 0.392, 0, 0.059, 0.56, 0.081, 0.015);
  box(ivory, 0.676, 0, 0.064, 0.012, 0.086, 0.011);
  box(wood, 0.762, 0, 0.035, 0.166, 0.093, 0.042);
  box(neck, 0.759, 0, 0.059, 0.165, 0.088, 0.008);
  for (let i = 1; i <= 15; i++) {
    const x = 0.676 - 0.824 * (1 - 2 ** (-i / 12));
    box(gold, x, 0, 0.067, 0.004, 0.079, 0.001);
    if (i === 3 || i === 5 || i === 7 || i === 12) disc(ivory, x + 0.014, 0, 0.068, 0.006, 8);
  }
  for (let i = 0; i < 6; i++) {
    const y = (i - 2.5) * 0.011,
      peg = 0.711 + Math.floor(i / 2) * 0.048;
    box(ivory, 0.301, y, 0.071, 0.913, 0.002, 0.002);
    box(gold, peg, i % 2 ? 0.048 : -0.048, 0.037, 0.009, 0.036, 0.01);
    box(ivory, peg, i % 2 ? 0.07 : -0.07, 0.037, 0.029, 0.019, 0.014);
    disc(gold, peg, i % 2 ? 0.023 : -0.023, 0.064, 0.012, 8);
  }
  // 背带绕过肩膀，正面接在琴颈根部。
  const path = [
    [-0.365, -0.206, 0.193],
    [-0.244, -0.168, -0.136],
    [0.143, 0.204, -0.155],
    [0.143, 0.281, -0.061],
    [0.147, 0.28, 0.078],
    [0.149, 0.172, 0.152],
    [0.144, -0.025, 0.214],
  ];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 1; i < path.length; i++) {
    const a = new THREE.Vector3(...path[i - 1]),
      b = new THREE.Vector3(...path[i]);
    const geo = new THREE.BoxGeometry(0.047, a.distanceTo(b) + 0.017, 0.019);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize()));
    geo.translate(...a.lerp(b, 0.5).toArray());
    parts.push({ geo, color: neck, disposeSource: true });
  }
  return mergeWithVertexColors(parts, { name: 'RiverAcoustic' });
}
