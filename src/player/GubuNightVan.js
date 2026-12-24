import { modelPlates } from './VehiclePlates.js';
import * as THREE from 'three';
import { Relief, distantAxles, steelWheel, windowSeal, shadeFromSill } from './VehicleDetails.js';
import { box, cylinder, rod, quad, decal, assembleTwoSeatCar } from './ShopTruckModel.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';
import { mergeWithVertexColors, markShared } from './ProceduralAssetUtils.js';

export const NIGHT_VAN_DIMS = Object.freeze({
  length: 3.84,
  width: 1.56,
  height: 1.91,
  wheelBase: 2.48,
  track: 1.32,
  wheelR: 0.275,
  radius: 0.89,
});
const silver = 0xc0c5c4,
  steel = 0xb7c4c4,
  edge = 0x535c60,
  rubber = 0x313641;
const cream = 0xeadfc1,
  red = 0x963f32,
  timber = 0xae7751,
  blue = 0x465c67;
const hingeY = 1.83,
  hingeZ = -1.835;
let prototype;

const art = {
  side: [8, 8, 650, 178],
  header: [8, 196, 650, 100],
  menu: [676, 8, 330, 286],
  plate: [8, 310, 330, 94],
  gauges: [360, 310, 430, 150],
  bulb: [823, 320, 83, 64],
};
function makeLettering() {
  if (typeof document === 'undefined') return new THREE.DataTexture();
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const g = canvas.getContext('2d');
  function panel(rect, fill, draw) {
    const [x, y, w, h] = rect;
    g.save();
    g.translate(x, y);
    g.fillStyle = fill;
    g.fillRect(0, 0, w, h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    draw(w, h);
    g.restore();
  }
  function type(word, x, y, size, color, face = 'serif') {
    g.font = 'bold ' + size + 'px ' + face;
    g.fillStyle = color;
    g.fillText(word, x, y);
  }
  panel(art.side, '#d6cbb1', (w, h) => {
    g.strokeStyle = '#9d5240';
    g.lineWidth = 4;
    g.strokeRect(10, 10, w - 20, h - 20);
    type('谷埠街夜宵', w / 2, 77, 87, '#873e33');
    type('柳 州  ·  螺 蛳 粉', w / 2, 141, 31, '#504b42');
  });
  panel(art.header, '#8c352b', (w, h) => type('谷埠街  ·  螺蛳粉', w / 2, h / 2, 65, '#ffe2a4'));
  panel(art.menu, '#263c38', (w, h) => {
    g.strokeStyle = '#beaa7c';
    g.lineWidth = 5;
    g.strokeRect(7, 7, w - 14, h - 14);
    type('今晚供应', w / 2, 55, 49, '#ffe2a4');
    type('螺蛳粉', w / 2, 132, 47, '#f2e7c9');
    type('加酸笋  ·  加腐竹', w / 2, 215, 30, '#e9d6ae');
  });
  panel(art.plate, '#294e78', (w, h) => type(modelPlates.nightvan, w / 2, h / 2, 52, '#fcf2d4', 'sans-serif'));
  panel(art.gauges, '#202c33', (w, h) => {
    for (const x of [w * 0.28, w * 0.72]) {
      for (let n = 0; n < 11; n++) {
        const a = (0.78 + n * 0.145) * Math.PI;
        g.strokeStyle = '#eee5c8';
        g.lineWidth = n % 2 ? 2 : 4;
        g.beginPath();
        g.moveTo(x + Math.cos(a) * 51, 85 + Math.sin(a) * 51);
        g.lineTo(x + Math.cos(a) * 61, 85 + Math.sin(a) * 61);
        g.stroke();
      }
    }
    g.strokeStyle = '#eb8965';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(w * 0.28, 85);
    g.lineTo(w * 0.28 - 40, 104);
    g.stroke();
    type('km/h', w * 0.28, 106, 18, '#eee5c8', 'sans-serif');
    type('油量', w * 0.72, 105, 19, '#eee5c8');
    g.strokeStyle = '#eb8965';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(w * 0.72, 85);
    g.lineTo(w * 0.72 + 30, 55);
    g.stroke();
  });
  panel(art.bulb, '#ffe9ac', () => {});
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
function buildPrototype() {
  const shell = [],
    cabin = [],
    glass = [],
    signs = [],
    hatch = [],
    flap = [],
    wheel = [],
    steering = [],
    lights = [],
    distant = [];
  const build = (parts) => markShared(mergeWithVertexColors(parts));
  // The longitudinal skin sits outside the usable cabin and follows each wheel arch.
  const profile = new THREE.Shape();
  profile.moveTo(-1.86, 0.4);
  for (const axle of [1.24, -1.24]) {
    for (let n = 0; n <= 12; n++) {
      const a = (n * Math.PI) / 12;
      profile.lineTo(-axle - 0.31 * Math.cos(a), 0.29 + 0.31 * Math.sin(a));
    }
  }
  profile.lineTo(1.84, 0.39);
  profile.lineTo(1.84, 1.04);
  profile.lineTo(-1.58, 1.04);
  profile.lineTo(-1.86, 0.9);
  profile.closePath();
  for (const side of [-1, 1]) {
    const x = side * 0.748;
    const panel = new THREE.ExtrudeGeometry(profile, { depth: 0.035, bevelEnabled: false }).rotateY(Math.PI / 2);
    shell.push({ geo: panel, color: silver, pos: [x - 0.0175, 0, 0] });
    box(shell, edge, x, 0.65, -0.02, 0.051, 0.046, 3.64);
    box(shell, rubber, x, 1.047, -0.09, 0.064, 0.039, 3.38);
    box(shell, silver, x, 0.33, 0, 0.073, 0.09, 1.82, 0.16);
    for (const z of [-1.78, -0.8, 0.4]) {
      box(shell, edge, side * 0.727, 1.424, z, 0.063, 0.735, 0.072);
      box(shell, silver, side * 0.744, 1.425, z, 0.055, 0.76, 0.038);
    }
    rod(shell, silver, [side * 0.735, 1.01, 1.61], [side * 0.7, 1.79, 1.08], 0.048);
    box(shell, silver, side * 0.725, 1.798, -0.36, 0.082, 0.073, 2.91, 0.15);
    box(shell, edge, side * 0.769, 0.81, 0.41, 0.012, 0.41, 0.012);
    box(shell, rubber, side * 0.776, 0.94, 0.58, 0.034, 0.041, 0.155, 0.18);
    box(shell, rubber, side * 0.776, 0.94, 0.22, 0.034, 0.041, 0.13, 0.18);
    box(shell, rubber, side * 0.81, 1.12, 1.37, 0.14, 0.032, 0.041);
    box(shell, edge, side * 0.888, 1.15, 1.35, 0.11, 0.136, 0.09, 0.24);
    box(shell, 0xafc7c9, side * 0.888, 1.15, 1.3, 0.087, 0.104, 0.01);
    glass.push({
      geo: quad([
        [x, 1.06, -1.75],
        [x, 1.06, 1.56],
        [side * 0.7, 1.766, 1.07],
        [side * 0.7, 1.766, -1.75],
      ]),
    });
    // The back quarter is a pressed metal panel on this kitchen conversion.
    box(shell, silver, side * 0.735, 1.414, -1.287, 0.06, 0.738, 0.974, 0.065);
    box(shell, 0xa8b2ae, side * 0.765, 1.412, -1.29, 0.012, 0.539, 0.868, 0.15);
    decal(signs, art.side, side * 0.774, 1.411, -1.29, 0.824, 0.236, (side * Math.PI) / 2);
    box(shell, 0x9b6152, side * 0.772, 0.826, -0.82, 0.008, 0.017, 1.84);
    box(shell, 0x9b6152, side * 0.772, 0.798, -1.08, 0.008, 0.009, 1.31);
    // Recessed light lenses and bumper caps.
    box(shell, edge, side * 0.55, 0.813, 1.854, 0.34, 0.178, 0.06, 0.18);
    box(lights, 0xffe6bd, side * 0.55, 0.823, 1.888, 0.26, 0.113, 0.025, 0.18);
    box(lights, 0xe2933b, side * 0.695, 0.815, 1.87, 0.055, 0.102, 0.028);
    box(shell, edge, side * 0.705, 0.805, -1.84, 0.1, 0.39, 0.08, 0.18);
    box(lights, 0xad493b, side * 0.705, 0.842, -1.887, 0.072, 0.17, 0.019);
    box(lights, 0xe2933b, side * 0.705, 0.721, -1.887, 0.071, 0.055, 0.02);
  }
  box(shell, rubber, 0, 0.36, 0, 1.14, 0.1, 3.53);
  box(shell, 0x818885, 0, 0.45, -0.02, 1.145, 0.075, 3.52);
  box(shell, silver, 0, 0.684, 1.74, 1.5, 0.45, 0.25, 0.15);
  box(shell, silver, 0, 0.969, 1.7, 1.48, 0.088, 0.38, 0.22, [0.19, 0, 0]);
  box(shell, edge, 0, 0.45, 1.83, 1.53, 0.14, 0.16, 0.25);
  box(shell, edge, 0, 0.43, -1.835, 1.54, 0.14, 0.17, 0.23);
  box(shell, rubber, 0, 0.819, 1.873, 0.76, 0.145, 0.017);
  for (const y of [0.786, 0.836]) box(shell, silver, 0, y, 1.886, 0.69, 0.009, 0.009);
  for (const side of [-1, 1]) box(shell, 0xae3436, side * 0.044, 0.83, 1.899, 0.1, 0.035, 0.02, 0, [0, 0, side * 0.38]);
  box(shell, silver, 0, 1.846, -0.34, 1.52, 0.108, 3.03, 0.31);
  for (const x of [-0.51, -0.25, 0, 0.25, 0.51]) box(shell, 0xa3abaa, x, 1.905, -0.4, 0.021, 0.011, 2.46);
  box(shell, edge, 0, 1.049, 1.59, 1.45, 0.048, 0.055);
  glass.push({
    geo: quad([
      [-0.714, 1.058, 1.6],
      [0.714, 1.058, 1.6],
      [0.69, 1.78, 1.09],
      [-0.69, 1.78, 1.09],
    ]),
  });
  for (const x of [-0.35, 0.32]) box(shell, rubber, x, 1.074, 1.59, 0.44, 0.016, 0.018, 0, [0, 0, 0.09]);
  decal(signs, art.plate, 0, 0.515, 1.916, 0.42, 0.114, 0);
  decal(signs, art.plate, 0, 0.431, -1.924, 0.39, 0.106, Math.PI);

  // Grey vinyl seats, manual shifter and a shallow dash under the long windscreen.
  for (const x of [-0.36, 0.36]) {
    box(cabin, blue, x, 0.524, 0.59, 0.49, 0.15, 0.51, 0.26);
    box(cabin, blue, x, 0.804, 0.36, 0.47, 0.52, 0.13, 0.24, [-0.12, 0, 0]);
    box(cabin, 0x74878b, x, 0.83, 0.432, 0.35, 0.37, 0.024, 0.15, [-0.12, 0, 0]);
    box(cabin, blue, x, 1.137, 0.32, 0.25, 0.17, 0.12, 0.25);
    for (const y of [0.73, 0.81, 0.89]) box(cabin, 0x677a7f, x, y, 0.448 - (y - 0.83) * 0.12, 0.31, 0.012, 0.01);
  }
  box(cabin, edge, 0, 0.955, 1.315, 1.42, 0.223, 0.45, 0.16);
  box(cabin, 0x858d88, 0, 0.91, 1.086, 1.32, 0.045, 0.02);
  box(cabin, rubber, 0.36, 1.096, 1.26, 0.47, 0.175, 0.168, 0.18);
  decal(signs, art.gauges, 0.36, 1.1, 1.171, 0.403, 0.138, Math.PI);
  for (const x of [-0.54, -0.1, 0.05, 0.61]) {
    box(cabin, rubber, x, 0.98, 1.084, 0.12, 0.048, 0.021);
    box(cabin, 0xb5b6a9, x, 0.982, 1.067, 0.096, 0.009, 0.015);
  }
  box(cabin, edge, 0, 0.58, 0.81, 0.17, 0.15, 0.35, 0.2);
  rod(cabin, rubber, [0, 0.62, 0.81], [0, 0.785, 0.75], 0.019);
  cylinder(cabin, 0x453e39, 0, 0.794, 0.75, 0.036, 0.041, 0.061);
  rod(cabin, rubber, [0.36, 0.92, 1.17], [0.36, 0.968, 0.993], 0.035);
  steering.push({ geo: new THREE.TorusGeometry(0.161, 0.02, 6, 20), color: rubber });
  box(steering, rubber, 0, -0.017, 0, 0.285, 0.038, 0.024);
  box(steering, edge, 0, -0.021, -0.012, 0.132, 0.074, 0.045, 0.22);
  box(cabin, edge, 0, 1.68, 1.032, 0.204, 0.063, 0.037, 0.17);
  box(cabin, 0xadc1be, 0, 1.68, 1.009, 0.175, 0.044, 0.009);
  rod(cabin, edge, [0, 1.8, 1.07], [0, 1.69, 1.04], 0.012);

  // Kitchen: serving side faces the tailgate. Keep aisle and side-window sightlines open.
  box(cabin, 0x627572, 0.0, 0.72, -1.28, 1.32, 0.48, 0.68, 0.08);
  box(cabin, steel, 0, 0.986, -1.31, 1.39, 0.051, 0.76, 0.16);
  for (const x of [-0.32, 0.32]) {
    box(cabin, 0x8b9e98, x, 0.736, -1.63, 0.57, 0.39, 0.025);
    box(cabin, edge, x, 0.845, -1.653, 0.13, 0.023, 0.018);
  }
  const potX = 0.31,
    potZ = -1.28;
  cylinder(cabin, edge, potX, 1.025, potZ, 0.241, 0.217, 0.041);
  cylinder(cabin, steel, potX, 1.193, potZ, 0.212, 0.194, 0.313, null, 16);
  cylinder(cabin, 0x718589, potX, 1.353, potZ, 0.224, 0.211, 0.025, null, 16);
  cylinder(cabin, 0xd3d7c5, potX, 1.371, potZ, 0.126, 0.207, 0.027, null, 16);
  box(cabin, rubber, potX, 1.398, potZ, 0.092, 0.028, 0.026, 0.2);
  // Long-handled ladle on the rim, two crimped reinforcing bands around the soup tin.
  for (const y of [1.095, 1.277]) cylinder(cabin, 0x91a2a2, potX, y, potZ, 0.211, 0.21, 0.013, null, 16);
  rod(cabin, steel, [0.16, 1.345, -1.303], [0.083, 1.483, -1.265], 0.01);
  cylinder(cabin, 0x7a8a88, 0.159, 1.348, -1.302, 0.034, 0.016, 0.026);

  for (const s of [-1, 1]) box(cabin, edge, potX + s * 0.218, 1.282, potZ, 0.084, 0.025, 0.045);
  for (const [x, z, color] of [
    [-0.4, -1.23, 0xb34931],
    [-0.16, -1.24, 0xbb9855],
    [-0.4, -1.49, 0x799565],
    [-0.16, -1.49, 0xd7b877],
  ]) {
    box(cabin, 0xcbd0c4, x, 1.049, z, 0.213, 0.076, 0.208, 0.16);
    box(cabin, color, x, 1.087, z, 0.172, 0.008, 0.17);
    // Loose garnishes give each pan a different silhouette: peanuts, bamboo and chopped greens.
    for (let n = 0; n < 5; n++) {
      const px = x + Math.sin(n * 2.4) * (0.036 + 0.008 * (n % 4));
      const pz = z + Math.cos(n * 2.4) * (0.032 + 0.008 * (n % 4));
      const pale = color === 0xd7b877 || color === 0xbb9855;
      box(
        cabin,
        pale ? 0xe5c27c : color === 0x799565 ? 0x9aaa65 : 0xc56842,
        px,
        1.097 + (n % 3) * 0.004,
        pz,
        pale ? 0.058 : 0.03,
        0.019,
        pale ? 0.016 : 0.026,
        0,
        [0, n * 0.78, 0.09],
      );
    }
  }
  for (let k = 0; k < 5; k++) cylinder(cabin, cream, 0.055, 1.032 + k * 0.021, -1.56, 0.09, 0.065, 0.031);
  cylinder(cabin, 0x798b80, -0.57, 1.101, -1.03, 0.05, 0.045, 0.167);
  for (let i = 0; i < 6; i++)
    rod(
      cabin,
      timber,
      [-0.58 + (i % 3) * 0.011, 1.1, -1.04 + Math.floor(i / 3) * 0.013],
      [-0.6 + (i % 3) * 0.027, 1.27 + (i % 2) * 0.025, -1.04 + Math.floor(i / 3) * 0.022],
      0.005,
    );
  // Stacked red stools and thermos, visible through the side glass.
  for (let i = 0; i < 3; i++) {
    const y = 0.69 + i * 0.06;
    box(cabin, red, -0.34, y, -0.36, 0.37, 0.042, 0.32, 0);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        rod(
          cabin,
          red,
          [-0.34 + sx * 0.17, y - 0.225, -0.36 + sz * 0.15],
          [-0.34 + sx * 0.14, y, -0.36 + sz * 0.12],
          0.019,
        );
  }
  cylinder(cabin, 0x568079, 0.42, 0.707, -0.59, 0.086, 0.108, 0.45);
  cylinder(cabin, cream, 0.42, 0.955, -0.59, 0.075, 0.082, 0.047);
  box(cabin, timber, 0.04, 1.27, -0.89, 0.3, 0.035, 0.035);
  box(cabin, 0xd5c8a4, 0.1, 1.19, -0.901, 0.14, 0.2, 0.027, 0, [0, 0, 0.06]);
  // Rear headboard and warm strip under the roof.
  box(cabin, red, 0, 1.638, -1.48, 1.22, 0.174, 0.05, 0.14);
  decal(signs, art.header, 0, 1.638, -1.509, 1.18, 0.158, Math.PI);
  box(cabin, 0xffd087, 0, 1.526, -1.48, 0.72, 0.027, 0.045, 0.12);
  box(cabin, timber, -0.46, 1.277, -1.021, 0.34, 0.32, 0.033, 0, [0, 0, 0.02]);
  decal(signs, art.menu, -0.46, 1.277, -1.046, 0.316, 0.293, Math.PI);

  // Ceramic bowl and chopsticks land at the service edge rather than in a flat print.
  cylinder(cabin, 0xf1dfb8, -0.57, 1.044, -1.55, 0.084, 0.05, 0.068);
  cylinder(cabin, 0x955634, -0.57, 1.08, -1.55, 0.072, 0.072, 0.005);
  for (const offset of [-0.012, 0.012])
    rod(cabin, timber, [-0.64, 1.085, -1.6 + offset], [-0.47, 1.092, -1.5 + offset], 0.004);
  for (const s of [-1, 1]) {
    box(cabin, edge, s * 0.526, 1.525, -1.565, 0.086, 0.032, 0.07);
    cylinder(cabin, 0xfbd68a, s * 0.526, 1.486, -1.565, 0.03, 0.045, 0.062);
    decal(signs, art.bulb, s * 0.526, 1.481, -1.6, 0.051, 0.044, Math.PI);
  }
  // Local coordinates below a roof hinge; the rear sheet lifts into a canopy.
  box(hatch, silver, 0, -1.053, 0, 1.32, 0.533, 0.061, 0.12);
  box(hatch, edge, 0, -0.795, 0, 1.31, 0.051, 0.073);
  box(hatch, silver, 0, -0.067, 0, 1.36, 0.134, 0.075, 0.13);
  for (const x of [-0.628, 0.628]) box(hatch, silver, x, -0.43, 0, 0.087, 0.64, 0.067);
  box(hatch, rubber, 0, -0.94, -0.043, 0.233, 0.043, 0.022, 0.18);
  box(hatch, 0xaab2ae, 0, -1.17, 0.042, 1.13, 0.153, 0.016);
  // Rolled canvas edging and a brick-red/cream valance on the raised canopy.
  for (let i = 0; i < 12; i++) {
    const x = (i - 5.5) * 0.108;
    box(hatch, i % 2 ? cream : red, x, -1.309, 0.047, 0.108, 0.082, 0.039);
  }
  for (const x of [-0.51, 0.51]) {
    box(hatch, steel, x, -0.065, 0.045, 0.071, 0.116, 0.029);
    rod(flap, edge, [x, -0.02, -0.47], [x, -0.185, -0.015], 0.011);
  }
  const hatchGlass = quad([
    [0.61, -0.78, 0],
    [-0.61, -0.78, 0],
    [-0.61, -0.13, 0],
    [0.61, -0.13, 0],
  ]);
  box(flap, timber, 0, 0, -0.27, 1.26, 0.047, 0.54, 0.15);
  box(flap, steel, 0, 0.026, -0.27, 1.22, 0.009, 0.495);
  for (const x of [-0.5, 0.5]) box(flap, edge, x, -0.025, -0.26, 0.022, 0.039, 0.44);
  wheel.push(...steelWheel(NIGHT_VAN_DIMS.wheelR, 0.156, 0xc1bdab, 0x783e2d));
  const trim = new Relief(),
    hatchTrim = new Relief(),
    service = new Relief();
  windowSeal(trim, [0.714, 1.058, 1.6], [0.69, 1.78, 1.09], 1, { wiper: false });
  windowSeal(hatchTrim, [0.608, -0.781, 0], [0.608, -0.13, 0], -1);
  hatchTrim.bezel(0, -1.052, -0.033, 1.245, 0.021, 0.006, 0x914638, -1);
  hatchTrim.bezel(0, -1.075, -0.034, 1.241, 0.008, 0.003, 0xe7dbc2, -1);
  hatchTrim.bezel(0, -0.92, -0.039, 0.282, 0.076, 0.02, 0x414956, -1);
  hatchTrim.bezel(0, -0.059, -0.041, 0.392, 0.042, 0.013, 0x612930, -1);
  hatchTrim.bezel(0, -0.055, -0.044, 0.343, 0.023, 0.011, 0xeb372c, -1);
  trim.surround(0, 0.515, 1.914, 0.462, 0.151, 0.027, 0.016, -0.005, 0x28313c);
  trim.surround(0, 0.431, -1.923, 0.434, 0.139, 0.018, 0.014, -0.003, 0x292c33, -1);
  trim.bezel(0, 0.636, 1.875, 0.85, 0.089, 0.026, 0x1c242b);
  trim.bezel(0, 0.639, 1.88, 0.812, 0.013, 0.005, 0x52616a);
  trim.bezel(0, 0.694, 1.874, 1.385, 0.014, 0.005, 0xe4dbc7);
  for (let k = -5; k <= 5; k++) trim.bezel(k * 0.066, 0.813, 1.892, 0.008, 0.109, 0.004, 0x28313e);
  for (const sign of [-1, 1]) {
    const p = (x, y, z) => [x * sign, y, z];
    for (const z of [-1.24, 1.24]) trim.wheelWell(sign, 0.574, 0.297, z, 0.314);
    trim.surround(sign * 0.551, 0.818, 1.892, 0.324, 0.162, 0.029, 0.016, 0.011, 0xbcbcb0);
    trim.surround(sign * 0.551, 0.818, 1.903, 0.296, 0.131, 0.017, 0.011, -0.002, 0x222e32);
    for (let i = -3; i <= 3; i++) trim.bezel(sign * 0.55 + i * 0.031, 0.824, 1.904, 0.004, 0.09, 0.002, 0x8a968c);
    trim.bezel(sign * 0.548, 0.788, 1.906, 0.236, 0.008, 0.003, 0x736d63);
    trim.bezel(sign * 0.563, 0.463, 1.916, 0.17, 0.065, 0.012, 0x252c35);
    trim.bezel(sign * 0.563, 0.464, 1.92, 0.138, 0.043, 0.008, 0xb4ad88);
    trim.bezel(sign * 0.707, 0.933, -1.895, 0.074, 0.042, 0.006, 0xffddbd, -1);
    for (let i = 0; i < 3; i++) trim.bezel(sign * 0.706, 0.793 + i * 0.04, -1.899, 0.073, 0.009, 0.004, 0x692027, -1);
    for (const z of [1.488, 0.331, -0.81]) {
      trim.strip(
        [p(0.769, 0.96, z), p(0.769, 0.631, z - 0.016), p(0.769, 0.476, z - 0.044)],
        [0, 0, -0.009],
        0x636564,
        sign,
      );
    }
    trim.strip([p(0.772, 0.453, 0.855), p(0.772, 0.455, -0.845)], [0, -0.019, 0], 0x7f8581, sign);
    trim.strip([p(0.775, 0.999, 1.54), p(0.775, 1.015, -0.77)], [0, 0.013, 0], 0x313b43, sign);
    trim.strip([p(0.775, 1.713, -1.764), p(0.775, 1.717, -0.803)], [0, -0.034, 0], red, sign);
    for (let n = 0; n < 4; n++)
      trim.strip(
        [p(0.775, 1.135 + n * 0.029, -1.677), p(0.775, 1.135 + n * 0.029, -1.284)],
        [0, -0.012, 0],
        0x556369,
        sign,
      );
    trim.bezel(sign * 0.548, 0.421, -1.929, 0.125, 0.027, 0.01, 0xb93328, -1);
    hatchTrim.bezel(sign * 0.538, -1.22, -0.034, 0.092, 0.082, 0.012, 0x626970, -1);
    hatchTrim.bezel(sign * 0.538, -1.207, -0.038, 0.054, 0.033, 0.008, 0xe3d6ae, -1);
    // Hinged metal edging follows both the hatch and the serving surface.
    service.strip([p(0.597, 0.033, -0.498), p(0.597, 0.033, -0.033)], [0.01 * sign, 0, 0], 0x4d5453, 2);
    for (let j = 0; j < 3; j++)
      service.bezel(sign * (0.451 + j * 0.071), -0.007, -0.542, 0.03, 0.013, 0.004, 0xac6540, -1);
  }
  // The bowls, condiments and garnish travel with the kitchen and share
  // its existing material. Leave the serving flap free to fold.
  for(let i=0;i<3;i++) {
    const x=.203+.095*i;
    cylinder(cabin,[0xb93825,0xdb964a,0x987143][i],x,1.093,-1.565,.034,.038,.129,null,8);
    cylinder(cabin,cream,x,1.166,-1.565,.022,.032,.027,null,7);
    cylinder(cabin,0x7e3534,x,1.197,-1.565,.005,.017,.043,null,6);
    trim.bezel(x,1.091,-1.606,.049,.046,.006,0xf9d796,-1);
    trim.bezel(x,1.097,-1.607,.027,.009,.003,red,-1);
  }
  for(let i=0;i<10;i++){
    const x=-.572+.046*Math.cos(i*2.41),z=-1.55+.044*Math.sin(i*2.41);
    trim.turn(2,x,1.086,z,[[.013,0,i%2?0x628350:0xe4af5d],[0,.004,0xe4c986]],5);
  }
  shell.push({geo:trim.geometry()});hatch.push({geo:hatchTrim.geometry()});flap.push({geo:service.geometry()});
  const shellGeo = shadeFromSill(build(shell),.315,1.071,.55);
  for (const side of [-1, 1]) {
    const panel = new THREE.ExtrudeGeometry(profile, { depth: 0.035, bevelEnabled: false }).rotateY(Math.PI / 2);
    distant.push({ geo: panel, color: silver, pos: [side * 0.748 - 0.0175, 0, 0] });
    box(distant, edge, side * 0.748, 0.65, -0.02, 0.051, 0.046, 3.64);
  }
  box(distant, silver, 0, 0.7, 1.74, 1.5, 0.58, 0.25);
  box(distant, silver, 0, 1.846, -0.34, 1.52, 0.108, 3.03, 0.2);
  box(distant, rubber, 0, 0.39, 0, 1.14, 0.12, 3.66);
  box(distant, 0x76898a, 0, 1.386, -0.32, 1.49, 0.881, 2.97);
  for (const side of [-1, 1]) {
    box(distant, silver, side * 0.718, 1.377, 1.404, 0.055, 1.049, 0.059, 0, [-0.592, 0, 0]);
  }
  box(distant, 0x76898a, 0, 1.372, 1.405, 1.423, 0.997, 0.037, 0, [-0.592, 0, 0]);
  const far = distantAxles(NIGHT_VAN_DIMS, layout.axles, 0.154, rubber, cream);
  for (const side of [-1, 1]) {
    far.face(
      [
        [side * 0.727, 0.962, 1.149],
        [side * 0.727, 1.786, 1.149],
        [side * 0.727, 0.962, 1.687],
      ],
      0x718489,
      side,
    );
  }
  far.bezel(0, 0.832, 1.872, 0.764, 0.177, 0.021, edge);
  far.bezel(0, 0.469, 1.878, 1.336, 0.134, 0.029, edge);
  far.bezel(0, 0.453, 1.884, 0.408, 0.117, 0.008, 0x374677);
  for (const side of [-1, 1]) {
    far.strip(
      [
        [side * 0.772, 0.985, 0.358],
        [side * 0.772, 1.79, 0.358],
      ],
      [0, 0, -0.074],
      steel,
      side,
    );
  }
  distant.push({ geo: far.geometry() });
  return {
    body: build([{ geo: shellGeo }, ...cabin]),
    middle: build(distant),
    glass: build(glass),
    signs: build(signs),
    hatch: build(hatch),
    hatchGlass: markShared(hatchGlass),
    flap: build(flap),
    wheel: build(wheel),
    steering: build(steering),
    lamps: build(lights),
    paint: markShared(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getAnimeToonGradient('crisp3') })),
    glazing: markShared(
      new THREE.MeshBasicMaterial({
        color: 0x91b1b8,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
    lettering: markShared(new THREE.MeshBasicMaterial({ map: makeLettering() })),
  };
}

const layout = {
  mirrorWheels:true,
  name: 'GubuNightVan', hinge: [0, hingeY, hingeZ], openAngle: 1.72,
  counter: [0,.978,-1.707], wheel: [.36,.977,.982], axles: [1.24,-1.24],
  seatY: .54, seatZ: .62, lightY: .84,
};
export function createGubuNightVan(materials, {isRemote = false} = {}) {
  prototype ??= buildPrototype();
  return assembleTwoSeatCar(prototype, NIGHT_VAN_DIMS, layout, isRemote);
}
