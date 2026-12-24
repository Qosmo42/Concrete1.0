import { modelPlates } from './VehiclePlates.js';
import * as THREE from 'three';
import { Relief, distantAxles, roadWheel, windowSeal, shadeFromSill } from './VehicleDetails.js';
import {
  addSpeedReadout,
  assembleCompactCar,
  box,
  cylinder,
  decal,
  quad,
  rod,
  shell,
  sidePanel,
} from './ShopTruckModel.js';
import { markShared, mergeWithVertexColors } from './ProceduralAssetUtils.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';

const dims = Object.freeze({
  length: 3.381,
  width: 1.685,
  height: 1.721,
  wheelBase: 2.11,
  track: 1.455,
  wheelR: 0.319,
  radius: 0.94,
});
const layout = {
  mirrorWheels: true,
  name: 'YaobuYepCamper',
  axles: [1.045, -1.065],
  seatX: 0.36,
  seatRows: [
    [0.555, 0.155],
    [0.555, -0.65],
  ],
  wheel: [0.36, 1.044, 0.605],
  lightY: 0.9,
};
const moss = 0x788263,
  deepMoss = 0x475947,
  cream = 0xf3e5c9,
  canvas = 0xe6c99a,
  clay = 0xc77349;
const ink = 0x2e373a,
  black = 0x23292c,
  grey = 0x546063,
  alloy = 0xaeb7b0,
  rubber = 0x272c30;
const plate = [0, 0, 455, 94],
  campBadge = [470, 0, 530, 95],
  tailScreen = [0, 100, 380, 230],
  maps = [392, 100, 625, 230];
const caseX = -0.851,
  caseY = 1.815,
  outerX = -2.75,
  outerY = 1.735;
let cached;

