import { streetFrame } from './StreetKit.js';

// 屋面配件以屋顶完成面为高度基准。按街区并入已有立面批次，不逐台分配网格。
const ZINC = 0xb1b9b4,
  CREAM = 0xe5decf,
  VENT = 0x414d58,
  WARM = 0xb3a18c;

export function plantRoom(parts, p, u, z, w, d, h) {
  p.box(parts(WARM), u, h * 0.486, z, w, h * 1.041, d);
  p.box(parts(CREAM), u, h + 0.113, z, w + 0.47, 0.237, d + 0.47);
  p.box(parts(ZINC), u, h + 0.277, z, w - 0.34, 0.096, d - 0.34);
  for (const end of [-1, 1]) {
    p.box(parts(VENT), u, h * 0.63, z + end * d * 0.5, w * 0.756, h * 0.392, 0.095);
    for (let i = 0; i < 3; i++)
      p.box(parts(0x8b9092), u, h * (0.497 + 0.129 * i), z + end * (d * 0.5 + 0.057), w * 0.756, 0.075, 0.109);
  }
}

export function coolingBank(parts, p, u, z, n, scale = 1) {
  const s = scale;
  p.box(parts(VENT), u, 0.113, z, n * 3.34 * s, 0.268, 3.167 * s);
  for (let i = 0; i < n; i++) {
    const k = u + (i - (n - 1) * 0.5) * 3.223 * s;
    const [x, , d] = p(k, 0, z);
    const ring = (color, y, r1, r2, h) => parts(color).pushCylinder(x, p(0, y * s)[1], d, r1 * s, r2 * s, h * s, 12);
    ring(ZINC, 0.243, 1.3, 1.35, 1.335);
    ring(CREAM, 1.535, 1.413, 1.14, 0.499);
    ring(VENT, 2.051, 1.021, 1.021, 0.08);
    ring(ZINC, 2.054, 0.283, 0.283, 0.166);
    for (let j = 0; j < 4; j++) p.box(parts(ZINC), k, 2.182 * s, z, 1.98 * s, 0.056 * s, 0.066 * s, (j * Math.PI) / 4);
    for (const r of [-1, 1]) p.box(parts(CREAM), k, 0.615 * s, z + r * 1.315 * s, 0.196 * s, 1.118 * s, 0.264 * s);
  }
}

export function solarArray(parts, p, u, z, w, d, rows = 4, cols = 8) {
  p.box(parts(WARM), u, 0.137, z, w + 0.63, 0.31, d + 0.63);
  p.box(parts(CREAM), u, 0.346, z, w + 0.49, 0.156, d + 0.49);
  p.box(parts(0x355887), u, 0.503, z, w, 0.157, d);
  for (let i = 0; i <= rows; i++) {
    const k = z + d * (i / rows - 0.5);
    p.box(parts(ZINC), u, 0.589, k, w, 0.117, 0.086);
  }
  for (let j = 0; j <= cols; j++) p.box(parts(0x7e909b), u + w * (j / cols - 0.5), 0.595, z, 0.054, 0.066, d);
}

export function roofBorder(parts, p, w, d, height = 0.68) {
  for (const side of [-1, 1]) {
    p.box(parts(CREAM), w * side * 0.5, height * 0.41, 0, 0.235, height * 1.226, d);
    p.box(parts(CREAM), 0, height * 0.41, d * side * 0.5, w + 0.24, height * 1.226, 0.235);
    p.box(parts(WARM), w * side * 0.5, height + 0.12, 0, 0.326, 0.174, d);
    p.box(parts(WARM), 0, height + 0.12, d * side * 0.5, w + 0.28, 0.174, 0.326);
  }
}

export function waterCistern(parts, p, x, d, scale = 1) {
  const [a, y, z] = p(x, 0, d),
    frame = streetFrame(a, y, z, p.yaw);
  for (const side of [-1, 1])
    frame.box(parts(VENT), side * 0.862 * scale, 0.46 * scale, 0, 0.188 * scale, 1.156 * scale, 2.3 * scale);
  const cylinder = (color, lo, h, r, top = r) =>
    parts(color).pushCylinder(a, y + lo * scale, z, r * scale, top * scale, h * scale, 12);
  cylinder(0x9faeb1, 0.711, 2.04, 1.29);
  for (const lo of [0.77, 1.03, 1.746, 2.67]) cylinder(0xe6e4d7, lo, 0.124, 1.34);
  cylinder(CREAM, 2.779, 0.295, 1.31, 0.55);
  cylinder(ZINC, 3.061, 0.17, 0.512);
  frame.box(parts(0x778a90), 1.49, 1.11 * scale, 0.263, 0.124, 2.285 * scale, 0.124);
}
