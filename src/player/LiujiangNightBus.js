import * as THREE from 'three';
import { Relief, shadeFromSill, steelWheel } from './VehicleDetails.js';
import { assembleCompactCar, box, cylinder, decal, quad, rod, shell, sidePanel } from './ShopTruckModel.js';
import { createBlobShadow, markShared, mergeWithVertexColors } from './ProceduralAssetUtils.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';

// Original two-door city bus. All coordinates are metres; +Z points to the destination blind.
const axles = [2.12, -2.54];
const doors = [-1.24, 3.3];
const doorWidth = 1.06;
const halfWidth = 1.185;
const dims = Object.freeze({
  length: 8.7,
  width: 2.43,
  height: 3.08,
  track: 2.03,
  wheelR: 0.455,
  radius: 1.18,
  frontAxleZ: axles[0],
  wheelBase: axles[0] - axles[1],
  bumperProbe: 3.94,
  chaseHeight: 1.85,
  chaseDistance: 6.75,
  driverPitch: 0.23,
  boardingDoors: doors,
  clearanceSections: [-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6].map((z) => [z, 1.17, 3.08]),
});
const layout = {
  name: 'LiujiangNightBus',
  axles,
  mirrorWheels: true,
  seatX: 0.7,
  seatRows: [
    [1.3, 3.22],
    [1.3, -2.69],
  ],
  wheel: [0.7, 1.79, 3.66],
  lightY: 0.99,
};
const green = 0x387c70,
  deep = 0x28574f,
  pale = 0xa8c6a6,
  ivory = 0xf4dfaf,
  ochre = 0xd59f54;
const ink = 0x303937,
  steel = 0x97a59a,
  trim = 0xd1cab0,
  rubber = 0x383c3d;
const canvasSeat = 0x427f76,
  seatBack = 0x946747;
const regions = {
  blind: [0, 0, 700, 148],
  fleet: [704, 0, 320, 148],
  side: [0, 154, 624, 120],
  dash: [630, 154, 390, 120],
  plate: [0, 283, 320, 82],
  route: [328, 284, 690, 82],
  light: [0, 379, 32, 32],
  entrance: [40, 377, 170, 74],
  exit: [224, 377, 170, 74],
};
let prototype;