function atlas() {
  if (typeof document === 'undefined') return new THREE.DataTexture();
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d');
  function fill(color, rect) {
    g.fillStyle = color;
    g.fillRect(...rect);
  }
  function text(str, x, y, font, color) {
    g.fillStyle = color;
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(str, x, y);
  }
  function path(points, color, stroke = 0) {
    g.beginPath();
    g.moveTo(...points[0]);
    for (const p of points.slice(1)) g.lineTo(...p);
    if (stroke) {
      g.strokeStyle = color;
      g.lineWidth = stroke;
      g.stroke();
    } else {
      g.closePath();
      g.fillStyle = color;
      g.fill();
    }
  }
  fill('#bcd7a7', plate);
  g.strokeStyle = '#38634e';
  g.lineWidth = 4;
  g.strokeRect(6, 5, 443, 84);
  text(modelPlates.yepcamp, 226, 49, 'bold 60px sans-serif', '#213c33');
  fill('#384a3f', campBadge);
  text('△  窑埠露营', 733, 43, 'bold 54px serif', '#fae7be');
  fill('#354e4a', tailScreen);
  g.fillStyle = '#ecbd73';
  g.beginPath();
  g.arc(284, 156, 28, 0, Math.PI * 2);
  g.fill();
  path(
    [
      [3, 224],
      [81, 155],
      [131, 201],
      [191, 148],
      [310, 233],
      [376, 186],
      [376, 255],
      [3, 255],
    ],
    '#75927c',
  );
  path(
    [
      [3, 233],
      [98, 201],
      [158, 235],
      [240, 185],
      [376, 239],
      [376, 268],
      [3, 268],
    ],
    '#506f61',
  );
  path(
    [
      [0, 256],
      [175, 238],
      [123, 256],
      [235, 265],
      [109, 279],
      [210, 263],
      [90, 260],
      [130, 250],
    ],
    '#eed4a1',
  );
  text('窑 埠 露 营', 192, 300, 'bold 38px serif', '#ffeaca');
  fill('#18282a', maps);
  text('READY', 448, 135, 'bold 24px sans-serif', '#9ddbaf');
  text('km/h', 612, 261, '22px sans-serif', '#e7e7cb');
  fill('#647b66', [687, 110, 318, 210]);
  path(
    [
      [687, 248],
      [742, 197],
      [791, 195],
      [844, 160],
      [922, 143],
      [1005, 104],
    ],
    '#accdc1',
    20,
  );
  path(
    [
      [695, 292],
      [751, 244],
      [810, 238],
      [873, 199],
      [948, 192],
      [994, 164],
    ],
    '#efd19d',
    7,
  );
  g.fillStyle = '#ce784d';
  g.beginPath();
  g.arc(873, 199, 9, 0, Math.PI * 2);
  g.fill();
  text('窑埠古镇', 900, 248, 'bold 25px sans-serif', '#fff1d2');
  for (let i = 0; i < 10; i++) {
    fill('#18282a', [i * 96, 352, 96, 144]);
    text(String(i), i * 96 + 48, 428, 'bold 119px monospace', '#f5edcd');
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function buildAwning() {
  const parts = [];
  // The two slightly pitched strips meet at a ridge. Broad canvas panels and alternating narrow woven bands.
  const widths = [0.115, 0.034, 0.59, 0.025, 0.63, 0.026, 0.59, 0.034, 0.115];
  let z = -1.36;
  for (const [i, width] of widths.entries()) {
    const stripes = [clay, deepMoss, canvas, cream, canvas, cream, canvas, deepMoss, clay];
    const next = z + width;
    for (const [a, b] of [
      [
        [caseX, caseY],
        [-1.72, 1.806],
      ],
      [
        [-1.72, 1.806],
        [outerX, outerY],
      ],
    ]) {
      const vertices = [
        [a[0], a[1], z],
        [a[0], a[1], next],
        [b[0], b[1], next],
        [b[0], b[1], z],
      ];
      parts.push(
        { geo: quad(vertices), color: stripes[i] },
        { geo: quad(vertices.slice().reverse()), color: stripes[i] },
      );
    }
    z = next;
  }
  box(parts, deepMoss, outerX, outerY - 0.018, (z - 1.36) / 2, 0.035, 0.051, z + 1.36);
  for (const pz of [-1.3, z - 0.06]) {
    rod(parts, ink, [outerX, outerY, pz], [outerX, 0.035, pz], 0.018);
    cylinder(parts, alloy, outerX, 0.81, pz, 0.024, 0.024, 0.065, null, 8);
    box(parts, ink, outerX, 0.022, pz, 0.092, 0.036, 0.088);
    rod(parts, alloy, [outerX, outerY - 0.24, pz], [outerX + 0.24, outerY, pz], 0.012);
  }
  // Ties and stitched hem are included in the original packed morph.
  for (let k = 0; k < 12; k++) {
    const pz = -1.277 + (z + 1.354) * (k / 12);
    box(parts, k % 2 === 0 ? clay : cream, outerX, outerY - 0.071, pz, 0.023, 0.066, 0.171);
  }
  for (const end of [-1.3, z - 0.06]) {
    box(parts, clay, outerX, 0.812, end, 0.047, 0.039, 0.056);
    box(parts, clay, outerX, 0.144, end, 0.039, 0.057, 0.044);
  }
  const g = mergeWithVertexColors(parts);
  const packed = g.attributes.position.clone();
  for (let i = 0; i < packed.count; i++) {
    packed.setX(i, caseX + (packed.getX(i) - caseX) * 0.012);
    packed.setY(i, caseY + (packed.getY(i) - caseY) * 0.02);
  }
  g.morphAttributes.position = [packed];
  return markShared(g);
}

function buildPrototype() {
  const body = [],
    glass = [],
    lamps = [],
    signs = [],
    wheel = [],
    steering = [],
    middle = [];
  const merge = (parts) => markShared(mergeWithVertexColors(parts));
  const axleArch = (z, r) =>
    Array.from({ length: 9 }, (_, i) => {
      const a = (i * Math.PI) / 8;
      return [z - Math.cos(a) * r, dims.wheelR + Math.sin(a) * r];
    });
  const outline = [
    [-1.6, 0.42],
    ...axleArch(-1.065, 0.351),
    ...axleArch(1.045, 0.351),
    [1.61, 0.43],
    [1.605, 0.959],
    [1.35, 1.01],
    [0.748, 1.05],
    [-1.56, 1.056],
    [-1.605, 0.96],
  ];
  const bonnet = [
    [0.756, 0.788, 0.718, 1.052],
    [1.28, 0.792, 0.713, 1.029],
    [1.56, 0.768, 0.71, 0.995],
    [1.615, 0.711, 0.713, 0.964],
  ];
  const top = [
    [-1.548, 0.703, 1.611, 1.664],
    [-1.458, 0.762, 1.641, 1.707],
    [-0.87, 0.765, 1.65, 1.721],
    [0.466, 0.751, 1.644, 1.706],
    [0.61, 0.722, 1.601, 1.665],
  ];
  const tailWall = [
    [-1.614, 0.742, 0.459, 1.089],
    [-1.52, 0.798, 0.421, 1.106],
  ];
  const bumpers = [
    [
      [-1.686, 0.72, 0.34, 0.538],
      [-1.581, 0.807, 0.321, 0.579],
      [-1.496, 0.804, 0.348, 0.58],
    ],
    [
      [1.486, 0.796, 0.34, 0.64],
      [1.604, 0.814, 0.336, 0.631],
      [1.685, 0.736, 0.385, 0.578],
    ],
  ];
  shell(body, moss, bonnet);
  shell(body, moss, tailWall);
  shell(body, cream, top);
  for (const shape of bumpers) shell(body, ink, shape);
  box(body, black, 0, 0.365, -0.01, 1.28, 0.13, 2.98);
  box(body, grey, 0, 0.423, -0.17, 1.5, 0.045, 2.24);
  shell(body, moss, [
    [1.486, 0.792, 0.53, 0.807],
    [1.627, 0.751, 0.547, 0.802],
  ]);
  // Gloss-black front mask, four horizontally stacked light bars on each side and alloy skid plate.
  box(body, black, 0, 0.869, 1.603, 1.506, 0.205, 0.084, 0.24);
  box(body, alloy, 0, 0.402, 1.669, 0.78, 0.072, 0.034, 0.2, [-0.12, 0, 0]);
  box(body, grey, 0, 0.553, 1.662, 0.72, 0.087, 0.032, 0.15);
  for (let i = -3; i <= 3; i++) box(body, black, i * 0.084, 0.552, 1.681, 0.045, 0.032, 0.008, 0, [0, 0, -0.14]);
  for (const s of [-1, 1]) {
    box(body, grey, s * 0.643, 0.47, 1.652, 0.168, 0.087, 0.058, 0.2);
    box(body, clay, s * 0.634, 0.472, 1.684, 0.068, 0.033, 0.013, 0.15);
    for (let i = 0; i < 4; i++)
      box(lamps, 0xfff6dc, s * 0.557, 0.818 + i * 0.033, 1.649, 0.249 - Math.abs(i - 1.5) * 0.025, 0.016, 0.014);
    box(lamps, 0xff9741, s * 0.72, 0.874, 1.624, 0.025, 0.098, 0.021);
    rod(body, alloy, [s * 0.066, 0.892, 1.649], [0, 0.923, 1.651], 0.009);
    rod(body, alloy, [s * 0.066, 0.892, 1.649], [0, 0.86, 1.651], 0.009);
  }
  decal(signs, plate, 0, 0.685, 1.635, 0.34, 0.073, 0);
  const wind = [
    [-0.765, 1.052, 0.807],
    [0.765, 1.052, 0.807],
    [0.702, 1.613, 0.573],
    [-0.702, 1.613, 0.573],
  ];
  const back = [
    [-0.726, 1.102, -1.557],
    [0.726, 1.102, -1.557],
    [0.704, 1.614, -1.484],
    [-0.704, 1.614, -1.484],
  ];
  glass.push({ geo: quad(wind) }, { geo: quad(back.reverse()) });
  for (const s of [-1, 1]) {
    const flank = s * 0.801;
    sidePanel(body, moss, flank, outline, 0.043);
    for (const z of layout.axles)
      sidePanel(body, ink, s * 0.813, [...axleArch(z, 0.347), ...axleArch(z, 0.407).reverse()], 0.059);
    box(body, ink, s * 0.8, 0.392, -0.025, 0.07, 0.13, 1.34, 0.16);
    box(body, grey, s * 0.819, 0.408, -0.025, 0.057, 0.025, 1.22);
    // One large door and a fixed rear quarter light per side.
    glass.push(
      {
        geo: quad([
          [flank, 1.054, 0.744],
          [flank, 1.054, -0.46],
          [s * 0.742, 1.626, -0.46],
          [s * 0.725, 1.615, 0.539],
        ]),
      },
      {
        geo: quad([
          [flank, 1.063, -0.54],
          [flank, 1.063, -1.418],
          [s * 0.74, 1.616, -1.391],
          [s * 0.741, 1.626, -0.54],
        ]),
      },
    );
    rod(body, ink, [s * 0.776, 1.042, 0.81], [s * 0.711, 1.63, 0.562], 0.042);
    box(body, ink, s * 0.772, 1.337, -0.494, 0.075, 0.6, 0.078, 0, [0, 0, s * 0.092]);
    box(body, moss, s * 0.76, 1.34, -1.477, 0.095, 0.596, 0.131, 0.15, [-0.077, 0, s * 0.073]);
    box(body, ink, s * 0.793, 1.046, -0.34, 0.061, 0.035, 2.19);
    for (const [z1, y1, z2, y2] of [
      [-0.477, 1.046, -0.474, 0.567],
      [-0.474, 0.567, -0.412, 0.496],
      [-0.412, 0.496, 0.563, 0.496],
      [0.563, 0.496, 0.628, 0.578],
      [0.628, 0.578, 0.69, 0.933],
    ])
      rod(body, deepMoss, [s * 0.825, y1, z1], [s * 0.825, y2, z2], 0.007);
    box(body, ink, s * 0.829, 0.962, -0.317, 0.021, 0.035, 0.155, 0.19);
    rod(body, ink, [s * 0.797, 1.064, 0.626], [s * 0.9, 1.114, 0.65], 0.022);
    box(body, ink, s * 0.911, 1.126, 0.66, 0.15, 0.116, 0.126, 0.26);
    box(body, moss, s * 0.913, 1.165, 0.66, 0.146, 0.044, 0.121, 0.22);
    box(body, alloy, s * 0.909, 1.128, 0.591, 0.118, 0.073, 0.009);
    decal(signs, campBadge, s * 0.827, 0.852, -1.095, 0.54, 0.103, (s * Math.PI) / 2);
    // Front and rear seats use the same anchoring coordinates as the controller.
    for (const [seatY, seatZ] of layout.seatRows) {
      const x = s * layout.seatX;
      box(body, grey, x, seatY, seatZ, 0.49, 0.116, 0.426, 0.24);
      box(body, canvas, x, seatY + 0.062, seatZ, 0.399, 0.037, 0.356, 0.2);
      box(body, deepMoss, x, 0.862, seatZ - 0.192, 0.463, 0.503, 0.104, 0.23, [-0.15, 0, 0]);
      box(body, canvas, x, 0.866, seatZ - 0.133, 0.337, 0.332, 0.03, 0.16, [-0.15, 0, 0]);
      box(body, clay, x, 0.919, seatZ - 0.129, 0.329, 0.024, 0.026, 0, [-0.15, 0, 0]);
      box(body, grey, x, 1.203, seatZ - 0.232, 0.228, 0.152, 0.104, 0.27);
    }
    box(body, deepMoss, s * 0.762, 0.824, 0.051, 0.041, 0.326, 0.921, 0.14);
    box(body, canvas, s * 0.741, 0.858, 0.081, 0.037, 0.046, 0.324, 0.18);
    for (const pz of [-1.06, 0.31]) box(body, ink, s * 0.567, 1.755, pz, 0.091, 0.09, 0.156, 0.13);
    rod(body, grey, [s * 0.573, 1.804, -1.312], [s * 0.573, 1.804, 0.498], 0.025);
    box(body, ink, s * 0.639, 0.914, -1.609, 0.171, 0.275, 0.059, 0.2);
    for (const x of [-0.042, 0.042]) box(lamps, 0xd64441, s * 0.636 + x, 0.912, -1.647, 0.028, 0.192, 0.014, 0.25);
    box(lamps, 0xe89134, s * 0.634, 0.804, -1.652, 0.123, 0.021, 0.013);
  }
  // Flat hood folds and wipers sit below the windshield.
  for (const s of [-1, 1]) {
    rod(body, deepMoss, [s * 0.62, 1.046, 0.828], [s * 0.592, 1.013, 1.42], 0.011);
    rod(body, black, [s * 0.47, 1.062, 0.803], [s * 0.13, 1.075, 0.796], 0.009);
  }
  // Signature rear utility box with an illustrated river-and-hills panel.
  box(body, ink, 0, 0.966, -1.626, 0.63, 0.494, 0.107, 0.25);
  box(body, cream, 0, 0.973, -1.679, 0.581, 0.447, 0.028, 0.21);
  decal(signs, tailScreen, 0, 0.987, -1.697, 0.511, 0.322, Math.PI);
  decal(signs, plate, 0, 0.526, -1.689, 0.345, 0.073, Math.PI);
  rod(body, ink, [0.587, 1.12, -1.552], [0.274, 1.149, -1.548], 0.01);
  for (const z of [-1.06, 0.31]) box(body, ink, 0, 1.801, z, 1.48, 0.043, 0.069);
  for (const x of [-0.4, -0.14, 0.14, 0.4]) box(body, grey, x, 1.832, -0.415, 0.067, 0.021, 1.85);
  // Olive transit case, tie-downs and a rolled clay-coloured sleeping mat.
  box(body, deepMoss, -0.077, 1.913, -0.716, 0.74, 0.181, 0.675, 0.17);
  box(body, moss, -0.077, 2.011, -0.716, 0.758, 0.046, 0.686, 0.12);
  for (const x of [-0.32, 0.16]) box(body, ink, x, 2.039, -0.716, 0.049, 0.013, 0.69);
  for (const x of [-0.32, 0.16]) {
    for (const z of [-1.06, -0.37]) box(body, ink, x, 1.933, z, 0.049, 0.203, 0.017);
    box(body, alloy, x, 1.936, -0.357, 0.052, 0.062, 0.012);
  }
  cylinder(body, clay, 0.061, 1.941, 0.028, 0.137, 0.137, 0.806, [0, 0, Math.PI / 2], 12);
  for (const x of [-0.174, 0.301])
    cylinder(body, deepMoss, x, 1.941, 0.028, 0.143, 0.143, 0.048, [0, 0, Math.PI / 2], 12);
  cylinder(body, canvas, 0.469, 1.941, 0.028, 0.078, 0.078, 0.011, [0, 0, Math.PI / 2], 12);
  cylinder(body, clay, 0.479, 1.941, 0.028, 0.04, 0.04, 0.012, [0, 0, Math.PI / 2], 10);
  // Roof-side cassette is also visible when the awning is packed.
  box(body, cream, caseX, caseY, -0.31, 0.116, 0.134, 2.25, 0.26);
  for (const z of [-1.435, 0.815]) box(body, ink, caseX, caseY, z, 0.124, 0.132, 0.054, 0.23);
  for (const z of [-1.21, 0.59]) box(body, deepMoss, caseX, caseY, z, 0.119, 0.138, 0.049);
  // Twin display panel above the warm ivory shelf; right display shows the riverside route.
  box(body, ink, 0, 1.005, 0.778, 1.475, 0.142, 0.251, 0.12);
  box(body, cream, 0, 0.962, 0.638, 1.393, 0.072, 0.051, 0.18);
  for (const x of [0.38, -0.04]) box(body, grey, x, 1.126, 0.701, 0.054, 0.134, 0.033);
  box(body, ink, 0.19, 1.23, 0.696, 0.725, 0.131, 0.026, 0.23);
  decal(signs, maps, 0.19, 1.23, 0.681, 0.691, 0.11, Math.PI);
  for (const x of [-0.593, -0.348, 0.561]) {
    box(body, black, x, 0.976, 0.602, 0.123, 0.04, 0.016);
    box(body, alloy, x, 0.977, 0.589, 0.094, 0.006, 0.007);
  }
  box(body, grey, 0, 0.645, 0.269, 0.142, 0.102, 0.277, 0.18);
  cylinder(body, ink, 0, 0.716, 0.311, 0.049, 0.049, 0.04);
  rod(body, ink, [0.36, 0.967, 0.791], layout.wheel, 0.027);
  steering.push({ geo: new THREE.TorusGeometry(0.153, 0.017, 5, 18), color: black });
  for (const a of [-1.28, 1.28, Math.PI])
    rod(steering, alloy, [0, 0, 0], [Math.sin(a) * 0.139, Math.cos(a) * 0.139, 0], 0.015);
  box(steering, ink, 0, -0.009, -0.006, 0.129, 0.081, 0.042, 0.22);
  box(steering, alloy, 0, 0.001, -0.029, 0.047, 0.008, 0.005);
  rod(body, ink, [0, 1.636, 0.552], [0, 1.545, 0.495], 0.012);
  box(body, ink, 0, 1.534, 0.491, 0.197, 0.06, 0.03, 0.2);
  box(body, alloy, 0, 1.537, 0.472, 0.167, 0.039, 0.005);
  const axis = [0, 0, Math.PI / 2];
  const trim = new Relief(),
    allTerrain = new Relief();
  windowSeal(trim, [0.765, 1.052, 0.807], [0.702, 1.613, 0.573]);
  windowSeal(trim, [0.726, 1.102, -1.557], [0.704, 1.614, -1.484], -1, { wiper: false });
  trim.surround(0, 0.685, 1.631, 0.381, 0.109, 0.018, 0.016, -0.005, 0x202526);
  trim.surround(0, 0.526, -1.687, 0.386, 0.108, 0.013, 0.016, -0.007, 0x3c3d39, -1);
  trim.surround(0, 0.987, -1.696, 0.581, 0.392, 0.036, 0.019, -0.006, 0x8a7d5b, -1);
  trim.bezel(0, 1.539, -1.523, 0.27, 0.041, 0.014, 0x852128, -1);
  trim.bezel(0, 0.408, -1.689, 0.792, 0.024, 0.012, 0x737870, -1);
  trim.bezel(0, 0.772, 1.647, 1.407, 0.012, 0.005, 0x516166);
  trim.bezel(0, 0.959, 1.647, 1.415, 0.009, 0.004, 0x666c67);
  for (const sign of [-1, 1]) {
    const p = (x, y, z) => [sign * x, y, z];
    trim.surround(sign * 0.556, 0.869, 1.651, 0.289, 0.157, 0.029, 0.015, 0.003, 0x5a6566);
    for (let i = -2; i <= 2; i++) trim.bezel(sign * 0.556 + i * 0.049, 0.865, 1.659, 0.006, 0.114, 0.002, 0x1b262d);
    trim.bezel(sign * 0.718, 0.872, 1.649, 0.022, 0.081, 0.007, 0xf7b34e);
    trim.surround(sign * 0.636, 0.898, -1.649, 0.176, 0.276, 0.028, 0.018, 0.003, 0x181e20, -1);
    for (let j = 0; j < 3; j++)
      trim.bezel(sign * 0.637, 0.851 + 0.047 * j, -1.657, 0.128, 0.008, 0.003, 0x3a181d, -1);
    trim.bezel(sign * 0.621, 0.489, -1.688, 0.142, 0.042, 0.011, 0xcc5447, -1);
    trim.bezel(sign * 0.636, 0.471, 1.694, 0.046, 0.013, 0.004, 0x462923);
    trim.strip([p(0.823, 1.035, -1.319), p(0.823, 1.035, 0.79)], [0, -0.018, 0], 0x252c2b, sign);
    trim.strip([p(0.824, 0.59, -0.62), p(0.824, 0.59, 0.648)], [0, 0.013, 0], 0xa5b28f, sign);
    trim.strip([p(0.825, 0.519, -0.631), p(0.825, 0.519, 0.65)], [0, 0.021, 0], 0x394039, sign);
    for (let k = 0; k < 3; k++)
      trim.strip(
        [p(0.829, 0.524, -0.58 + 0.067 * k), p(0.829, 0.566, -0.528 + 0.067 * k)],
        [0, 0, 0.031],
        0xc99962,
        sign,
      );
    trim.strip(
      [p(0.792, 1.044, -0.505), p(0.823, 0.949, -0.606), p(0.824, 0.64, -0.613), p(0.824, 0.567, -0.539)],
      [0, 0, 0.008],
      0x485248,
      sign,
    );
    trim.turn(
      sign,
      sign * 0.486,
      1.941,
      0.028,
      [
        [0.125, 0, 0x9e4f39],
        [0.112, 0.003, 0xdf9967],
        [0.102, 0.004, 0xa96749],
        [0.089, 0.004, 0xd59064],
      ],
      14,
    );
  }
  // Access buckles on the rooftop trunk and rubber pads on the roof rails.
  for (const x of [-.32,.16]){
    trim.surround(x,1.936,-1.075,.067,.078,.009,.01,.009,0xb4b5a6,-1);
    trim.bezel(x,1.939,-1.087,.038,.014,.005,0xebaf6d,-1);
    trim.bezel(x,1.937,-1.082,.043,.059,.006,0x273131,-1);
  }
  trim.bezel(-.077,1.937,-1.07,.195,.051,.011,0x25302a,-1);
  trim.bezel(-.077,1.941,-1.074,.134,.016,.006,0x969c85,-1);
  for(let k=0;k<16;k++){
    const point=(r,a,x)=>[x,r*Math.cos(a+Math.PI*k/8),r*Math.sin(a+Math.PI*k/8)];
    allTerrain.face([point(.31,-.099,.074),point(.301,.076,.085),point(.28,.151,.094),point(.28,.04,.094)],0x41464b,1);
  }
  for(let k=0;k<6;k++){
    const a=(k+.5)*Math.PI/3;
    allTerrain.turn(1,.089,.181*Math.cos(a),.181*Math.sin(a),[[.015,0,0x26282c],[0,.004,0x13181d]],6);
  }
  wheel.push({geo:roadWheel(dims.wheelR,.185,{compact:true,n:16,spokes:6,spoke:.239,twist:.047,center:.258,
    cap:deepMoss,dish:.686,plate:true,studs:6,rim:0x899696,edge:0xc2c1aa,inset:0x1d2426,rotor:false})},{geo:allTerrain.geometry()});
  body.push({geo:trim.geometry()});
  shell(middle, moss, [
    [-1.622, 0.775, 0.4, 1.06],
    [1.56, 0.794, 0.402, 1.021],
    [1.647, 0.729, 0.47, 0.94],
  ]);
  shell(middle, grey, [
    [-1.551, 0.736, 1.05, 1.12],
    [-1.463, 0.732, 1.05, 1.65],
    [0.568, 0.718, 1.045, 1.642],
    [0.8, 0.765, 1.045, 1.06],
  ]);
  shell(middle, cream, top);
  const far = distantAxles(dims, layout.axles, 0.19, rubber, 0xb1ada0);
  far.bezel(0, 0.866, 1.65, 1.444, 0.252, 0.049, 0x202831);
  far.bezel(0, 0.54, 1.654, 1.533, 0.238, 0.024, 0x31373d);
  far.bezel(0, 0.54, 1.658, 0.36, 0.103, 0.01, 0x8ac398);
  for (const side of [-1, 1]) {
    far.strip(
      [
        [side * 0.74, 1.055, -0.578],
        [side * 0.74, 1.632, -0.578],
      ],
      [0, 0, -0.074],
      deepMoss,
      side,
    );
  }
  middle.push({ geo: far.geometry() });
  box(middle, deepMoss, -0.077, 1.92, -0.716, 0.75, 0.226, 0.685);
  cylinder(middle, clay, 0.061, 1.941, 0.028, 0.137, 0.137, 0.806, axis, 8);
  for (const z of [-0.934, 0.285]) box(middle, deepMoss, -0.074, 1.757, z, 1.54, 0.109, 0.087);
  box(middle, cream, caseX, caseY, -0.31, 0.12, 0.13, 2.26);
  const speedDigits = [];
  for (const x of [0.366, 0.366 - 0.031]) decal(speedDigits, [0, 352, 96, 144], x, 1.243, 0.679, 0.03, 0.051, Math.PI);
  const digitalSpeed = merge(speedDigits);
  const slotArr = new Float32Array(digitalSpeed.attributes.position.count);
  for (let i = 0; i < slotArr.length; i++) slotArr[i] = i < 4 ? 1 : 2;
  digitalSpeed.setAttribute('aDigitSlot', new THREE.BufferAttribute(slotArr, 1));

  return {
    body: shadeFromSill(merge(body),.345,1.107,.52),
    middle: merge(middle),
    wheel: merge(wheel),
    steering: merge(steering),
    lamps: merge(lamps),
    glass: merge(glass),
    signs: merge(signs),
    digitalSpeed,
    awning: buildAwning(),
    paint: markShared(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getAnimeToonGradient('crisp3') })),
    glazing: markShared(
      new THREE.MeshBasicMaterial({
        color: 0x97b6af,
        opacity: 0.17,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
    lettering: markShared(new THREE.MeshBasicMaterial({ map: atlas() })),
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

export function createYepCamper(materials, { isRemote = false } = {}) {
  cached ??= buildPrototype();
  const car = assembleCompactCar(cached, dims, layout, isRemote);
  car.seats[0].gripYaw = 0.21;
  if (!isRemote) attachSharedSpeedReadout(car, cached.digitalSpeed, cached.lettering);
  const awning = new THREE.Mesh(cached.awning, cached.paint);
  awning.name = 'SideAwning';
  car.group.add(awning);
  let open = false,
    extension = 0;
  function pose() {
    awning.visible = extension > 0;
    awning.morphTargetInfluences[0] = 1 - extension;
  }
  const setLod = car.setLod;
  car.setLOD = car.setLod = (level) => {
    setLod(level);
    awning.castShadow = !isRemote && car.getLod() === 0;
  };
  awning.castShadow = !isRemote;
  car.getAwningOpen = () => open;
  car.setAwningOpen = (value, immediate = false) => {
    open = Boolean(value);
    if (immediate) {
      extension = Number(open);
      pose();
    }
  };
  const update = car.update;
  car.update = (dt, state = {}) => {
    update(dt, state);
    const target = Number(open);
    if (extension === target) return;
    const step = Math.min(0.1, Math.max(0, dt)) * 1.35;
    extension += THREE.MathUtils.clamp(target - extension, -step, step);
    pose();
  };
  pose();
  return car;
}
