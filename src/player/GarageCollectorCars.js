import { modelPlates } from './VehiclePlates.js';
import * as THREE from 'three';
import { Relief } from './VehicleDetails.js';
import { box, cylinder, decal, quad, rod, shell, sidePanel } from './ShopTruckModel.js';
import {
  makeCollectorCar,
  merged,
  charcoal,
  rubber,
  chrome,
  alloy,
  plates,
  emblem,
  sideBadge,
  spoiler,
  grille,
} from './CollectorCoachwork.js';
import { foldedMotocompo } from './Motocompo.js';

const red = 0xd04a43,
  amber = 0xe99446,
  white = 0xffecc4;
const rx = {
  id: 'RX7SpiritR',
  color: 0xf0ba30,
  flank: 0xe8ad2a,
  highlight: 0xf5c23a,
  archLift: 0.12,
  rollDown: 0.076,
  crown: 0.046,
  sail: 0.36,
  sailTop: 0.19,
  seam: 0xa78539,
  width: 1.76,
  height: 1.29,
  track: 1.47,
  radius: 0.302,
  axles: [1.23, -1.2],
  stations: [
    [-2.14, 0.71, 0.66],
    [-1.98, 0.83, 0.77],
    [-1.31, 0.88, 0.83],
    [-0.71, 0.856, 0.75],
    [0.53, 0.847, 0.722],
    [1.27, 0.878, 0.695],
    [1.6, 0.862, 0.632],
    [1.82, 0.82, 0.554],
    [2.0, 0.746, 0.502],
    [2.1, 0.627, 0.463],
    [2.14, 0.5, 0.429],
  ],
  cabin: [-1.47, -0.75, 0.05, 0.84],
  roofW: 0.635,
  windowBase: 0.748,
  belt: 0.746,
  shoulder: 0.11,
  sill: 0.18,
  rows: [[0.303, -0.19]],
  seatX: 0.368,
  wheel: [0.368, 0.8, 0.24],
  seatAdjust: -0.025,
  recline: -0.1,
  wheelStyle: { spoke: 0.084, split: true, rim: 0x7a7e84, cap: 0x373e48, studs: 5, center: 0.159 },
  caliper: 0x963a31,
  thread: 0xe3a475,
  spokes: 5,
  rimColor: 0x868c94,
  seatColor: 0xa4433b,
  insert: 0x583831,
  plate: modelPlates.rx7,
  wordmark: 'SPIRIT R',
  sideMark: 'Spirit R',
  sideSmall: 'ROTARY · TWIN TURBO',
  decalBG: '#d8a82f',
  decalInk: '#3c4243',
};
function rxDetails(p, c) {
  const trim = new Relief(),
    tail = new Relief();
  trim.bezel(0, 0.604, -2.166, 1.31, 0.166, 0.032, 0x191a21, -1);
  trim.bezel(0, 0.621, -2.169, 0.39, 0.012, 0.003, 0x57555a, -1);
  trim.surround(0, 0.389, -2.158, 0.473, 0.145, 0.037, 0.024, 0.006, 0x9d651b, -1);
  trim.bezel(0, 0.388, -2.165, 0.429, 0.107, 0.019, 0x443326, -1);
  trim.bezel(0, 0.186, -2.148, 0.865, 0.096, 0.034, 0x222c36, -1);
  trim.bezel(0, 0.152, 2.143, 0.824, 0.028, 0.012, 0x232b39);
  for (let j = 0; j < 4; j++) trim.bezel(0, 0.212 + j * 0.033, 2.168, 0.582 + 0.051 * j, 0.009, 0.003, 0x536775);
  for (let j = -3; j <= 3; j++) trim.bezel(0.08 * j, 0.265, 2.17, 0.009, 0.129, 0.003, 0x3b4454);
  trim.surround(0, 0.379, 2.156, 0.425, 0.119, 0.019, 0.012, 0.004, 0x8d6026);
  tail.bezel(0, 0.964, -1.867, 0.454, 0.017, 0.006, red, -1);
  // Moulded nose with the FD's low oval mouth and separate amber corner lenses.
  shell(p.body, c.color, [
    [1.89, 0.79, 0.163, 0.371],
    [2.0, 0.73, 0.16, 0.372],
    [2.095, 0.604, 0.169, 0.366],
    [2.162, 0.411, 0.19, 0.34],
  ]);
  const mouth = new THREE.Shape();
  mouth.moveTo(-0.406, 0.291);
  mouth.quadraticCurveTo(-0.37, 0.195, -0.29, 0.194);
  mouth.lineTo(0.29, 0.194);
  mouth.quadraticCurveTo(0.37, 0.195, 0.406, 0.291);
  mouth.quadraticCurveTo(0.45, 0.34, 0.307, 0.337);
  mouth.lineTo(-0.307, 0.337);
  mouth.quadraticCurveTo(-0.45, 0.34, -0.406, 0.291);
  p.body.push({ geo: new THREE.ShapeGeometry(mouth, 6), color: charcoal, pos: [0, 0, 2.165] });
  for (const s of [-1, 1]) {
    box(p.body, charcoal, s * 0.651, 0.312, 2.044, 0.191, 0.086, 0.04, 0.28, [0, s * 0.37, 0]);
    rod(p.body, 0xd29b2c, [s * 0.4, 0.745, 0.93], [s * 0.33, 0.6, 1.66], 0.009);
  }
  for (const s of [-1, 1]) {
    box(p.body, charcoal, s * 0.637, 0.448, 2.001, 0.237, 0.064, 0.106, 0.3, [0, s * 0.32, 0]);
    box(p.lamps, amber, s * 0.647, 0.455, 2.051, 0.113, 0.033, 0.022, 0.16, [0, s * 0.32, 0]);
    box(p.body, charcoal, s * 0.817, 0.32, 0.829, 0.04, 0.205, 0.218, 0.25, [0.25, 0, 0.08 * s]);
    for (let j = 0; j < 2; j++) box(p.body, c.color, s * 0.838, 0.303 + j * 0.057, 0.814, 0.024, 0.018, 0.17);
    box(p.body, charcoal, s * 0.438, 0.63, -2.12, 0.53, 0.196, 0.076, 0.25, [0, -s * 0.12, 0]);
    for (const x of [0.322, 0.544]) {
      trim.turn(
        -3,
        s * x,
        0.625,
        -2.174,
        [
          [0.094, 0, 0x181923],
          [0.087, 0.004, 0x71333b],
          [0.079, 0.003, 0x211824],
          [0, 0.002, 0x350f18],
        ],
        14,
      );
      tail.turn(
        -3,
        s * x,
        0.625,
        -2.181,
        [
          [0.078, 0, 0x821821],
          [0.066, 0.004, 0xfe4348],
          [0.045, 0.005, 0xe52137],
          [0.038, 0.003, 0x97162b],
        ],
        14,
      );
      trim.turn(
        -3,
        s * x,
        0.625,
        -2.183,
        [
          [0.039, 0, 0x461424],
          [0.032, 0.003, 0xc0373c],
          [0, 0.003, 0x6c1624],
        ],
        10,
      );
      trim.bezel(s * x, 0.67, -2.188, 0.039, 0.009, 0.004, 0xfd9692, -1);
    }
    trim.turn(
      -3,
      s * 0.51,
      0.2,
      -2.202,
      [
        [0.052, 0, 0xe5e4dc],
        [0.043, 0.008, 0x4a6278],
        [0.035, 0.008, 0x132034],
        [0, 0.001, 0x0c141a],
      ],
      12,
    );
    trim.bezel(s * 0.483, 0.31, -2.155, 0.183, 0.032, 0.012, 0xc3302f, -1);
    trim.strip(
      [
        [s * 0.851, 0.251, 0.683],
        [s * 0.87, 0.418, 0.704],
        [s * 0.875, 0.482, 0.875],
        [s * 0.856, 0.26, 0.864],
      ],
      [0.005 * s, 0.004, -0.025],
      0x6b4b24,
      s,
    );
    trim.face(
      [
        [s * 0.859, 0.261, 0.699],
        [s * 0.872, 0.407, 0.719],
        [s * 0.874, 0.453, 0.859],
        [s * 0.861, 0.266, 0.825],
      ],
      0x312c2e,
      s,
    );
    for (let j = 0; j < 2; j++)
      trim.strip(
        [
          [s * 0.878, 0.29 + 0.047 * j, 0.707],
          [s * 0.879, 0.311 + 0.049 * j, 0.837],
        ],
        [0, 0.012, 0],
        0xba862b,
        s,
      );
    trim.strip(
      [
        [s * 0.546, 0.321, 2.109],
        [s * 0.693, 0.319, 2.054],
      ],
      [0, 0.014, 0],
      0x648298,
      3,
    );
    trim.strip(
      [
        [s * 0.067, 0.72, 0.941],
        [s * 0.182, 0.671, 1.431],
        [s * 0.224, 0.603, 1.747],
      ],
      [s * 0.012, 0.002, 0],
      0xfbe576,
      2,
    );
    cylinder(p.body, chrome, s * 0.51, 0.2, -2.14, 0.051, 0.051, 0.12, [Math.PI / 2, 0, 0], 12);
  }
  p.body.push({ geo: trim.geometry() });
  p.lamps.push({ geo: tail.geometry() });
  box(p.mid, charcoal, 0, 0.612, -2.154, 1.357, 0.169, 0.03);
  box(p.mid, charcoal, 0, 0.274, 2.155, 0.772, 0.135, 0.018);
  box(p.mid, c.color, 0, 0.99, -1.73, 1.492, 0.051, 0.224);
  for (const sign of [-1, 1]) box(p.mid, c.color, sign * 0.472, 0.886, -1.73, 0.074, 0.204, 0.086);
  spoiler(p, c, -1.73, 0.99, 1.49, c.color, 0.755);
  plates(p, c, 0.38, 0.389);
  emblem(p, c, -2.173, 0.534, 0.21);
  sideBadge(p, c, 0.861, 0.551, -0.64);
  // One transverse pivot turns both light buckets and their yellow lids together.
  const pods = [];
  for (const s of [-1, 1]) {
    box(pods, charcoal, s * 0.57, 0.025, 0.11, 0.259, 0.112, 0.23, 0.17);
    box(pods, c.color, s * 0.57, 0.087, 0.11, 0.282, 0.029, 0.253, 0.18);
    const bezels = new Relief();
    for (const dx of [-0.06, 0.06]) {
      const x = s * 0.57 + dx;
      bezels.turn(
        3,
        x,
        0.017,
        0.228,
        [
          [0.052, 0, 0x101820],
          [0.049, 0.004, 0xc1bbac],
          [0.042, 0.006, 0x3f5267],
          [0.034, 0.011, 0xb0cbd1],
          [0, 0.014, white],
        ],
        12,
      );
      bezels.bezel(x, 0.035, 0.243, 0.033, 0.006, 0.002, 0xffffff);
    }
    pods.push({ geo: bezels.geometry() });
  }
  return { pods: merged(pods) };
}
function popups(car, p) {
  const obj = new THREE.Mesh(p.pods, p.paint);
  obj.name = 'PopUpHeadlights';
  car.lod0Group.add(obj);
  let t = 0;
  const update = car.update;
  car.getPopupProgress = () => t;
  car.update = (dt, state = {}) => {
    update(dt, state);
    const target = car.getHeadlights() ? 1 : 0;
    t = THREE.MathUtils.clamp(t + Math.sign(target - t) * Math.min(Math.abs(target - t), Math.max(0, dt) * 3.5), 0, 1);
    obj.position.set(0, 0.534 + 0.131 * t, 1.64);
    obj.rotation.x = 0.25 - 0.8 * t;
  };
  car.update(0);
}