function createAtlas() {
  if (typeof document === 'undefined') return new THREE.DataTexture();
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d');
  function fill(r, color) {
    g.fillStyle = color;
    g.fillRect(...r);
  }
  function type(text, x, y, font, fill) {
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.fillStyle = fill;
    g.font = font;
    g.fillText(text, x, y);
  }
  fill(regions.blind, '#ffe4a0');
  g.strokeStyle = '#b39457';
  g.lineWidth = 3;
  g.strokeRect(6, 6, 688, 136);
  type('末班', 85, 54, 'bold 51px serif', '#4e4838');
  type('夜 线', 85, 105, 'bold 27px sans-serif', '#675333');
  g.fillStyle = '#b39457';
  g.fillRect(167, 18, 3, 112);
  type('风 情 港', 434, 67, 'bold 94px serif', '#323f35');
  type('F E N G Q I N G G A N G', 436, 125, 'bold 18px sans-serif', '#695d43');
  fill(regions.fleet, '#397a70');
  type('柳州公交', 864, 57, 'bold 58px serif', '#ffebc0');
  type('LIUZHOU   ·   026', 864, 117, 'bold 25px sans-serif', '#e7d4a8');
  fill(regions.side, '#fff0c9');
  type('柳 江 末 班 车', 312, 206, 'bold 62px serif', '#334e42');
  type('窑埠古镇   —   风情港', 312, 252, 'bold 28px sans-serif', '#805f43');
  fill(regions.route, '#f6e5bb');
  type('窑埠古镇    ·    柳江大桥    ·    风情港', 673, 326, 'bold 38px serif', '#38544c');
  fill(regions.plate, '#edc35c');
  type('桂B·0026', 160, 326, 'bold 57px sans-serif', '#373a34');
  fill(regions.light, '#ffe4aa');
  for (const [r, t] of [
    [regions.entrance, '上 客'],
    [regions.exit, '下 客'],
  ]) {
    fill(r, '#f3dfb1');
    type(t, r[0] + 85, r[1] + 39, 'bold 46px serif', '#33554b');
  }
  fill(regions.dash, '#343f3d');
  for (const [cx, r] of [
    [704, 41],
    [819, 53],
    [935, 41],
  ]) {
    const cy = 215;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.strokeStyle = '#c4ccad';
    g.lineWidth = 3;
    g.stroke();
    for (let i = 0; i <= 12; i++) {
      const a = ((i - 6) * Math.PI) / 9;
      g.beginPath();
      g.moveTo(cx + (r - 3) * Math.sin(a), cy - (r - 3) * Math.cos(a));
      g.lineTo(cx + (r - 8) * Math.sin(a), cy - (r - 8) * Math.cos(a));
      g.stroke();
      if (cx === 819 && i % 3 === 0) {
        type(String(i * 80 / 12), cx + (r - 16) * Math.sin(a), cy - (r - 16) * Math.cos(a), 'bold 11px sans-serif', '#e1dfc4');
      }
    }
    if (cx !== 819) {
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + 10, cy - 20);
      g.strokeStyle = '#e0a770';
      g.stroke();
    }
  }
  type('km/h', 819, 240, '15px sans-serif', '#e0d4ba');
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function buildPrototype() {
  const fittings = new Relief();
  const body = [],
    glass = [],
    labels = [],
    lamps = [],
    steering = [],
    wheel = [],
    mid = [],
    doorLeaf = [],
    doorGlass = [];
  const merged = (parts) => markShared(mergeWithVertexColors(parts));
  const roof = [
    [-4.27, 0.96, 2.68, 2.82],
    [-4.13, 1.13, 2.68, 2.95],
    [-3.86, 1.2, 2.69, 3.015],
    [3.82, 1.2, 2.69, 3.015],
    [4.09, 1.14, 2.68, 2.95],
    [4.24, 0.98, 2.66, 2.84],
  ];
  shell(body, ivory, roof);
  for (const z of [-2.65, 0.25, 2.3]) {
    box(body, trim, 0, 3.025, z, 0.85, 0.084, 0.47, 0.34);
    for (let n = -2; n <= 2; n++) box(body, steel, 0, 3.069, z + n * 0.065, 0.66, 0.009, 0.024);
  }
  // Split the floor at both stairwells, leaving three actual steps down to the kerb.
  box(body, 0x8b7960, 0.26, 0.865, 0, 1.67, 0.09, 8.32);
  const kerbsidePanels = [
    [-4.11, doors[0] - doorWidth / 2],
    [doors[0] + doorWidth / 2, doors[1] - doorWidth / 2],
    [doors[1] + doorWidth / 2, 4.11],
  ];
  for (const [a, b] of kerbsidePanels) box(body, 0x8b7960, -0.85, 0.865, (a + b) / 2, 0.57, 0.09, b - a);
  for (const z of doors) {
    for (let i = 0; i < 3; i++) {
      const x = -1.09 + i * 0.214,
        y = 0.423 + i * 0.168;
      box(body, ink, x, y, z, 0.224, 0.082, doorWidth);
      box(body, ochre, x - 0.1, y + 0.038, z, 0.024, 0.012, doorWidth - 0.02);
    }
    for (const end of [-1, 1]) box(body, deep, -0.86, 0.63, z + end * (doorWidth / 2 + 0.023), 0.63, 0.55, 0.046);
  }
  const front = [
    [4.0, 1.18, 0.49, 1.57],
    [4.18, 1.11, 0.49, 1.57],
    [4.3, 0.98, 0.51, 1.55],
  ];
  const rear = [
    [-4.3, 0.99, 0.5, 1.51],
    [-4.18, 1.12, 0.48, 1.53],
    [-4.01, 1.18, 0.49, 1.54],
  ];
  shell(body, green, front);
  shell(body, green, rear);
  for (const s of [-1, 1]) {
    const panels = s === 1 ? [[-4.12, 4.1]] : kerbsidePanels;
    for (const [a, b] of panels) {
      const outline = [[a, 0.47]];
      for (const axle of [...axles].reverse()) {
        if (axle - 0.51 < a || axle + 0.51 > b) continue;
        for (let i = 0; i <= 12; i++) {
          const t = (i * Math.PI) / 12;
          outline.push([axle - 0.51 * Math.cos(t), 0.47 + 0.51 * Math.sin(t)]);
        }
      }
      outline.push([b, 0.47], [b, 1.55], [a, 1.55]);
      sidePanel(body, green, s * halfWidth, outline, 0.062);
      const z = (a + b) / 2,
        d = b - a;
      box(body, pale, s * 1.219, 1.292, z, 0.012, 0.113, d);
      box(body, ochre, s * 1.221, 1.205, z, 0.013, 0.023, d);
      box(body, ivory, s * 1.192, 1.54, z, 0.074, 0.103, d);
      box(body, ink, s * 1.197, 1.605, z, 0.054, 0.027, d);
    }
    box(body, deep, s * 1.202, 2.69, 0, 0.038, 0.045, 8.08);
    const windowBays =
      s === 1
        ? [-4.035, -3.0, -1.85, -0.7, 0.48, 1.65, 2.75, 4.02]
        : [-4.035, -2.92, -1.8, -0.68, 0.48, 1.65, 2.75, 3.85, 4.02];
    for (let i = 1; i < windowBays.length; i++) {
      const a = windowBays[i - 1],
        b = windowBays[i],
        z = (a + b) / 2;
      if (s === -1 && doors.some((d) => Math.abs(z - d) < 0.2)) continue;
      if (b - a < 0.26) continue;
      glass.push({
        geo: quad([
          [s * 1.187, 1.59, a],
          [s * 1.187, 1.59, b],
          [s * 1.173, 2.68, b],
          [s * 1.173, 2.68, a],
        ]),
      });
      box(body, steel, s * 1.197, 2.4, z, 0.027, 0.028, b - a);
    }
    for (const z of windowBays) box(body, ivory, s * 1.182, 2.126, z, 0.066, 1.09, 0.068);
    for (const axle of axles) {
      box(body, deep, s * 0.98, 0.91, axle, 0.37, 0.29, 0.98, 0.2);
      // One rolled edge around each arch instead of 12 capped rods.
      const arc = (r, x) =>
        Array.from({ length: 13 }, (_, i) => [
          s * x,
          0.47 + r * Math.sin((i * Math.PI) / 12),
          axle - r * Math.cos((i * Math.PI) / 12),
        ]);
      const outside = arc(0.544, 1.229),
        inside = arc(0.51, 1.224);
      for (let k = 0; k < 12; k++)
        fittings.face([outside[k], outside[k + 1], inside[k + 1], inside[k]], trim, s, [1.22, 1.07, 0.63, 0.73]);
      fittings.wheelWell(s, 0.874, 0.46, axle, 0.513);
    }
    for (const z of [-3.77, -0.21, 3.956]) {
      const line = [
        [1.223 * s, 0.655, z - 0.081],
        [1.223 * s, 0.655, z + 0.081],
      ];
      fittings.strip(line, [0, 0.056, 0], ink, s);
      fittings.strip(
        [
          [1.224 * s, 0.663, z - 0.061],
          [1.224 * s, 0.663, z + 0.06],
        ],
        [0, 0.036, 0],
        0xe99937,
        s,
      );
    }
    for (let i = 0; i < 6; i++)
      fittings.strip(
        [
          [s * 1.221, 0.723 + i * 0.061, -3.88],
          [s * 1.221, 0.723 + i * 0.061, -3.216],
        ],
        [0, 0.028, 0],
        deep,
        s,
      );
    for (const z of [-3.168, -0.28, 1.265]) {
      fittings.strip(
        [
          [s * 1.222, 0.518, z],
          [s * 1.222, 1.164, z],
        ],
        [0, 0, 0.013],
        deep,
        s,
      );
      fittings.strip(
        [
          [s * 1.224, 1.084, z - 0.217],
          [s * 1.224, 1.084, z - 0.107],
        ],
        [0, 0.024, 0],
        trim,
        s,
      );
    }
    // Hand-painted fleet name and enamel destination board.
    decal(labels, regions.fleet, s * 1.223, 0.989, 0.55, 1.0, 0.38, (s * Math.PI) / 2);
    box(body, ink, s * 1.195, 1.94, 1.01, 0.045, 0.31, 1.33);
    decal(labels, regions.side, s * 1.222, 1.94, 1.01, 1.28, 0.263, (s * Math.PI) / 2);
    for (const end of [-1, 1]) {
      const z = end * 4.02,
        nose = end * 4.245;
      glass.push({
        geo: quad([
          [s * 1.187, 1.58, z],
          [s * 0.955, 1.58, nose],
          [s * 0.955, 2.66, end * 4.184],
          [s * 1.173, 2.67, z],
        ]),
      });
      rod(body, ivory, [s * 0.968, 1.52, nose], [s * 0.968, 2.7, end * 4.184], 0.038);
    }
  }
  for (const end of [1, -1]) {
    const z = end * 4.245,
      top = end * 4.184,
      maxY = end === 1 ? 2.43 : 2.64;
    glass.push({
      geo: quad([
        [-0.968, 1.53, z],
        [0.968, 1.53, z],
        [0.968, maxY, top],
        [-0.968, maxY, top],
      ]),
    });
    box(body, trim, 0, 1.545, z, 1.99, 0.078, 0.095);
    box(body, pale, 0, 1.292, end * 4.299, 1.99, 0.115, 0.032);
    box(body, steel, 0, 0.535, end * 4.292, 2.16, 0.123, 0.113, 0.25);
    box(body, ink, 0, 0.752, end * 4.305, 0.48, 0.135, 0.032);
    decal(labels, regions.plate, 0, 0.751, end * 4.324, 0.435, 0.108, end === 1 ? 0 : Math.PI);
    for (const s of [-1, 1]) {
      const x = s * 0.818;
      fittings.turn(
        end * 3,
        x,
        1.035,
        end * 4.287,
        [
          [0.152, 0, deep],
          [0.142, 0.036, ink],
          [0.13, 0.057, trim],
          [0.105, 0.059, steel],
          [0.099, 0.044, ink],
        ],
        14,
      );
      for (let j = -2; j <= 2; j++)
        fittings.bezel(
          x + j * 0.032,
          1.034,
          end * 4.348,
          0.006,
          0.165 - 0.012 * j * j,
          0.002,
          end > 0 ? 0xb7ad89 : 0x71261f,
          end,
        );
      fittings.bezel(s * 0.613, 0.727, end * 4.308, 0.191, 0.058, 0.011, deep, end);
      fittings.bezel(s * 0.613, 0.727, end * 4.312, 0.153, 0.031, 0.006, end > 0 ? 0xf9c178 : 0xd9563a, end);
      fittings.bezel(s * 0.812, 2.774, end * 4.268, 0.143, 0.056, 0.022, deep, end);
      fittings.bezel(s * 0.812, 2.774, end * 4.272, 0.121, 0.031, 0.011, end > 0 ? 0xffbd65 : 0xe25533, end);
      cylinder(
        lamps,
        end === 1 ? 0xffe8b8 : 0xc84735,
        x,
        1.035,
        end * 4.333,
        0.109,
        0.109,
        0.018,
        [Math.PI / 2, 0, 0],
        14,
      );
      box(lamps, 0xf59640, s * 0.983, 1.043, end * 4.299, 0.062, 0.115, 0.031);
    }
  }
  fittings.surround(0, 1.026, 4.348, 1.035, 0.372, 0.067, 0.023, -0.014, steel);
  fittings.turn(
    3,
    0,
    1.059,
    4.356,
    [
      [0.092, 0, ink],
      [0.079, 0.009, ivory],
      [0.063, 0.01, deep],
      [0, 0.011, green],
    ],
    12,
  );
  fittings.face(
    [
      [-0.062, 1.081, 4.372],
      [0, 1.026, 4.372],
      [0.062, 1.081, 4.372],
      [0, 1.054, 4.372],
    ],
    ivory,
    3,
  );
  fittings.surround(0, 1.099, -4.318, 1.034, 0.467, 0.038, 0.021, 0.009, deep, -1);
  fittings.surround(0, 2.574, 4.291, 1.843, 0.405, 0.047, 0.022, 0.005, steel);
  // Destination roller, split windscreen, pressed-metal radiator and depot crest.
  box(body, ivory, 0, 2.575, 4.167, 2.05, 0.381, 0.176, 0.19);
  box(body, deep, 0, 2.573, 4.263, 1.785, 0.36, 0.054, 0.2);
  decal(labels, regions.blind, 0, 2.575, 4.295, 1.697, 0.315, 0);
  rod(body, ivory, [0, 1.55, 4.249], [0, 2.415, 4.186], 0.023);
  for (const s of [-1, 1]) {
    rod(body, ink, [s * 0.2, 1.573, 4.268], [s * 0.69, 1.74, 4.262], 0.011);
    rod(body, ink, [s * 0.5, 1.69, 4.266], [s * 0.83, 1.786, 4.255], 0.012);
    rod(body, steel, [s * 1.15, 2.6, 3.91], [s * 1.37, 2.63, 4.06], 0.024);
    box(body, ink, s * 1.37, 2.49, 4.06, 0.134, 0.304, 0.084, 0.18);
    box(body, steel, s * 1.37, 2.49, 4.012, 0.112, 0.26, 0.018);
  }
  box(body, deep, 0, 1.026, 4.308, 0.97, 0.318, 0.04, 0.14);
  for (let i = 0; i < 4; i++) box(body, trim, 0, 0.92 + i * 0.066, 4.335, 0.88, 0.024, 0.021);
  for (let i = 0; i < 7; i++) box(body, deep, 0, 0.917 + i * 0.061, -4.309, 0.96, 0.028, 0.018);
  for (let i = 0; i < doors.length; i++)
    decal(labels, i === 0 ? regions.exit : regions.entrance, -1.213, 2.82, doors[i], 0.4, 0.145, -Math.PI / 2);

  // Saloon: varnished seat backs, jade vinyl cushions, longitudinal luggage rails and hanging straps.
  function seat(x, z, driver = false) {
    box(body, ink, x, 1.077, z, 0.095, 0.33, 0.13);
    box(body, canvasSeat, x, 1.3, z, 0.48, 0.122, 0.43, driver ? 0.19 : 0);
    box(body, seatBack, x, 1.551, z - 0.196, 0.465, 0.445, 0.071, driver ? 0.16 : 0, [-0.095, 0, 0]);
    box(body, canvasSeat, x, 1.555, z - 0.151, 0.405, 0.326, 0.045, 0, [-0.095, 0, 0]);
    const h = driver ? 1.91 : 1.849;
    for (const side of [-1, 1])
      box(body, steel, x + side * 0.166, (h + 1.73) * 0.5, z - 0.217, 0.025, h - 1.73, 0.023);
    box(body, steel, x, h, z - 0.217, 0.351, 0.03, 0.027);
    fittings.bezel(x, 1.619, z - 0.243, 0.334, 0.145, 0.023, deep, -1);
    fittings.bezel(x, 1.665, z - 0.245, 0.218, 0.027, 0.008, ivory, -1);
  }
  seat(0.7, 3.22, true);
  for (const z of [2.18, 1.28, 0.38, -0.52, -1.52, -2.69, -3.65]) {
    seat(0.76, z);
    if (Math.abs(z - doors[0]) > 0.7) seat(-0.76, z);
  }
  for (const s of [-1, 1]) {
    rod(body, ochre, [s * 0.49, 2.46, -3.64], [s * 0.49, 2.46, 2.6], 0.024);
    for (const z of [-3.2, -1.89, 0.17, 1.93]) {
      rod(body, ochre, [s * 0.49, 0.9, z], [s * 0.49, 2.7, z], 0.021);
    }
    for (const z of [-2.84, -2.19, -0.84, -0.16, 0.91, 1.58]) {
      rod(body, seatBack, [s * 0.49, 2.46, z], [s * 0.49, 2.35, z], 0.013);
      const handle = new THREE.TorusGeometry(0.058, 0.012, 3, 7).rotateY(Math.PI / 2);
      body.push({ geo: handle, color: ivory, pos: [s * 0.49, 2.294, z] });
    }
  }
  for (const z of [-2.96, -0.96, 1.04, 2.78]) {
    box(body, trim, 0, 2.686, z, 0.32, 0.05, 0.56, 0.17);
    labels.push({
      geo: quad([
        [-0.125, 2.656, z - 0.241],
        [0.125, 2.656, z - 0.241],
        [0.125, 2.656, z + 0.241],
        [-0.125, 2.656, z + 0.241],
      ]),
      keepUv: true,
    });
    const uv = labels.at(-1).geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.015, 1 - 395 / 512);
  }
  box(body, ivory, 0, 2.60, 4.04, 1.70, 0.21, 0.058);
  decal(labels, regions.route, 0, 2.60, 4.007, 1.60, 0.175, Math.PI);
  box(body, green, 0.48, 1.55, 3.981, 1.21, 0.27, 0.37, 0.21);
  box(body, ink, 0.69, 1.898, 3.936, 0.7, 0.253, 0.128, 0.14);
  decal(labels, regions.dash, 0.69, 1.899, 3.867, 0.652, 0.203, Math.PI);
  rod(body, ink, [0.7, 1.41, 3.81], layout.wheel, 0.044);
  steering.push({ geo: new THREE.TorusGeometry(0.194, 0.018, 6, 22), color: ink });
  for (const a of [-1.95, 1.95, Math.PI])
    rod(steering, steel, [0, 0, 0], [0.18 * Math.sin(a), 0.18 * Math.cos(a), 0], 0.014);
  cylinder(steering, ochre, 0, 0, 0, 0.048, 0.048, 0.046, [Math.PI / 2, 0, 0]);
  box(body, ochre, -0.36, 1.39, 3.26, 0.255, 0.94, 0.266, 0.12);
  box(body, deep, -0.36, 1.878, 3.26, 0.218, 0.042, 0.237);
  box(body, ink, -0.36, 1.903, 3.26, 0.129, 0.009, 0.026);

  const axis = [0, 0, Math.PI / 2];
  for (const part of steelWheel(dims.wheelR, 0.336, ivory, deep, 8)) {
    part.geo.translate(0.04, 0, 0);
    wheel.push(part);
  }
  body.push({ geo: fittings.geometry() });

  // Leaf-local geometry starts at the hinge and runs towards +Z.
  const w = doorWidth / 2;
  box(doorLeaf, deep, 0, 0.82, w / 2, 0.057, 0.85, w - 0.025);
  for (const z of [0.022, w - 0.022]) box(doorLeaf, ivory, 0, 1.54, z, 0.058, 2.24, 0.042);
  for (const y of [1.237, 1.56, 2.62]) box(doorLeaf, ivory, 0, y, w / 2, 0.06, 0.054, w);
  box(doorLeaf, pale, -0.031, 1.29, w / 2, 0.012, 0.11, w - 0.083);
  doorGlass.push({
    geo: quad([
      [0, 1.265, 0.038],
      [0, 1.265, w - 0.038],
      [0, 2.6, w - 0.038],
      [0, 2.6, 0.038],
    ]),
  });

  box(mid, green, 0, 0.99, 0, 2.34, 1.03, 8.44, 0.14);
  box(mid, 0x818f80, 0, 2.12, 0, 2.32, 1.1, 8.28, 0.1);
  shell(mid, ivory, roof);
  for (const s of [-1, 1]) {
    box(mid, pale, s * 1.177, 1.31, 0, 0.017, 0.13, 8.19);
    for (const z of [-3.9, -2.8, -1.68, -0.54, 0.59, 1.72, 2.85, 3.94])
      box(mid, ivory, s * 1.169, 2.13, z, 0.02, 1.09, 0.061);
    for (const z of axles) cylinder(mid, rubber, s * 1.071, dims.wheelR, z, dims.wheelR, dims.wheelR, 0.23, axis, 14);
  }
  box(mid, ivory, 0, 2.64, 4.159, 1.76, 0.33, 0.078);
  return {
    body: shadeFromSill(merged(body),.405,1.678,.54),
    glass: merged(glass),
    signs: merged(labels),
    lamps: merged(lamps),
    wheel: merged(wheel),
    steering: merged(steering),
    middle: merged(mid),
    leaf: merged(doorLeaf),
    leafGlass: merged(doorGlass),
    paint: markShared(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getAnimeToonGradient('crisp3') })),
    needle: markShared(new THREE.BoxGeometry(0.007, 0.064, 0.005).translate(0, 0.032, 0)),
    needlePaint: markShared(new THREE.MeshBasicMaterial({ color: 0xffb168 })),
    lettering: markShared(new THREE.MeshBasicMaterial({ map: createAtlas() })),
  };
}

