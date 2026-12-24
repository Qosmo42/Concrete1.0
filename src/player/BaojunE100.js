import { modelPlates } from './VehiclePlates.js';
import * as THREE from 'three';
import { Relief, distantAxles, roadWheel, windowSeal, shadeFromSill } from './VehicleDetails.js';
import { addSpeedReadout, sidePanel, shell, assembleCompactCar, box, cylinder, decal, quad, rod } from './ShopTruckModel.js';
import { markShared, mergeWithVertexColors } from './ProceduralAssetUtils.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';

const dims = Object.freeze({
  length: 2.488,
  width: 1.506,
  height: 1.67,
  wheelBase: 1.6,
  track: 1.31,
  wheelR: 0.257,
  radius: 0.84,
});
const layout = {
  name: 'BaojunE100',
  mirrorWheels: true,
  axles: [0.8, -0.8],
  seatX: 0.325,
  seatY: 0.493,
  seatZ: -0.13,
  wheel: [0.325, 1.003, 0.314],
  lightY: 0.77,
};
const pearl = 0xf1efe5,
  yellow = 0xf2c632,
  shade = 0xd2a532,
  charcoal = 0x343a40;
const rubber = 0x282d33,
  graphite = 0x485258,
  aluminum = 0xbec5c4,
  fabric = 0x647174;
const plate = [0, 0, 470, 110],
  cluster = [0, 155, 520, 170],
  badge = [500, 0, 210, 85];
let prototype;