const skyline = {
  id: 'SkylineR34',
  color: 0x275ab7,
  flank: 0x2750a1,
  highlight: 0x4f8ce2,
  caliper: 0xbe6740,
  thread: 0xb25346,
  wheelStyle: { spoke: 0.168, twist: 0.06, rim: 0x848c9d, cap: 0x303236 },
  archLift: 0.05,
  sail: 0.32,
  doorRear: -0.57,
  seam: 0x293f6b,
  width: 1.78,
  height: 1.4,
  track: 1.49,
  radius: 0.322,
  axles: [1.32, -1.34],
  stations: [
    [-2.3, 0.824, 0.823],
    [-2.14, 0.876, 0.846],
    [-1.5, 0.886, 0.856],
    [-0.73, 0.875, 0.827],
    [0.62, 0.872, 0.821],
    [1.34, 0.89, 0.8],
    [2.1, 0.853, 0.745],
    [2.3, 0.79, 0.73],
  ],
  cabin: [-1.48, -0.865, 0.21, 0.91],
  roofW: 0.65,
  windowBase: 0.773,
  belt: 0.832,
  shoulder: 0.07,
  sill: 0.159,
  rows: [
    [0.382, 0.025],
    [0.356, -0.78],
  ],
  seatX: 0.386,
  wheel: [0.386, 0.876, 0.457],
  seatAdjust: -0.032,
  recline: -0.07,
  spokes: 6,
  spokeWidth: 0.054,
  rimColor: 0x979dab,
  seatColor: 0x525670,
  insert: 0x353b4b,
  plate: modelPlates.r34,
  wordmark: 'GT-R',
  sideMark: 'GT-R',
  sideSmall: 'V·SPEC II',
  decalBG: '#2752a5',
};
function skylineDetails(p, c) {
  const metal = new Relief(),
    optics = new Relief();
  for (const s of [-1, 1]) {
    // Twin cool projector bowls, a shielded inner bezel and a separate amber tip.
    box(p.body, 0x1e2936, s * 0.55, 0.645, 2.307, 0.491, 0.169, 0.062, 0.25, [0, s * 0.025, 0]);
    metal.surround(s * 0.55, 0.644, 2.31, 0.52, 0.195, 0.04, 0.021, 0.034, c.color);
    metal.surround(s * 0.55, 0.644, 2.344, 0.478, 0.153, 0.032, 0.011, 0.002, 0x5f748d);
    metal.bezel(s * 0.55, 0.644, 2.346, 0.459, 0.136, 0.039, 0x182332);
    metal.bezel(s * 0.552, 0.7, 2.347, 0.41, 0.012, 0.004, 0x8fadc5);
    for (const [x, r] of [
      [0.44, 0.045],
      [0.6, 0.054],
    ]) {
      metal.turn(
        3,
        s * x,
        0.641,
        2.347,
        [
          [r + 0.005, 0, 0x6d757e],
          [r, 0.005, 0xaabbbc],
          [r * 0.77, 0.009, 0x263345],
          [0, 0.01, 0x131c29],
        ],
        12,
      );
      optics.turn(
        3,
        s * x,
        0.641,
        2.358,
        [
          [r * 0.72, 0, 0x92cfe1],
          [r * 0.51, 0.005, 0xd9f1fa],
          [0, 0.009, 0xc2e5fe],
        ],
        10,
      );
    }
    optics.bezel(s * 0.736, 0.636, 2.349, 0.046, 0.079, 0.013, 0xffb74b);
    metal.surround(s * 0.636, 0.327, 2.343, 0.323, 0.209, 0.052, 0.036, -0.018, 0x16326d);
    metal.bezel(s * 0.636, 0.327, 2.342, 0.26, 0.142, 0.028, 0x101820);
    for (let i = -1; i <= 1; i++) metal.bezel(s * 0.636, 0.327 + i * 0.032, 2.349, 0.232, 0.009, 0.003, 0x536077);
    metal.bezel(s * 0.693, 0.492, 2.324, 0.147, 0.019, 0.008, 0x91acd7);
    metal.strip(
      [
        [s * 0.712, 0.533, 2.32],
        [s * 0.811, 0.527, 2.257],
        [s * 0.861, 0.533, 2.095],
      ],
      [0, 0.008, 0],
      0x1b3f77,
      s,
    );
    box(p.body, c.color, s * 0.54, 0.692, -2.301, 0.65, 0.263, 0.046, 0);
    // The outer brake light is larger than the inboard lamp. A dark gasket,
    // annular active lens and central reflector survive changes in light state.
    for (const [x, r] of [
      [0.636, 0.108],
      [0.389, 0.081],
    ]) {
      metal.turn(
        -3,
        s * x,
        0.698,
        -2.324,
        [
          [r + 0.012, 0, 0x17203a],
          [r + 0.004, 0.005, 0x47172b],
          [r, 0.014, 0x2c0b1a],
          [0, 0.014, 0x481424],
        ],
        16,
      );
      optics.turn(
        -3,
        s * x,
        0.698,
        -2.34,
        [
          [r, 0, 0xac0d23],
          [r * 0.87, 0.006, 0xff3036],
          [r * 0.63, 0.007, 0xe82132],
          [r * 0.57, 0.004, 0x760a19],
        ],
        16,
      );
      metal.turn(
        -3,
        s * x,
        0.698,
        -2.341,
        [
          [r * 0.563, 0, 0x691129],
          [r * 0.44, 0.006, 0xbe3237],
          [0, 0.009, 0x762332],
        ],
        12,
      );
      metal.bezel(s * x, r * 0.69 + 0.698, -2.349, r * 0.57, 0.007, 0.003, 0xff9992, -1);
    }
    metal.bezel(s * 0.498, 0.335, -2.344, 0.195, 0.085, 0.01, 0x182334, -1);
    optics.bezel(s * 0.498, 0.334, -2.347, 0.17, 0.061, 0.009, s > 0 ? 0xed2825 : 0xf1d8c8, -1);
    metal.bezel(s * 0.496, 0.335, -2.35, 0.171, 0.008, 0.003, 0x611928, -1);
    metal.bezel(s * 0.548, 0.541, -2.332, 0.536, 0.01, 0.003, 0x1d3761, -1);
    metal.bezel(s * 0.753, 0.189, -2.347, 0.165, 0.035, 0.009, 0x202632, -1);
    box(p.body, 0x1e2f42, s * 0.87, 0.179, 0, 0.072, 0.032, 1.879);
    box(p.body, 0x437cd1, s * 0.9, 0.28, 0, 0.021, 0.025, 1.79);
    box(p.body, c.color, s * 0.865, 0.247, 0, 0.086, 0.122, 1.81, 0);
    box(p.body, 0x536175, s * 0.27, 0.996, -1.99, 0.097, 0.26, 0.13, 0, [-0.23, 0, 0]);
  }
  box(p.body, 0x242e3d, 0, 1.116, -2.006, 1.55, 0.041, 0.25, 0.3, [-0.052, 0, 0]);
  box(p.body, c.highlight, 0, 1.13, -1.896, 1.53, 0.022, 0.032);
  box(p.body, c.color, 0, 1.101, -2.131, 1.498, 0.029, 0.034);
  box(p.body, 0x172339, 0, 0.847, -2.236, 0.568, 0.038, 0.065);
  optics.bezel(0, 0.848, -2.273, 0.474, 0.016, 0.007, 0xd72c3d, -1);
  metal.bezel(0, 0.503, -2.326, 0.425, 0.126, 0.012, 0x1f2941, -1);
  metal.bezel(0, 0.213, -2.347, 0.792, 0.081, 0.027, 0x212935, -1);
  for (let i = -2; i <= 2; i++) box(p.body, charcoal, 0.145 * i, 0.174, -2.302, 0.014, 0.089, 0.112);
  shell(p.body, 0x202837, [
    [2.18, 0.849, 0.123, 0.163],
    [2.29, 0.803, 0.12, 0.166],
    [2.376, 0.733, 0.125, 0.154],
  ]);
  shell(p.body, c.color, [
    [2.22, 0.811, 0.419, 0.538],
    [2.304, 0.775, 0.441, 0.559],
    [2.32, 0.726, 0.469, 0.55],
  ]);
  metal.surround(0, 0.366, 2.366, 0.958, 0.239, 0.06, 0.026, -0.026, 0x153b77);
  metal.bezel(0, 0.366, 2.358, 0.91, 0.191, 0.031, 0x101722);
  for (let i = -2; i <= 2; i++) metal.bezel(0, 0.366 + i * 0.032, 2.363, 0.85, 0.011, 0.003, 0x616f7c);
  metal.surround(0, 0.646, 2.318, 0.582, 0.137, 0.027, 0.018, 0.011, 0x273a5a);
  metal.bezel(0, 0.646, 2.329, 0.55, 0.105, 0.017, 0x151f2e);
  metal.bezel(0, 0.675, 2.33, 0.514, 0.009, 0.003, 0x556275);
  metal.bezel(0, 0.625, 2.33, 0.512, 0.008, 0.003, 0x495868);
  metal.bezel(0, 0.648, 2.334, 0.08, 0.052, 0.008, 0x842e3b);
  emblem(p, c, 2.337, 0.648, 0.108);
  for (let i = -5; i <= 5; i++) metal.bezel(i * 0.075, 0.366, 2.369, 0.006, 0.165, 0.002, 0x27313d);
  for (const s of [-1, 1]) box(p.body, c.color, s * 0.766, 1.123, -2.01, 0.034, 0.118, 0.263, 0);
  shell(p.body, c.color, [
    [2.12, 0.854, 0.135, 0.4],
    [2.27, 0.824, 0.14, 0.392],
    [2.34, 0.739, 0.15, 0.307],
  ]);
  shell(p.body, c.color, [
    [-2.34, 0.745, 0.177, 0.412],
    [-2.287, 0.849, 0.169, 0.454],
    [-2.15, 0.868, 0.174, 0.453],
  ]);
  for (const s of [-1, 1]) {
    box(p.body, 0x334765, s * 0.785, 0.381, -2.293, 0.126, 0.057, 0.023);
    box(p.body, 0x373e48, s * 0.255, 0.164, 2.341, 0.285, 0.05, 0.078);
    metal.strip(
      [
        [s * 0.574, 0.826, 0.93],
        [s * 0.659, 0.805, 1.338],
        [s * 0.713, 0.751, 2.099],
        [s * 0.69, 0.735, 2.29],
      ],
      [s * 0.008, 0, 0],
      0x224172,
      2,
    );
  }

  for (let i = 0; i < 3; i++)
    box(p.body, charcoal, 0.375, 0.815, 1.26 + i * 0.05, 0.198, 0.021, 0.032, 0, [-0.09, 0, 0]);
  cylinder(p.body, chrome, -0.65, 0.227, -2.32, 0.065, 0.065, 0.16, [Math.PI / 2, 0, 0], 12);
  metal.turn(
    -3,
    -0.65,
    0.227,
    -2.401,
    [
      [0.066, 0, 0x848795],
      [0.061, 0.009, 0xe0d8cc],
      [0.052, 0.01, 0x3c414b],
      [0.041, 0.004, 0x161823],
      [0, 0.003, 0x10111a],
    ],
    14,
  );
  p.body.push({ geo: metal.geometry() });
  p.lamps.push({ geo: optics.geometry() });
  for (const sign of [-1, 1]) {
    box(p.mid, 0x17212d, sign * 0.553, 0.643, 2.318, 0.48, 0.161, 0.049);
    box(p.mid, 0x263753, sign * 0.27, 0.986, -1.986, 0.077, 0.29, 0.13);
  }
  box(p.mid, charcoal, 0, 1.117, -2.01, 1.553, 0.064, 0.237);
  box(p.mid, 0x263142, 0, 0.345, 2.325, 0.977, 0.169, 0.024);
  box(p.mid, 0x1d2a3c, 0, 0.626, 2.313, 0.547, 0.104, 0.022);
  box(p.mid, 0x293248, 0, 0.232, -2.304, 0.791, 0.106, 0.027);
  plates(p, c, 0.529, 0.502);
  emblem(p, c, -2.336, 0.801, 0.157);
  sideBadge(p, c, 0.88, 0.616, -0.6);
}