export function createLiujiangNightBus(materials, { isRemote = false } = {}) {
  prototype ??= buildPrototype();
  const p = prototype;
  const glazing = new THREE.MeshBasicMaterial({
    color: 0x9fc3bc,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const bus = assembleCompactCar({ ...p, glazing }, dims, layout, isRemote);
  const shadow = createBlobShadow(1.34, 4.48, 0.43);
  shadow.userData.keepWorldLayer = true;
  bus.group.getObjectByName(layout.name + 'Middle').add(shadow);
  // Four playable positions match the game's 1–4 seat controls. The other benches dress the saloon.
  const places = [
    [0.7, 3.22, '驾驶位'],
    [-0.76, 2.18, '前门靠窗座'],
    [0.76, -2.69, '后排左窗座'],
    [-0.76, -2.69, '后排右窗座'],
  ];
  for (const [i, [x, z, name]] of places.entries()) {
    const seat = bus.seats[i];
    seat.mount.position.set(x, 1.3, z);
    seat.name = name;
    seat.exitSide = -1;
    seat.exitZ = i < 2 ? doors[1] : doors[0];
  }
  const leaves = new THREE.InstancedMesh(p.leaf, p.paint, 4);
  const panes = new THREE.InstancedMesh(p.leafGlass, glazing, 4);
  leaves.name = 'FoldingDoorFrames';
  panes.name = 'FoldingDoorGlass';
  // The jambs span the length of the saloon; neither set ever leaves the bus bounds.
  leaves.frustumCulled = false;
  panes.frustumCulled = false;
  bus.lod0Group.add(leaves, panes);
  const needle = isRemote ? null : new THREE.Mesh(p.needle, p.needlePaint);
  if (needle) {
    needle.name = 'SpeedNeedle';
    needle.position.set(0.7, 1.898, 3.863);
    bus.lod0Group.add(needle);
  }
  const pose = new THREE.Object3D();
  let opening = -1;
  function setOpening(value) {
    if (value === opening) return;
    opening = value;
    const angle = value * 1.47,
      w = doorWidth / 2;
    for (const [i, z] of doors.entries()) {
      for (let j = 0; j < 2; j++) {
        pose.position.set(-halfWidth + (j ? w * Math.sin(angle) : 0), 0, z - w + (j ? w * Math.cos(angle) : 0));
        pose.rotation.y = j ? -angle : angle;
        pose.updateMatrix();
        leaves.setMatrixAt(2 * i + j, pose.matrix);
        panes.setMatrixAt(2 * i + j, pose.matrix);
      }
    }
    leaves.instanceMatrix.needsUpdate = true;
    panes.instanceMatrix.needsUpdate = true;
  }
  setOpening(0);
  const dispose = bus.dispose;
  bus.dispose = () => {
    leaves.dispose();
    panes.dispose();
    return dispose();
  };
  bus.getDoorOpening = () => opening;
  const cool = new THREE.Color(0x9fc3bc),
    warm = new THREE.Color(0xffcb83);
  const update = bus.update;
  bus.update = (dt, state = {}) => {
    update(dt, state);
    const step = Math.min(0.1, Math.max(0, dt)) * 1.9;
    setOpening(THREE.MathUtils.clamp(opening + (state.parked ? step : -step), 0, 1));
    const night = state.nightFactor ?? 0;
    glazing.color.copy(cool).lerp(warm, night);
    glazing.opacity = 0.16 + 0.16 * night;
    if (!isRemote)
      needle.rotation.z = THREE.MathUtils.degToRad(-120 + 240 * Math.min(1, (Math.abs(state.speed || 0) * 3.6) / 80));
  };
  bus.update(0);
  return bus;
}