function makeAtlas() {
  if (typeof document === 'undefined') return new THREE.DataTexture();
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  function text(value, x, y, font, color) {
    ctx.fillStyle = color;
    ctx.font = font;
    ctx.fillText(value, x, y);
  }
  const green = ctx.createLinearGradient(0, 0, 0, 110);
  green.addColorStop(0, '#edf5dc');
  green.addColorStop(1, '#81ba94');
  ctx.fillStyle = green;
  ctx.fillRect(...plate);
  ctx.strokeStyle = '#334940';
  ctx.lineWidth = 3;
  ctx.strokeRect(7, 5, 456, 100);
  text(modelPlates.e100, 235, 59, 'bold 67px sans-serif', '#23382e');
  ctx.fillStyle = '#303a40';
  ctx.fillRect(...badge);
  text('E100', 604, 44, 'italic bold 67px sans-serif', '#f0d364');
  ctx.fillStyle = '#16262c';
  ctx.fillRect(...cluster);
  text('READY', 78, 191, 'bold 27px sans-serif', '#aee5b0');
  text('km/h', 337, 270, '24px sans-serif', '#e1e7de');
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = i < 5 ? '#a8dab3' : '#4f6665';
    ctx.fillRect(380 + i * 14, 217 - i * 3, 9, 12 + i * 3);
  }
  // Ten equal atlas cells let every instance update its own readout without repainting a texture.
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = '#16262c';
    ctx.fillRect(i * 96, 352, 96, 144);
    text(String(i), i * 96 + 48, 429, 'bold 119px monospace', '#eff9db');
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makePrototype() {
  const body = [],
    glass = [],
    lamps = [],
    signs = [],
    wheels = [],
    steering = [],
    mid = [];
  const merged = (parts) => markShared(mergeWithVertexColors(parts));
  // Separate end caps and the two thin flanks leave the footwells and cabin hollow.
  const nose = [
    [0.59, 0.7, 0.43, 0.938],
    [0.91, 0.726, 0.37, 0.878],
    [1.16, 0.678, 0.35, 0.782],
    [1.221, 0.601, 0.37, 0.735],
  ];
  const tail = [
    [-1.219, 0.617, 0.367, 0.87],
    [-1.14, 0.719, 0.343, 0.922],
    [-1.045, 0.728, 0.39, 0.985],
  ];
  // Narrow the enclosed parts below the wheel arches; the flanks carry the sculpted exterior.
  shell(
    body,
    pearl,
    nose.map(([z, w, b, t]) => [z, w, Math.max(0.558, b), t]),
  );
  shell(body, pearl, tail);
  shell(body, charcoal, [
    [1.03, 0.7, 0.29, 0.555],
    [1.175, 0.676, 0.293, 0.553],
    [1.242, 0.596, 0.325, 0.514],
  ]);
  shell(body, charcoal, [
    [-1.24, 0.612, 0.3, 0.466],
    [-1.16, 0.712, 0.28, 0.505],
    [-1.066, 0.717, 0.29, 0.5],
  ]);
  box(body, charcoal, 0, 0.3, 0, 1.21, 0.12, 2.13);
  box(body, graphite, 0, 0.373, -0.18, 1.34, 0.058, 1.71);

  const arch = (z, r) =>
    Array.from({ length: 13 }, (_, i) => {
      const a = (i * Math.PI) / 12;
      return [z - Math.cos(a) * r, dims.wheelR + Math.sin(a) * r];
    });
  const contour = [
    [-1.18, 0.43],
    ...arch(-0.8, 0.284),
    ...arch(0.8, 0.284),
    [1.105, 0.44],
    [1.12, 0.747],
    [0.94, 0.837],
    [0.62, 0.929],
    [0.17, 0.927],
    [-0.49, 0.961],
    [-0.88, 1.024],
    [-1.16, 0.91],
  ];
  const roof = [
    [-1.049, 0.567, 1.52, 1.572],
    [-0.89, 0.653, 1.594, 1.652],
    [-0.44, 0.663, 1.61, 1.67],
    [0.16, 0.636, 1.578, 1.635],
    [0.277, 0.594, 1.529, 1.592],
  ];
  shell(body, yellow, roof);
  const windshield = [
    [-0.695, 0.94, 0.66],
    [0.695, 0.94, 0.66],
    [0.596, 1.547, 0.251],
    [-0.596, 1.547, 0.251],
  ];
  const backlight = [
    [-0.65, 1.012, -1.155],
    [0.65, 1.012, -1.155],
    [0.559, 1.535, -1.011],
    [-0.559, 1.535, -1.011],
  ];
  glass.push({ geo: quad(windshield) }, { geo: quad(backlight.reverse()) });
  for (const s of [-1, 1]) {
    sidePanel(body, pearl, s * 0.716, contour, 0.049);
    // Graphite wheel arch mouldings with a pearl shoulder still visible above them.
    for (const z of layout.axles) {
      sidePanel(body, charcoal, s * 0.736, [...arch(z, 0.285), ...arch(z, 0.332).reverse()], 0.033);
    }
    sidePanel(
      body,
      charcoal,
      s * 0.733,
      [
        [-0.52, 0.294],
        [0.52, 0.294],
        [0.53, 0.392],
        [0.34, 0.445],
        [-0.45, 0.42],
      ],
      0.034,
    );
    sidePanel(
      body,
      yellow,
      s * 0.752,
      [
        [-0.46, 0.34],
        [0.465, 0.34],
        [0.423, 0.36],
        [-0.43, 0.363],
      ],
      0.008,
    );
    const window = [
      [s * 0.724, 0.947, 0.608],
      [s * 0.717, 0.982, -0.598],
      [s * 0.633, 1.555, -0.647],
      [s * 0.608, 1.55, 0.205],
    ];
    glass.push({ geo: quad(window) });
    rod(body, charcoal, [s * 0.7, 0.932, 0.67], [s * 0.601, 1.56, 0.237], 0.042);
    rod(body, graphite, [s * 0.713, 0.936, 0.638], [s * 0.719, 0.987, -0.65], 0.022);
    // A broad, swept yellow rear pillar frames a small dark quarter light.
    sidePanel(
      body,
      yellow,
      s * 0.641,
      [
        [-0.64, 0.969],
        [-1.126, 0.96],
        [-1.025, 1.524],
        [-0.91, 1.607],
        [-0.59, 1.618],
      ],
      0.118,
    );
    sidePanel(
      body,
      graphite,
      s * 0.706,
      [
        [-0.705, 1.082],
        [-0.99, 1.071],
        [-0.924, 1.458],
        [-0.71, 1.505],
      ],
      0.011,
    );
    rod(body, charcoal, [s * 0.704, 0.977, -0.635], [s * 0.631, 1.575, -0.633], 0.032);
    for (const [a, b] of [
      [
        [s * 0.743, 0.941, -0.613],
        [s * 0.743, 0.577, -0.584],
      ],
      [
        [s * 0.743, 0.577, -0.584],
        [s * 0.743, 0.429, -0.424],
      ],
      [
        [s * 0.743, 0.429, -0.424],
        [s * 0.743, 0.43, 0.4],
      ],
      [
        [s * 0.743, 0.43, 0.4],
        [s * 0.743, 0.55, 0.52],
      ],
    ])
      rod(body, graphite, a, b, 0.007);
    box(body, charcoal, s * 0.745, 0.851, -0.49, 0.02, 0.035, 0.108, 0.22);
    rod(body, charcoal, [s * 0.687, 1, 0.51], [s * 0.796, 1.019, 0.53], 0.023);
    box(body, yellow, s * 0.82, 1.05, 0.534, 0.128, 0.09, 0.132, 0.34);
    box(body, aluminum, s * 0.821, 1.052, 0.465, 0.095, 0.058, 0.008);
    box(body, charcoal, s * 0.516, 0.747, 1.145, 0.253, 0.096, 0.092, 0.36, [0, s * 0.25, s * 0.13]);
    box(lamps, 0xf9f2d5, s * 0.514, 0.753, 1.19, 0.203, 0.055, 0.019, 0.21, [0, s * 0.25, s * 0.13]);
    box(lamps, 0xff9433, s * 0.619, 0.751, 1.171, 0.035, 0.048, 0.027, 0, [0, s * 0.25, 0]);
    sidePanel(
      body,
      charcoal,
      s * 0.718,
      [
        [-1.188, 0.795],
        [-1.112, 0.831],
        [-1.067, 0.952],
        [-1.169, 0.927],
      ],
      0.032,
    );
    box(lamps, 0xcc413d, s * 0.624, 0.864, -1.196, 0.148, 0.155, 0.042, 0.22, [0, -s * 0.27, -s * 0.13]);
    box(lamps, 0xff963a, s * 0.622, 0.789, -1.216, 0.131, 0.021, 0.014);
    // Cabin: door inserts, grab handles, upright striped cushions and headrests.
    box(body, graphite, s * 0.683, 0.689, -0.02, 0.052, 0.314, 0.995, 0.16);
    box(body, yellow, s * 0.644, 0.718, 0.015, 0.041, 0.049, 0.29, 0.2);
    const sx = s * layout.seatX;
    box(body, fabric, sx, 0.486, -0.12, 0.452, 0.13, 0.44, 0.3);
    box(body, fabric, sx, 0.768, -0.328, 0.437, 0.48, 0.115, 0.25, [-0.12, 0, 0]);
    box(body, charcoal, sx, 0.791, -0.261, 0.302, 0.317, 0.024, 0.2, [-0.12, 0, 0]);
    for (const dx of [-0.092, 0, 0.092])
      box(body, fabric, sx + dx, 0.794, -0.245, 0.009, 0.255, 0.01, 0, [-0.12, 0, 0]);
    box(body, graphite, sx, 1.091, -0.355, 0.212, 0.158, 0.102, 0.23);
  }
  // Front fascia and the early Baojun shield. The inset strip joins the two headlamps.
  box(body, graphite, 0, 0.726, 1.223, 0.825, 0.061, 0.018, 0.25);
  box(body, aluminum, 0, 0.747, 1.234, 0.728, 0.012, 0.008);
  // The chrome shield projects past the grille; its tapered base is visible in front view.
  const shieldShape = new THREE.Shape([
    new THREE.Vector2(-0.042, 0.763),
    new THREE.Vector2(0.042, 0.763),
    new THREE.Vector2(0.033, 0.714),
    new THREE.Vector2(0, 0.691),
    new THREE.Vector2(-0.033, 0.714),
  ]);
  body.push({ geo: new THREE.ShapeGeometry(shieldShape), color: aluminum, pos: [0, 0, 1.244] });
  rod(body, charcoal, [-0.021, 0.733, 1.246], [0.012, 0.75, 1.246], 0.007);
  // Slightly inset charcoal intake, dotted perforations and separate corner lamps.
  box(body, graphite, 0, 0.451, 1.241, 0.812, 0.139, 0.018, 0.28);
  for (const s of [-1, 1]) {
    for (let row = 0; row < 2; row++)
      for (let j = 0; j < 3; j++)
        box(body, rubber, s * (0.204 + j * 0.061 + row * 0.01), 0.437 + row * 0.036, 1.252, 0.041, 0.014, 0.005);
    box(body, pearl, s * 0.535, 0.449, 1.22, 0.154, 0.14, 0.073, 0.27, [0, s * 0.24, 0]);
    cylinder(body, graphite, s * 0.537, 0.449, 1.255, 0.049, 0.049, 0.018, [Math.PI / 2, 0, 0], 10);
    cylinder(lamps, 0xf4e8bb, s * 0.537, 0.449, 1.266, 0.028, 0.028, 0.011, [Math.PI / 2, 0, 0], 10);
  }
  decal(signs, plate, 0, 0.455, 1.256, 0.341, 0.079, 0);
  decal(signs, plate, 0, 0.588, -1.223, 0.341, 0.079, Math.PI);
  decal(signs, badge, -0.425, 0.698, -1.225, 0.133, 0.046, Math.PI);
  box(body, charcoal, 0, 0.947, -1.137, 1.23, 0.062, 0.072, 0.22);
  rod(body, charcoal, [0.389, 0.95, 0.669], [0.043, 0.965, 0.658], 0.009);
  rod(body, charcoal, [-0.027, 1.041, -1.152], [0.295, 1.072, -1.148], 0.008);
  box(body, graphite, 0, 0.736, -0.792, 1.24, 0.042, 0.46);
  // Floating digital cluster, open passenger shelf, centre drive selector and pedals.
  box(body, charcoal, 0, 0.898, 0.471, 1.354, 0.16, 0.289, 0.18);
  box(body, pearl, 0, 0.877, 0.316, 1.256, 0.06, 0.024);
  box(body, graphite, -0.282, 0.804, 0.348, 0.48, 0.049, 0.14);
  for (const x of [-0.568, -0.082, 0.581]) {
    box(body, charcoal, x, 0.886, 0.299, 0.094, 0.046, 0.014);
    box(body, aluminum, x, 0.887, 0.289, 0.066, 0.007, 0.009);
  }
  box(body, graphite, 0.325, 1.03, 0.492, 0.086, 0.17, 0.039, 0.18);
  box(body, graphite, 0.325, 1.162, 0.472, 0.354, 0.155, 0.055, 0.23);
  decal(signs, cluster, 0.325, 1.162, 0.442, 0.317, 0.118, Math.PI);
  box(body, graphite, 0, 0.539, 0.067, 0.132, 0.107, 0.267, 0.19);
  cylinder(body, aluminum, 0, 0.609, 0.083, 0.043, 0.043, 0.039);
  cylinder(body, charcoal, 0, 0.631, 0.083, 0.031, 0.031, 0.01);
  for (const x of [0.26, 0.42]) box(body, charcoal, x, 0.442, 0.482, 0.062, 0.071, 0.026, 0, [-0.28, 0, 0]);
  rod(body, graphite, [0.325, 0.88, 0.442], layout.wheel, 0.036);
  steering.push({ geo: new THREE.TorusGeometry(0.15, 0.016, 6, 20), color: rubber });
  for (const angle of [-1.29, 1.29, Math.PI]) {
    rod(steering, aluminum, [0, 0, 0], [Math.sin(angle) * 0.139, Math.cos(angle) * 0.139, 0], 0.013);
  }
  box(steering, graphite, 0, 0, -0.004, 0.112, 0.079, 0.043, 0.24);
  box(steering, yellow, 0, 0.011, -0.029, 0.046, 0.01, 0.005);
  rod(body, charcoal, [0, 1.546, 0.213], [0, 1.482, 0.161], 0.009);
  box(body, graphite, 0, 1.476, 0.146, 0.17, 0.058, 0.029, 0.2);
  box(body, aluminum, 0, 1.476, 0.128, 0.145, 0.037, 0.005);
  wheels.push({
    geo: roadWheel(dims.wheelR, 0.154, {
      compact: true,
      spokes: 5,
      twist: 0.32,
      spoke: 0.224,
      dish: 0.711,
      cap: yellow,
      center: 0.239,
      studs: 4,
      edge: 0xc3bca9,
      rim: 0x74828a,
      pinstripe: 0xf7c141,
      n: 16,
    }),
  });
  const trim = new Relief(),
    running = new Relief();
  windowSeal(trim, [0.695, 0.94, 0.66], [0.596, 1.547, 0.251], 1, { wiper: false });
  windowSeal(trim, [0.65, 1.012, -1.155], [0.559, 1.535, -1.011], -1, { wiper: false });
  trim.surround(0, 0.455, 1.253, 0.385, 0.107, 0.012, 0.012, -0.005, 0x262e35);
  trim.surround(0, 0.588, -1.219, 0.381, 0.11, 0.016, 0.013, 0.002, 0x393939, -1);
  trim.bezel(0, 0.587, -1.217, 0.403, 0.128, 0.018, 0xad9e86, -1);
  trim.bezel(0, 0.819, -1.224, 0.214, 0.047, 0.018, 0x282e32, -1);
  trim.bezel(0, 0.83, -1.228, 0.174, 0.014, 0.006, 0x9da5a0, -1);
  trim.bezel(0, 0.401, -1.223, 0.882, 0.073, 0.026, 0x636967, -1);
  trim.bezel(0, 0.955, -1.181, 1.176, 0.013, 0.006, 0x909893, -1);
  trim.bezel(0, 1.534, -1.041, 0.379, 0.053, 0.017, 0x2a2f32, -1);
  running.bezel(0, 1.532, -1.044, 0.325, 0.027, 0.012, 0xd52730, -1);
  for (const sign of [-1, 1]) {
    // The early E100 has swept-back eyebrows with the projector below.
    const v = (x, y, z) => [sign * x, y, z];
    const brow = [
      v(0.368, 0.77, 1.229),
      v(0.604, 0.808, 1.17),
      v(0.662, 0.777, 1.148),
      v(0.629, 0.702, 1.192),
      v(0.399, 0.691, 1.243),
    ];
    trim.strip(brow.slice(0, 3), [0, -0.014, -0.077], pearl, 2);
    trim.face([brow[2], brow[3], v(0.648, 0.709, 1.114), v(0.653, 0.767, 1.071)], charcoal, sign);
    trim.face(brow, 0x242b33, 3, [1.7, 1.8, 1, 0.61, 0.92]);
    trim.turn(
      3,
      sign * 0.501,
      0.743,
      1.211,
      [
        [0.064, 0, 0x213041],
        [0.053, 0.009, 0xabb7c2],
        [0.043, 0.011, 0x233744],
        [0, 0.014, 0x121b28],
      ],
      12,
      0,
      0.82,
    );
    running.turn(
      3,
      sign * 0.501,
      0.743,
      1.226,
      [
        [0.036, 0, 0xa4d9e1],
        [0, 0.004, 0xf4fbff],
      ],
      10,
      0,
      0.8,
    );
    running.strip(
      [v(0.395, 0.761, 1.235), v(0.603, 0.796, 1.186), v(0.635, 0.782, 1.169)],
      [0, 0.011, 0],
      0xf2fcff,
      3,
    );
    trim.turn(
      3,
      sign * 0.537,
      0.449,
      1.263,
      [
        [0.061, 0, 0x2f3331],
        [0.052, 0.004, 0xb1a99e],
        [0.046, 0.005, 0x4d504d],
        [0.03, 0.005, 0x262930],
      ],
      12,
    );
    trim.face(
      [v(0.721, 0.793, -1.214), v(0.721, 0.921, -1.214), v(0.707, 0.928, -1.11), v(0.732, 0.802, -1.095)],
      0x4b2d31,
      sign,
    );
    trim.surround(sign * 0.626, 0.855, -1.217, 0.194, 0.209, 0.038, 0.02, 0.012, 0x362832, -1);
    trim.bezel(sign * 0.627, 0.861, -1.23, 0.129, 0.071, 0.021, 0x57161c, -1);
    running.bezel(sign * 0.627, 0.861, -1.233, 0.096, 0.031, 0.012, 0xee3941, -1);
    trim.bezel(sign * 0.632, 0.909, -1.235, 0.099, 0.009, 0.004, 0xfca094, -1);
    trim.bezel(sign * 0.506, 0.417, -1.219, 0.097, 0.041, 0.016, 0xcc3842, -1);
    trim.strip(
      [v(0.744, 0.733, -0.564), v(0.744, 0.713, -0.385), v(0.744, 0.657, 0.556)],
      [0, -0.008, 0],
      0xe1cda7,
      sign,
    );
    trim.strip(
      [v(0.744, 0.913, -0.578), v(0.744, 0.897, 0.142), v(0.744, 0.871, 0.556)],
      [0, 0.01, 0],
      0xb2a995,
      sign,
    );
    trim.strip([v(0.747, 0.469, -0.4), v(0.747, 0.469, 0.326)], [0, -0.016, 0], 0xe7b52e, sign);
    trim.bezel(sign * 0.817, 1.048, 0.461, 0.109, 0.073, 0.016, 0x303742, -1);
    trim.bezel(sign * 0.817, 1.048, 0.459, 0.089, 0.054, 0.016, 0x849caa, -1);
    for (let k = 0; k < 4; k++)
      trim.strip(
        [v(0.646, 1.099 + 0.041 * k, -0.721), v(0.639, 1.127 + 0.041 * k, -0.918)],
        [0, 0.014, 0],
        0x657072,
        sign,
      );
  }
  body.push({ geo: trim.geometry() });
  lamps.push({ geo: running.geometry() });
  shell(mid, pearl, [
    [-1.177, 0.676, 0.33, 0.92],
    [-0.72, 0.738, 0.31, 0.97],
    [0.63, 0.737, 0.31, 0.94],
    [1.152, 0.636, 0.36, 0.76],
  ]);
  shell(mid, graphite, [
    [-1.147, 0.644, 0.93, 1.02],
    [-0.975, 0.635, 0.93, 1.57],
    [0.219, 0.601, 0.93, 1.57],
    [0.643, 0.68, 0.93, 0.95],
  ]);
  shell(mid, yellow, roof);
  const far = distantAxles(dims, layout.axles, 0.16, rubber, aluminum);
  far.bezel(0, 0.433, 1.155, 0.87, 0.128, 0.043, charcoal);
  far.bezel(0, 0.749, 1.157, 0.812, 0.111, 0.035, charcoal);
  far.bezel(0, 0.627, -1.18, 0.363, 0.112, 0.009, 0x80bc99, -1);
  for (const side of [-1, 1]) {
    far.strip(
      [
        [side * 0.651, 0.967, -0.54],
        [side * 0.65, 1.529, -0.784],
      ],
      [0, 0, -0.13],
      yellow,
      side,
    );
  }
  mid.push({ geo: far.geometry() });

  const speedDigits = [];
  for (const x of [0.359, 0.359 - 0.031]) decal(speedDigits, [0, 352, 96, 144], x, 1.164, 0.439, 0.03, 0.051, Math.PI);
  const digitalSpeed = merged(speedDigits);
  const slotArr = new Float32Array(digitalSpeed.attributes.position.count);
  for (let i = 0; i < slotArr.length; i++) slotArr[i] = i < 4 ? 1 : 2;
  digitalSpeed.setAttribute('aDigitSlot', new THREE.BufferAttribute(slotArr, 1));

  return {
    body: shadeFromSill(merged(body),.236,.87,.55),
    middle: merged(mid),
    glass: merged(glass),
    lamps: merged(lamps),
    signs: merged(signs),
    wheel: merged(wheels),
    steering: merged(steering),
    digitalSpeed,
    paint: markShared(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getAnimeToonGradient('crisp3') })),
    glazing: markShared(
      new THREE.MeshBasicMaterial({
        color: 0x89aab1,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
    lettering: markShared(new THREE.MeshBasicMaterial({ map: makeAtlas() })),
  };
}

function attachSharedSpeedReadout(car, geo, baseMat) {
  const uDigits = { value: new THREE.Vector2(0, 0) };
  const mat = baseMat.clone();
  if (mat.userData) {
    mat.userData = { ...mat.userData };
    delete mat.userData.__lzShared;
  }
  mat.customProgramCacheKey = () => 'shared-speed-2digit-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDigits = uDigits;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aDigitSlot;\nuniform vec2 uDigits;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        #ifdef USE_MAP
        float dOff = aDigitSlot < 1.5 ? uDigits.x : uDigits.y;
        vMapUv.x += dOff * (96.0 / 1024.0);
        #endif`,
      );
  };
  const readout = new THREE.Mesh(geo, mat);
  readout.name = 'DigitalSpeed';
  car.lod0Group.add(readout);
  let lastSpeed = -1;
  const update = car.update;
  car.update = (dt, state = {}) => {
    update(dt, state);
    const speed = Math.min(99, Math.round(Math.abs(state.speed || 0) * 3.6));
    if (speed === lastSpeed) return;
    lastSpeed = speed;
    uDigits.value.set(Math.floor(speed / 10), speed % 10);
  };
}

export function createBaojunE100(materials, { isRemote = false } = {}) {
  prototype ??= makePrototype();
  const car = assembleCompactCar(prototype, dims, layout, isRemote);
  car.seats[0].gripYaw = 0.22;
  if (isRemote) return car;
  attachSharedSpeedReadout(car, prototype.digitalSpeed, prototype.lettering);
  return car;
}