const countach = {
  id: 'CountachLP400',
  color: 0xe8d454,
  flank: 0xd2bc48,
  highlight: 0xf1d957,
  width: 1.9,
  height: 1.21,
  track: 1.61,
  radius: 0.314,
  tireWidth: 0.233,
  axles: [1.22, -1.235],
  stations: [
    [-2.07, 0.85, 0.799],
    [-1.88, 0.935, 0.873],
    [-1.32, 0.942, 0.884],
    [-0.818, 0.919, 0.776],
    [0.32, 0.9, 0.674],
    [1.03, 0.923, 0.61],
    [1.47, 0.934, 0.553],
    [1.94, 0.82, 0.41],
    [2.07, 0.728, 0.351],
  ],
  cabin: [-1.14, -0.688, 0.034, 1.126],
  roofW: 0.67,
  windowBase: 0.821,
  belt: 0.737,
  shoulder: 0.095,
  sill: 0.16,
  doorRange: [-0.82, 0.85],
  rows: [[0.258, -0.15]],
  seatX: 0.39,
  wheel: [0.39, 0.747, 0.263],
  recline: -0.2,
  seatAdjust: -0.038,
  lowBack: true,
  spokes: 5,
  spokeWidth: 0.09,
  wheelStyle: {
    rim: 0xc8b990,
    plate: true,
    center: 0.252,
    spoke: 0.418,
    cap: 0x716348,
    inset: 0x363537,
    rotor: false,
  },
  rimColor: 0xc1c1af,
  seatColor: 0x9a6448,
  insert: 0xba8964,
  plate: modelPlates.countach,
  wordmark: 'COUNTACH',
  sideMark: 'LP 400',
  sideSmall: 'SANT’AGATA',
};
function countachDetails(p, c) {
  const fascia = new Relief();
  fascia.bezel(0, 0.363, -2.097, 1.524, 0.128, 0.04, 0x25252a, -1);
  fascia.bezel(0, 0.367, -2.103, 1.426, 0.018, 0.006, 0x6a6560, -1);
  fascia.bezel(0, 0.238, -2.104, 0.912, 0.101, 0.013, 0x242628, -1);
  fascia.bezel(0, 0.455, -2.098, 0.418, 0.117, 0.012, 0x292932, -1);
  fascia.bezel(0, 0.155, 2.077, 1.365, 0.031, 0.012, 0x303033);
  fascia.bezel(0, 0.728, -2.081, 0.463, 0.097, 0.012, 0x282732, -1);
  for (let k = 0; k < 6; k++) {
    const z = -1.86 + 0.104 * k;
    box(p.body, 0x26292e, 0, 0.886, z, 0.524, 0.021, 0.084, 0, [-0.18, 0, 0]);
    fascia.strip(
      [
        [-0.24, 0.9, z - 0.026],
        [0.24, 0.9, z - 0.026],
      ],
      [0, 0.002, 0.008],
      0x64686b,
      2,
    );
  }
  const moving = [],
    pivot = [0.901, 0.655, 0.85],
    doorPanes = [];
  for (const s of [-1, 1]) {
    const door = [],
      doorTrim = new Relief();
    doorTrim.strip(
      [
        [0.94 * s, 0.278, -0.793],
        [0.94 * s, 0.268, 0.693],
        [0.94 * s, 0.377, 0.752],
      ],
      [0, -0.016, 0],
      0x9a7d2a,
      s,
    );
    doorTrim.strip(
      [
        [0.942 * s, 0.713, -0.787],
        [0.942 * s, 0.765, -0.53],
        [0.942 * s, 0.664, 0.841],
      ],
      [0, -0.022, 0],
      0x303037,
      s,
    );
    doorTrim.face(
      [
        [0.944 * s, 0.648, -0.713],
        [0.944 * s, 0.687, -0.704],
        [0.944 * s, 0.701, -0.534],
        [0.944 * s, 0.66, -0.537],
      ],
      0x2c3139,
      s,
    );
    doorTrim.strip(
      [
        [0.949 * s, 0.686, -0.679],
        [0.949 * s, 0.692, -0.561],
      ],
      [0, -0.012, 0],
      0xa6a5a5,
      s,
    );
    for (let k = 0; k < 3; k++)
      doorTrim.strip(
        [
          [0.956 * s, 0.418 + 0.036 * k, -0.734],
          [0.956 * s, 0.437 + 0.026 * k, -0.612],
        ],
        [0, 0.012, 0],
        0x616464,
        s,
      );
    door.push({ geo: doorTrim.geometry() });
    sidePanel(
      door,
      0xdcc64a,
      s * 0.898,
      [
        [-0.82, 0.209],
        [0.68, 0.207],
        [0.85, 0.532],
        [0.85, 0.673],
        [-0.548, 0.781],
        [-0.82, 0.71],
      ],
      0.077,
    );
    sidePanel(
      door,
      0x353939,
      s * 0.943,
      [
        [-0.76, 0.371],
        [-0.22, 0.498],
        [-0.52, 0.469],
        [-0.752, 0.602],
      ],
      0.014,
    );
    rod(door, c.color, [s * 0.906, 0.697, 0.85], [s * 0.67, 1.167, 0.034], 0.032);
    rod(door, c.color, [s * 0.67, 1.167, 0.034], [s * 0.67, 1.167, -0.575], 0.029);
    rod(door, c.color, [s * 0.67, 1.167, -0.575], [s * 0.905, 0.756, -0.798], 0.033);
    rod(door, charcoal, [s * 0.863, 0.874, -0.72], [s * 0.813, 0.906, 0.511], 0.015);
    rod(door, charcoal, [s * 0.808, 0.907, -0.23], [s * 0.67, 1.156, -0.24], 0.017);
    const pts = [
      [s * 0.907, 0.745, -0.8],
      [s * 0.909, 0.687, 0.85],
      [s * 0.67, 1.162, 0.034],
      [s * 0.67, 1.162, -0.576],
    ];
    if (s > 0) pts.reverse();
    // Store geometry relative to the hinge; both doors lift about a local transverse axis.
    moving.push(merged(door).translate(-s * pivot[0], -pivot[1], -pivot[2]));
    doorPanes.push(
      merged([{ geo: quad(pts.map((pt) => pt.map((v, i) => v - [s * pivot[0], pivot[1], pivot[2]][i]))) }]),
    );
    sidePanel(
      p.body,
      charcoal,
      s * 0.92,
      [
        [-1.1, 0.92],
        [-0.79, 0.925],
        [-0.58, 0.841],
        [-1.1, 0.813],
      ],
      0.06,
    );
    box(p.body, charcoal, s * 0.56, 0.449, 1.811, 0.316, 0.037, 0.228, 0.08, [0.24, 0, 0]);
    box(p.body, c.color, s * 0.56, 0.467, 1.812, 0.3, 0.024, 0.213, 0.08, [0.24, 0, 0]);
    box(p.lamps, white, s * 0.588, 0.338, 2.064, 0.247, 0.055, 0.026);
    box(p.lamps, amber, s * 0.735, 0.335, 2.04, 0.072, 0.058, 0.037);
    fascia.surround(s * 0.539, 0.668, -2.101, 0.561, 0.182, 0.021, 0.019, 0.011, 0x697176, -1);
    fascia.bezel(s * 0.494, 0.603, -2.118, 0.335, 0.014, 0.003, 0x9d9984, -1);
    fascia.bezel(s * 0.575, 0.329, 2.072, 0.32, 0.092, 0.018, 0x1e232a);
    fascia.surround(s * 0.565, 0.333, 2.075, 0.314, 0.087, 0.014, 0.009, 0.002, 0xb7b79b);
    for (let j = -1; j <= 1; j++) {
      fascia.bezel(s * (0.488 + j * 0.091), 0.68, -2.119, 0.009, 0.103, 0.003, 0x451425, -1);
      fascia.bezel(s * (0.59 + j * 0.072), 0.338, 2.078, 0.007, 0.048, 0.002, 0xcdb573);
    }
    fascia.bezel(s * 0.49, 0.707, -2.12, 0.301, 0.008, 0.002, 0xff7668, -1);
    for (const dx of [0, 0.086])
      fascia.turn(
        -3,
        s * (0.57 + dx),
        0.223,
        -2.192,
        [
          [0.039, 0, 0xbbb6a9],
          [0.031, 0.004, 0x4e5658],
          [0, 0.003, 0x15181e],
        ],
        10,
      );
    box(p.body, charcoal, s * 0.535, 0.661, -2.08, 0.58, 0.201, 0.044);
    box(p.lamps, red, s * 0.49, 0.677, -2.108, 0.333, 0.099, 0.019);
    box(p.lamps, amber, s * 0.733, 0.677, -2.108, 0.109, 0.099, 0.019);
    for (const dx of [0, 0.086])
      cylinder(p.body, chrome, s * (0.57 + dx), 0.223, -2.081, 0.038, 0.038, 0.22, [Math.PI / 2, 0, 0], 10);
    for (let j = 0; j < 6; j++)
      box(p.body, charcoal, s * 0.49, 0.89, -1.3 - j * 0.085, 0.49, 0.031, 0.045, 0, [-0.18, 0, 0]);
  }
  p.body.push({ geo: fascia.geometry() });
  grille(p.body, 0, 0.243, 2.066, 0.89, 0.078, 1);
  for (const sign of [-1, 1]) {
    box(p.mid, charcoal, sign * 0.532, 0.657, -2.077, 0.581, 0.18, 0.038);
    box(p.mid, charcoal, sign * 0.64, 0.897, -1.48, 0.48, 0.019, 0.542);
    box(p.mid, charcoal, sign * 0.913, 0.844, -0.927, 0.056, 0.149, 0.447);
  }
  plates(p, c, 0.317, 0.458);
  emblem(p, c, -2.097, 0.758, 0.257);
  // Attach the side after batching. The colour merger strips custom
  // attributes, which used to put both panes at the centre of the cabin.
  const doorPanesGeo = merged(doorPanes.map(geo=>({geo})));
  const sides = new Float32Array(doorPanesGeo.attributes.position.count);
  sides.fill(-1,0,doorPanes[0].attributes.position.count);
  sides.fill(1,doorPanes[0].attributes.position.count);
  doorPanesGeo.setAttribute('aSide',new THREE.BufferAttribute(sides,1));
  return { doors: moving, doorPanesGeo, pivot };
}
function scissorDoors(car, p) {
  const hinges = p.doors.map((geo, i) => {
    const s = i === 0 ? -1 : 1,
      h = new THREE.Mesh(geo, p.paint);
    h.position.set(s * p.pivot[0], p.pivot[1], p.pivot[2]);
    h.name = 'ScissorDoor' + s;
    car.lod0Group.add(h);
    return h;
  });
  const uOpening = { value: 0 };
  const glassMat = p.glazing.clone();
  if (glassMat.userData) {
    glassMat.userData = { ...glassMat.userData };
    delete glassMat.userData.__lzShared;
  }
  glassMat.customProgramCacheKey = () => 'countach-scissor-glass-v2';
  glassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uOpening = uOpening;
    shader.uniforms.uPivot = { value: new THREE.Vector3(p.pivot[0], p.pivot[1], p.pivot[2]) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSide;\nuniform float uOpening;\nuniform vec3 uPivot;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float rx = 1.16 * uOpening;
        float rz = -aSide * 0.13 * uOpening;
        float cx = cos(rx), sx = sin(rx);
        float cz = cos(rz), sz = sin(rz);
        // Match the door meshes' intrinsic Euler XYZ (Rx * Ry * Rz).
        vec3 p1 = vec3(cz * transformed.x - sz * transformed.y, sz * transformed.x + cz * transformed.y, transformed.z);
        vec3 p2 = vec3(p1.x, cx * p1.y - sx * p1.z, sx * p1.y + cx * p1.z);
        transformed = p2 + vec3(aSide * uPivot.x, uPivot.y, uPivot.z);`,
      );
  };
  const panes = new THREE.Mesh(p.doorPanesGeo, glassMat);
  panes.name = 'ScissorDoorGlass';
  panes.frustumCulled = false;
  car.lod0Group.add(panes);
  let opening = 0;
  const update = car.update;
  car.getDoorOpening = () => opening;
  car.update = (dt, state = {}) => {
    update(dt, state);
    opening = THREE.MathUtils.clamp(opening + (state.parked ? 1 : -1) * Math.max(0, dt) * 1.7, 0, 1);
    hinges.forEach((h, i) => {
      h.rotation.x = 1.16 * opening;
      h.rotation.z = (i === 0 ? 1 : -1) * 0.13 * opening;
    });
    uOpening.value = opening;
  };
}
const n74 = {
  id: 'NVision74',
  color: 0xbac2c5,
  flank: 0xaab1b4,
  highlight: 0xc7ccca,
  archLift: 0.075,
  rollDown: 0.073,
  sail: 0.43,
  sailTop: 0.22,
  seam: 0x727d80,
  width: 1.99,
  height: 1.36,
  track: 1.69,
  radius: 0.342,
  axles: [1.44, -1.46],
  stations: [
    [-2.49, 0.86, 0.78],
    [-2.33, 0.99, 0.9],
    [-1.62, 0.99, 0.94],
    [-0.85, 0.957, 0.85],
    [0.53, 0.955, 0.816],
    [1.4, 0.995, 0.802],
    [2.18, 0.961, 0.656],
    [2.49, 0.85, 0.591],
  ],
  cabin: [-1.57, -0.748, 0.105, 1.044],
  roofW: 0.685,
  windowBase: 0.817,
  belt: 0.85,
  shoulder: 0.116,
  sill: 0.157,
  rows: [[0.334, -0.076]],
  seatX: 0.404,
  wheel: [0.404, 0.829, 0.355],
  seatAdjust: -0.033,
  recline: -0.1,
  wheelStyle:{spoke:.166,twist:-.18,center:.36,cap:0x263640,inset:0x1a232c,rotor:false,plate:true,pinstripe:0x9dabb2,studs:4},
  thread:0x61a7c2, caliper:0xbd4c30,
  spokes: 14,
  spokeWidth: 0.066,
  rimColor: 0xbfc7cc,
  hub: 0x5a6771,
  trim: 0x333f47,
  seatColor: 0x434e56,
  insert: 0x546775,
  electric: true,
  digital: true,
  plateDepth:[.051,.033],
  plate: modelPlates.nvision74,
  wordmark: 'N  VISION  74',
  sideMark: '74',
  sideSmall: 'HYDROGEN',
  decalBG: '#d2d7d8',
  decalInk: '#303c49',
};
function n74Details(p, c) {
  const pixels = new Relief(),
    trim = new Relief();
  for (const sign of [-1, 1]) {
    const z = sign * 2.494,
      y = sign > 0 ? 0.535 : 0.705;
    box(p.body, charcoal, 0, y, z, 1.7, 0.179, 0.045, 0.09);
    box(p.mid, charcoal, 0, y, z, 1.7, 0.179, 0.045);
    trim.bezel(0, y + 0.063, z + sign * 0.024, 1.62, 0.007, 0.003, 0x434951, sign);
    for (const s of [-1, 1]) {
      trim.surround(s * 0.587, y, z + sign * 0.024, 0.471, 0.128, 0.017, 0.009, 0.002, 0x39424e, sign);
      for (let i = 0; i < 9; i++)
        for (let j = 0; j < 2; j++) {
          const x = s * (0.386 + i * 0.05),
            cy = y - 0.024 + j * 0.049,
            w = 0.018,
            h = 0.017;
          const cell = [
            [x - w, cy + h],
            [x + w, cy + h],
            [x + w, cy - h],
            [x - w, cy - h],
          ].map(([px, py]) => [px, py, z + sign * 0.03]);
          pixels.face(cell, sign > 0 ? 0xcff5fa : 0xfc2637, sign * 3, [1.06, 1.06, 0.86, 0.86]);
        }
      for (let j = 0; j < 4; j++)
        pixels.bezel(s * (0.736 + j * 0.022), y - 0.058, z + sign * 0.031, 0.017, 0.009, 0.002, amber, sign);
    }
  }
  p.lamps.push({ geo: pixels.geometry() });
  trim.surround(0, 0.339, 2.539, 1.434, 0.211, 0.029, 0.026, -0.014, 0x374554);
  trim.bezel(0, 0.324, 2.541, 0.445, 0.126, 0.012, 0x212834);
  trim.bezel(0, 0.432, -2.509, 1.56, 0.237, 0.069, 0x232d35, -1);
  trim.bezel(0, 0.528, -2.513, 1.396, 0.012, 0.005, 0xfa633a, -1);
  trim.bezel(0, 0.434, -2.515, 0.487, 0.138, 0.016, 0x11151a, -1);
  trim.bezel(0, 0.302, -2.547, 1.462, 0.059, 0.012, 0x222a33, -1);
  trim.bezel(0, 1.133, -2.285, 1.74, 0.015, 0.005, 0x7d8d94, -1);
  trim.bezel(0, 0.838, -2.509, 0.397, 0.084, 0.018, 0x2c363d, -1);
  for (const s of [-1, 1]) {
    trim.bezel(s * 0.744, 0.331, 2.511, 0.157, 0.214, 0.028, 0x232d38);
    for (let k = 0; k < 5; k++) {
      trim.bezel(s * 0.748, 0.263 + k * 0.034, 2.518, 0.119, 0.01, 0.004, 0x53626b);
      trim.bezel(s * 0.5, 0.365 + k * 0.03, -2.521, 0.432, 0.009, 0.003, 0x565e67, -1);
    }
    for (let k = 0; k < 3; k++)
      trim.strip(
        [
          [s * 1.007, 0.626 - 0.054 * k, -0.926],
          [s * 1.006, 0.539 - 0.054 * k, -0.53],
        ],
        [0, -0.008, 0],
        0xa5b6bb,
        s,
      );
    trim.strip(
      [
        [s * 1.014, 0.24, -0.916],
        [s * 1.012, 0.247, 0.949],
      ],
      [0, 0.015, 0],
      0x444f57,
      s,
    );
    trim.strip(
      [
        [s * 0.82, 0.814, 1.258],
        [s * 0.766, 0.665, 2.14],
        [s * 0.691, 0.607, 2.469],
      ],
      [s * 0.012, 0.001, 0],
      0x616a73,
      2,
    );
    for (const z of c.axles) {
      const profile = [];
      for (let k = 0; k <= 10; k++) {
        const a = (Math.PI * k) / 10;
        profile.push([z - 0.383 * Math.cos(a), c.radius + 0.384 * Math.sin(a)]);
      }
      sidePanel(
        p.body,
        0xa9b2b4,
        s * 0.982,
        [
          ...profile,
          ...profile
            .slice()
            .reverse()
            .map(([z, y]) => [z, y + 0.044]),
        ],
        0.066,
      );
    }
    sidePanel(
      p.body,
      charcoal,
      s * 0.96,
      [
        [-1.09, 0.229],
        [-0.49, 0.24],
        [-0.49, 0.528],
        [-0.872, 0.683],
        [-1.09, 0.581],
      ],
      0.057,
    );
    for (let i = 0; i < 4; i++) box(p.body, alloy, s * 0.995, 0.338 + 0.063 * i, -0.76, 0.012, 0.018, 0.28);
    box(p.body, charcoal, s * 0.964, 0.199, 0, 0.103, 0.09, 1.91);
    box(p.body, 0xe56a46, s * 1.018, 0.213, 0, 0.011, 0.023, 1.85);
    box(p.body, charcoal, s * 0.685, 0.986, -2.1, 0.071, 0.374, 0.126, 0, [-0.3, 0, 0]);
    box(p.body, charcoal, s * 0.958, 1.183, -2.15, 0.044, 0.189, 0.332, 0.07);
    for (let i = 0; i < 4; i++) box(p.body, charcoal, s * 0.635, 0.809, 1.23 + i * 0.066, 0.268, 0.02, 0.027);
  }
  box(p.body, charcoal, 0, 1.151, -2.14, 1.92, 0.052, 0.281, 0.12, [-0.1, 0, 0]);
  p.body.push({ geo: trim.geometry() });
  box(p.mid, charcoal, 0, 1.151, -2.14, 1.92, 0.052, 0.281);
  for (const s of [-1, 1]) box(p.mid, charcoal, s * 0.685, 0.986, -2.1, 0.071, 0.374, 0.126);
  grille(p.body, 0, 0.353, 2.502, 1.32, 0.197, 3);
  box(p.body, charcoal, 0, 0.175, 2.43, 1.93, 0.038, 0.21);
  box(p.body, 0xe56a46, 0, 0.184, 2.536, 1.71, 0.022, 0.014);
  for (let i = -3; i <= 3; i++) box(p.body, charcoal, i * 0.191, 0.23, -2.47, 0.034, 0.156, 0.262);
  plates(p, c, 0.324, 0.434);
  sideBadge(p, c, 0.966, 0.585, 0.06, 0.51);
  emblem(p, c, -2.526, 0.829, 0.31);
}

const city = {
  id: 'HondaCity',
  color: 0xebdfc1,
  flank: 0xe1d4b5,
  sail: 0.13,
  doorRear: -0.53,
  windowTrim: chrome,
  seam: 0x978d76,
  width: 1.58,
  height: 1.5,
  track: 1.32,
  radius: 0.258,
  tireWidth: 0.166,
  axles: [1.1, -1.12],
  postZ: -0.54,
  stations: [
    [-1.69, 0.71, 0.85],
    [-1.6, 0.781, 0.91],
    [-1.21, 0.786, 0.894],
    [0.3, 0.783, 0.879],
    [1.1, 0.775, 0.81],
    [1.54, 0.755, 0.765],
    [1.69, 0.687, 0.696],
  ],
  cabin: [-1.65, -1.44, 0.282, 0.85],
  roofW: 0.665,
  windowBase: 0.723,
  belt: 0.887,
  shoulder: 0.054,
  sill: 0.195,
  hatch: true,
  rows: [
    [0.427, -0.045],
    [0.406, -0.8],
  ],
  seatX: 0.333,
  wheel: [0.333, 0.925, 0.389],
  seatAdjust: -0.034,
  spokes: 8,
  spokeWidth: 0.052,
  rimColor: 0xd4d3bb,
  seatColor: 0x846e56,
  insert: 0xb99b6f,
  trim: 0x504c45,
  plateDepth: [0.056, 0.055],
  wheelStyle: {
    compact: true,
    center: 0.33,
    plate: true,
    rotor: false,
    rim: 0xcfc5a4,
    edge: 0xe9e6d4,
    spoke: 0.235,
    inset: 0x414543,
    cap: 0x5a5241,
    studs: 4,
    dish: 0.693,
  },
  plate: modelPlates.citymoto,
  wordmark: 'CITY',
  sideMark: 'CITY',
  sideSmall: 'MOTOCOMPO',
  decalBG: '#d6c7ac',
  decalInk: '#454f50',
};
function cityDetails(p, c) {
  const trim = new Relief(),
    beam = new Relief();
  trim.bezel(0, 0.467, 1.709, 1.277, 0.017, 0.006, 0x786e5a);
  trim.bezel(0, 0.2, 1.702, 1.2, 0.046, 0.014, 0x3d403e);
  trim.bezel(0, 0.323, 1.742, 0.436, 0.124, 0.019, 0x353c42);
  trim.bezel(0, 0.321, -1.741, 0.445, 0.122, 0.014, 0x232735, -1);
  trim.bezel(0, 0.239, -1.707, 1.219, 0.047, 0.014, 0x343b3e, -1);
  trim.bezel(0, 0.405, -1.741, 1.44, 0.013, 0.004, 0xb4b7b5, -1);
  trim.bezel(0, 0.406, 1.739, 1.45, 0.013, 0.004, 0xd5c7a8);
  for (let j = -5; j <= 5; j++) trim.bezel(j * 0.068, 0.669, 1.727, 0.008, 0.146, 0.002, 0x383f42);
  trim.surround(0.02, 0.662, 1.723, 0.787, 0.198, 0.019, 0.014, 0.005, 0x92978e);
  trim.bezel(0, 0.678, 1.732, 0.153, 0.063, 0.013, 0x171c23);
  emblem(p, c, 1.734, 0.677, 0.176);
  for (const s of [-1, 1]) {
    box(p.body, charcoal, s * 0.557, 0.682, 1.679, 0.29, 0.228, 0.055, 0.12);
    trim.turn(
      3,
      s * 0.561,
      0.682,
      1.708,
      [
        [0.113, 0, 0x2b3032],
        [0.108, 0.004, 0xabb0a4],
        [0.095, 0.009, 0x657176],
        [0.089, 0.011, 0x222427],
        [0, 0.011, 0x303334],
      ],
      16,
    );
    beam.turn(
      3,
      s * 0.561,
      0.682,
      1.722,
      [
        [0.085, 0, 0xffe1a4],
        [0.073, 0.004, 0xffedca],
        [0, 0.009, 0xfff9e5],
      ],
      14,
    );
    for (let k = -2; k <= 2; k++) trim.bezel(s * 0.561 + k * 0.022, 0.683, 1.734, 0.003, 0.12, 0.001, 0xa4a89d);
    trim.bezel(s * 0.613, 0.486, 1.704, 0.173, 0.059, 0.011, 0x25272a);
    beam.bezel(s * 0.613, 0.488, 1.707, 0.143, 0.036, 0.009, amber);
    trim.surround(s * 0.643, 0.732, -1.73, 0.161, 0.279, 0.019, 0.013, 0.001, 0x626862, -1);
    for (let k = -1; k <= 1; k++) trim.bezel(s * 0.643, 0.695 + k * 0.044, -1.731, 0.12, 0.009, 0.003, 0x792227, -1);
    trim.bezel(s * 0.643, 0.652, -1.733, 0.083, 0.021, 0.005, 0xebd7b9, -1);
    trim.strip(
      [
        [s * 0.798, 0.608, -1.44],
        [s * 0.798, 0.608, 1.451],
      ],
      [0, 0.009, 0],
      0xabb2af,
      s,
    );
    trim.strip(
      [
        [s * 0.785, 0.887, -1.23],
        [s * 0.785, 0.881, 0.25],
        [s * 0.78, 0.858, 0.759],
      ],
      [0, -0.01, 0],
      0x5b5b51,
      s,
    );
    trim.strip(
      [
        [s * 0.782, 0.738, 0.96],
        [s * 0.778, 0.738, 1.076],
      ],
      [0, 0.025, 0],
      0xeb9147,
      s,
    );
    box(p.body, charcoal, s * 0.784, 0.6, 0, 0.025, 0.052, 2.99);
    box(p.lamps, amber, s * 0.661, 0.502, 1.65, 0.099, 0.04, 0.073, 0.12);
    box(p.body, charcoal, s * 0.643, 0.733, -1.695, 0.151, 0.26, 0.03);
    box(p.lamps, red, s * 0.643, 0.696, -1.72, 0.124, 0.147, 0.017);
    box(p.lamps, amber, s * 0.643, 0.81, -1.72, 0.124, 0.061, 0.017);
    rod(p.body, c.color, [s * 0.72, 0.9, -1.64], [s * 0.665, 1.46, -1.44], 0.043);
  }
  box(p.body, charcoal, 0, 0.386, 1.685, 1.51, 0.116, 0.093, 0.2);
  box(p.body, charcoal, 0, 0.398, -1.693, 1.52, 0.123, 0.089, 0.17);
  grille(p.body, 0.02, 0.659, 1.696, 0.754, 0.178, 3);
  trim.turn(
    -3,
    -0.527,
    0.206,
    -1.718,
    [
      [0.045, 0, 0xa3a4a4],
      [0.037, 0.033, 0xe6e7cb],
      [0.031, 0.031, 0x343943],
      [0, 0.009, 0x1a1a22],
    ],
    12,
  );
  p.body.push({ geo: trim.geometry() });
  p.lamps.push({ geo: beam.geometry() });
  box(p.mid, charcoal, 0, 0.38, 1.689, 1.505, 0.115, 0.089);
  box(p.mid, charcoal, 0, 0.387, -1.696, 1.505, 0.117, 0.079);
  box(p.mid, charcoal, 0, 0.667, 1.692, 1.373, 0.187, 0.044);
  for (const sign of [-1, 1]) box(p.mid, charcoal, sign * 0.785, 0.595, 0, 0.023, 0.041, 2.975);
  plates(p, c, 0.323, 0.321);
  sideBadge(p, c, 0.786, 0.66, 0.13);
  // The rear opening extends below the belt line; the cargo sits crosswise behind the back bench.
  const hatch = [],
    glass = [],
    cargo = foldedMotocompo(),
    hingeY = 1.46,
    hingeZ = -1.44;
  const a = [-0.692, -0.595, -0.222],
    b = [0.692, -0.595, -0.222],
    d = [-0.636, -0.018, 0],
    e = [0.636, -0.018, 0];
  glass.push({ geo: quad([b, a, d, e]) });
  const lines = new Relief();
  for (let i = 0; i < 6; i++) {
    const t = (i + 1) / 7,
      y = -0.595 + 0.577 * t,
      z = -0.226 + 0.222 * t;
    lines.strip(
      [
        [-0.629, y, z],
        [0.629, y, z],
      ],
      [0, 0.004, 0],
      0x86786e,
      -3,
    );
  }
  lines.bezel(0, -0.818, -0.258, 1.011, 0.012, 0.004, 0x9a8a68, -1);
  lines.bezel(0.37, -0.707, -0.258, 0.217, 0.069, 0.012, 0x343938, -1);
  lines.bezel(0.37, -0.697, -0.26, 0.168, 0.012, 0.003, 0xd6c7ac, -1);
  lines.bezel(0, -0.704, -0.266, 0.24, 0.03, 0.011, 0x343a3a, -1);
  hatch.push({ geo: lines.geometry() });
  for (const [v, w] of [
    [a, b],
    [b, e],
    [e, d],
    [d, a],
  ])
    rod(hatch, c.color, v, w, 0.031);
  box(hatch, c.color, 0, -0.799, -0.223, 1.291, 0.407, 0.064, 0.13);
  box(hatch, charcoal, 0, -0.679, -0.258, 0.172, 0.034, 0.012);
  rod(hatch, charcoal, [0, -0.56, -0.237], [-0.368, -0.501, -0.215], 0.012);
  const folded = merged(cargo);
  folded.rotateY(Math.PI / 2).translate(0, 0.498, -1.275);
  return { boot: merged(hatch), bootGlass: merged(glass), folded };
}
function cityBoot(car, p) {
  const hinge = new THREE.Group();
  hinge.name = 'CityHatch';
  hinge.position.set(0, 1.46, -1.44);
  const bootMesh = new THREE.Mesh(p.boot, p.paint);
  bootMesh.name = 'CityHatchBody';
  const bootGlassMesh = new THREE.Mesh(p.bootGlass, p.glazing);
  bootGlassMesh.name = 'CityHatchGlass';
  hinge.add(bootMesh, bootGlassMesh);
  const cargo = new THREE.Mesh(p.folded, p.paint);
  cargo.name = 'StowedMotocompo';
  car.lod0Group.add(hinge, cargo);
  let target = false,
    t = 0;
  car.getBootOpen = () => target;
  car.setBootOpen = (open, instant = false) => {
    target = !!open;
    if (instant) {
      t = Number(target);
      hinge.rotation.x = 1.72 * t;
    }
  };
  car.setMotoStowed = (on) => {
    cargo.visible = on;
  };
  const update = car.update;
  car.update = (dt, state = {}) => {
    update(dt, state);
    t = THREE.MathUtils.clamp(t + (target ? 1 : -1) * Math.max(0, dt) * 2.4, 0, 1);
    hinge.rotation.x = 1.72 * t;
  };
}

const silver = {
  id: 'LiujiangSilver',
  color: 0xb4bcc1,
  flank: 0xa6b1b7,
  crown: 0.078,
  rollDown: 0.128,
  width: 1.64,
  height: 1.12,
  track: 1.38,
  radius: 0.292,
  tireWidth: 0.145,
  axles: [1.22, -1.17],
  stations: [
    [-1.96, 0.16, 0.47],
    [-1.8, 0.386, 0.65],
    [-1.23, 0.539, 0.731],
    [-0.73, 0.596, 0.637],
    [0.176, 0.581, 0.651],
    [0.59, 0.465, 0.766],
    [1.1, 0.362, 0.768],
    [1.59, 0.273, 0.681],
    [1.95, 0.214, 0.541],
  ],
  cabin: [-1.05, -0.83, 0.35, 0.56],
  roofW: 0.5,
  windowBase: 0.495,
  belt: 0.706,
  shoulder: 0.093,
  sill: 0.19,
  open: true,
  screenY: 1.079,
  rows: [[0.331, -0.39]],
  seatX: 0.278,
  wheel: [0.278, 0.812, 0.059],
  lowBack: true,
  seatAdjust: -0.035,
  wheelStyle: {
    center: 0.18,
    spoke: 0.037,
    twist: 0.25,
    rotor: false,
    dish: 0.735,
    cap: 0x815331,
    studs: 0,
    split: true,
  },
  spokes: 16,
  spokeWidth: 0.015,
  rimColor: chrome,
  seatColor: 0x995b3f,
  insert: 0x955f47,
  trim: 0x634b39,
  rim: 0x99633f,
  knob: 0xad7751,
  gaugeRim: '#e4cfa3',
  plate: modelPlates.silvershuttle,
  wordmark: 'LIUJIANG',
  sideMark: '银 梭',
  sideSmall: 'HAND BUILT',
  decalBG: '#acb5b9',
  decalInk: '#414b55',
};
function silverDetails(p, c) {
  const trim = new Relief(),
    lenses = new Relief();
  trim.surround(0, 0.434, 1.979, 0.39, 0.288, 0.057, 0.024, 0.013, 0x979786);
  trim.bezel(0, 0.437, 1.979, 0.345, 0.238, 0.049, 0x151e27);
  trim.bezel(0, 0.555, 1.995, 0.065, 0.037, 0.013, 0x8c622a);
  trim.bezel(0, 0.537, -1.943, 0.227, 0.026, 0.009, 0xcac4b3, -1);
  trim.bezel(0, 0.356, -1.986, 0.421, 0.122, 0.018, 0x3c3e3a, -1);
  trim.bezel(0, 0.241, 1.973, 0.422, 0.121, 0.014, 0x373e44);
  for (const s of [-1, 1]) {
    trim.turn(
      3,
      s * 0.48,
      0.61,
      1.614,
      [
        [0.108, 0, 0x727982],
        [0.101, 0.007, 0xffe6b3],
        [0.096, 0.009, 0xb79d73],
        [0.085, 0.006, 0x343137],
      ],
      16,
    );
    lenses.turn(
      3,
      s * 0.48,
      0.61,
      1.623,
      [
        [0.085, 0, 0xffdeaa],
        [0.07, 0.009, 0xffffdf],
        [0, 0.015, 0xfff3c4],
      ],
      14,
    );
    for (let i = -2; i <= 2; i++) trim.bezel(s * 0.48 + i * 0.024, 0.61, 1.639, 0.003, 0.111, 0.001, 0x9b9180);
    trim.turn(
      -3,
      s * 0.309,
      0.531,
      -1.916,
      [
        [0.067, -0.171, 0x848d94],
        [0.066, -0.022, 0x575c61],
        [0.064, 0.001, 0xf1e8ca],
        [0.054, 0.009, 0x956149],
        [0, 0.009, 0x351a1d],
      ],
      12,
    );
    lenses.turn(
      -3,
      s * 0.309,
      0.531,
      -1.928,
      [
        [0.049, 0, 0x961526],
        [0.034, 0.007, 0xff3545],
        [0, 0.008, 0xbb1221],
      ],
      12,
    );
    trim.turn(
      -3,
      s * 0.635,
      0.285,
      -0.962,
      [
        [0.045, 0, 0xdcdeda],
        [0.034, 0.009, 0x434748],
        [0, 0.008, 0x181e26],
      ],
      10,
    );
    for (const z of [-0.796, -0.732, -0.668, -0.604, -0.54]) {
      trim.turn(
        s,
        s * 0.676,
        0.285,
        z,
        [
          [0.016, 0, 0x717778],
          [0, 0.005, 0x1a2533],
        ],
        8,
      );
    }
    trim.strip(
      [
        [s * 0.59, 0.418, -0.731],
        [s * 0.596, 0.398, -0.428],
        [s * 0.588, 0.417, 0.103],
        [s * 0.553, 0.445, 0.265],
      ],
      [0, 0.012, 0],
      0x8b6652,
      s,
    );
    trim.strip(
      [
        [s * 0.593, 0.459, -0.731],
        [s * 0.6, 0.453, -0.428],
        [s * 0.593, 0.46, 0.103],
        [s * 0.554, 0.484, 0.265],
      ],
      [0, 0.011, 0],
      0xe9e6d5,
      s,
    );
    trim.strip(
      [
        [s * 0.131, 0.694, -1.77],
        [s * 0.216, 0.788, -1.271],
        [s * 0.234, 0.777, -1.116],
      ],
      [s * 0.034, 0, 0],
      0x835439,
      2,
    );
  }
  p.body.push({ geo: trim.geometry() });
  p.lamps.push({ geo: lenses.geometry() });
  // Cycle wings follow the individual wheels, separated from the narrow boat-tail body.
  for (const s of [-1, 1])
    for (const z of c.axles) {
      const x = (s * c.track) / 2;
      for (let i = 0; i < 14; i++) {
        const a = -1.27 + (i * 2.54) / 14,
          b = -1.27 + ((i + 1) * 2.54) / 14;
        const arc = (t) => [c.radius + 0.331 * Math.cos(t), z + 0.331 * Math.sin(t)];
        const [ay, az] = arc(a),
          [by, bz] = arc(b);
        const pts = [
          [x - 0.109, ay, az],
          [x + 0.109, ay, az],
          [x + 0.109, by, bz],
          [x - 0.109, by, bz],
        ];
        p.body.push({ geo: quad(pts), color: c.color }, { geo: quad([...pts].reverse()), color: c.color });
      }
      rod(p.body, alloy, [s * 0.32, 0.29, z], [x, 0.45, z - 0.2], 0.016);
      rod(p.body, alloy, [s * 0.32, 0.34, z], [x, 0.45, z + 0.2], 0.014);
    }
  for (const s of [-1, 1]) {
    const x = s * 0.48;
    rod(p.body, chrome, [s * 0.31, 0.463, 1.41], [x, 0.573, 1.52], 0.021);
    cylinder(p.body, chrome, x, 0.61, 1.53, 0.105, 0.078, 0.147, [Math.PI / 2, 0, 0], 16);

    for (let i = 0; i < 7; i++)
      rod(
        p.body,
        charcoal,
        [s * (0.416 - i * 0.009), 0.667, 0.76 + i * 0.06],
        [s * (0.418 - i * 0.009), 0.589, 0.773 + i * 0.06],
        0.01,
      );
    for (let i = 0; i < 13; i++) {
      const z = -0.72 + i * 0.075;
      const x = 0.593 - Math.abs(z + 0.32) * 0.027;
      cylinder(p.body, chrome, s * x, 0.567, z, 0.012, 0.012, 0.014, [0, 0, Math.PI / 2], 6);
    }
    rod(p.body, chrome, [s * 0.45, 0.34, 0.72], [s * 0.635, 0.285, 0.11], 0.033);
    rod(p.body, chrome, [s * 0.635, 0.285, 0.11], [s * 0.635, 0.285, -0.96], 0.044);
    const hoop = [];
    for (let i = 0; i <= 10; i++) {
      const a = (Math.PI * i) / 10;
      hoop.push([s * 0.278 + 0.188 * Math.cos(a), 0.76 + 0.346 * Math.sin(a), -0.762]);
    }
    for (let i = 1; i < hoop.length; i++) rod(p.body, chrome, hoop[i - 1], hoop[i], 0.021);
  }
  grille(p.body, 0, 0.439, 1.958, 0.347, 0.25, 0);
  for (let i = -4; i <= 4; i++) box(p.body, chrome, i * 0.033, 0.44, 1.986, 0.009, 0.205, 0.012);
  for (const [z, w, y] of [
    [0.73, 0.437, 0.757],
    [1.18, 0.348, 0.756],
  ]) {
    for (const s of [-1, 1]) {
      rod(p.body, 0x855b42, [0, y + 0.079, z], [s * (w - 0.085), y + 0.013, z], 0.016);
      rod(p.body, 0x855b42, [s * (w - 0.085), y + 0.013, z], [s * w, y - 0.102, z], 0.016);
      box(p.body, chrome, s * w, y - 0.081, z, 0.012, 0.031, 0.046);
    }
  }
  box(p.mid, charcoal, 0, 0.43, 1.956, 0.337, 0.208, 0.024);
  box(p.mid, 0x87482c, 0, 0.679, -0.648, 0.835, 0.283, 0.106);
  box(p.mid, 0x82949d, 0, 0.873, 0.469, 0.97, 0.329, 0.031, 0, [-0.46, 0, 0]);
  for (const sign of [-1, 1]) {
    box(p.mid, 0x848b8f, sign * 0.478, 0.587, 1.521, 0.19, 0.187, 0.179);
    box(p.mid, 0xa7aeb2, sign * 0.631, 0.285, -0.42, 0.082, 0.083, 1.051);
    for (const z of c.axles) box(p.mid, c.color, sign * 0.69, 0.618, z, 0.19, 0.024, 0.343);
  }
  plates(p, c, 0.241, 0.356);
  sideBadge(p, c, 0.589, 0.467, -0.42, 0.277);
}

export const collectorFactories = Object.freeze({
  rx7: (_, opts) => makeCollectorCar(rx, rxDetails, popups, opts),
  r34: (_, opts) => makeCollectorCar(skyline, skylineDetails, null, opts),
  countach: (_, opts) => makeCollectorCar(countach, countachDetails, scissorDoors, opts),
  nvision74: (_, opts) => makeCollectorCar(n74, n74Details, null, opts),
  citymoto: (_, opts) => makeCollectorCar(city, cityDetails, cityBoot, opts),
  silvershuttle: (_, opts) => makeCollectorCar(silver, silverDetails, null, opts),
});
