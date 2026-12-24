import * as THREE from 'three';
import { Relief, roadWheel } from './VehicleDetails.js';
import { enamel } from './VehicleFinish.js';
import { box, cylinder, rod } from './ShopTruckModel.js';
import { createBlobShadow, markShared, mergeWithVertexColors, safeDisposeInstance } from './ProceduralAssetUtils.js';
import { getAnimeToonGradient } from '../engine/ClayToonMaterials.js';

const red = 0xd34a3a,
  ink = 0x353739,
  silver = 0xb5bab4;
let cached;
// The folded variant shares the wheel positions, suitcase body and lamp with the unfolded minibike.
function parts(folded) {
  const frame = [],
    tire = [],
    bars = [];
  box(frame, red, 0, 0.385, 0, 0.265, 0.289, 0.932, 0.19);
  box(frame, ink, 0, 0.249, 0, 0.269, 0.048, 0.826);
  for (const s of [-1, 1]) {
    box(frame, 0xe6dec7, s * 0.135, 0.416, -0.13, 0.007, 0.029, 0.49);
    for (let i = 0; i < 6; i++) box(frame, ink, s * 0.139, 0.345, 0.114 + i * 0.043, 0.008, 0.062, 0.014);
    rod(frame, silver, [s * 0.117, 0.316, -0.2], [s * 0.117, 0.164, -0.405], 0.018);
    rod(frame, silver, [s * 0.106, 0.37, 0.35], [s * 0.106, 0.164, 0.435], 0.02);
    box(frame, ink, s * 0.153, 0.228, 0.06, 0.069, 0.03, 0.157, 0.14);
  }
  box(frame, 0xf2ddac, 0, 0.424, 0.473, 0.16, 0.079, 0.018);
  box(frame, 0xab382d, 0, 0.389, -0.474, 0.117, 0.055, 0.015);
  tire.push({
    geo: roadWheel(0.158, 0.092, {
      bike: true,
      compact: true,
      spokes: 4,
      rim: 0xacaeab,
      center: 0.243,
      dish: 0.627,
      n: 12,
      plate: true,
      spoke: 0.234,
      studs: 0,
      rotor: false,
      cap: 0x672e27,
    }),
  });
  const trim = new Relief();
  trim.surround(0, 0.424, 0.481, 0.193, 0.109, 0.019, 0.016, 0.001, 0x262527);
  trim.surround(0, 0.389, -0.482, 0.148, 0.089, 0.016, 0.014, 0.002, 0x452229, -1);
  trim.bezel(0, 0.402, -0.487, 0.097, 0.009, 0.003, 0xf68b68, -1);
  for (let i = -3; i <= 3; i++) trim.bezel(i * 0.02, 0.424, 0.483, 0.003, 0.058, 0.001, 0xb49d71);
  for (const s of [-1, 1]) {
    trim.strip(
      [
        [s * 0.135, 0.467, -0.408],
        [s * 0.135, 0.467, 0.375],
      ],
      [0, 0.008, 0],
      0xff8263,
      s,
    );
    trim.strip(
      [
        [s * 0.136, 0.375, -0.38],
        [s * 0.136, 0.375, 0.017],
      ],
      [0, 0.013, 0],
      0x893327,
      s,
    );
    trim.strip(
      [
        [s * 0.137, 0.281, -0.395],
        [s * 0.137, 0.281, 0.354],
      ],
      [0, 0.009, 0],
      0x6b2825,
      s,
    );
    trim.strip(
      [
        [s * 0.141, 0.397, -0.327],
        [s * 0.141, 0.397, -0.23],
      ],
      [0, 0.038, 0],
      0x292829,
      s,
    );
    trim.turn(
      s,
      s * 0.14,
      0.347,
      -0.007,
      [
        [0.036, 0, 0x3b3b40],
        [0.027, 0.002, 0xa2a59d],
        [0, 0.004, 0x474f53],
      ],
      8,
    );
    trim.turn(
      s,
      s * 0.141,
      0.325,
      -0.365,
      [
        [0.017, 0, 0x282f3a],
        [0, 0.001, 0xb6b9be],
      ],
      6,
    );
    trim.turn(
      s,
      s * 0.139,
      0.165,
      -0.405,
      [
        [0.028, 0, 0x393f45],
        [0, 0.002, 0x909aa3],
      ],
      8,
    );
    trim.turn(
      s,
      s * 0.132,
      0.165,
      0.435,
      [
        [0.028, 0, 0x393f45],
        [0, 0.002, 0x909aa3],
      ],
      8,
    );
    trim.strip(
      [
        [s * 0.112, folded ? 0.538 : 0.64, -0.221],
        [s * 0.112, folded ? 0.538 : 0.64, 0.009],
      ],
      [0, 0.006, 0],
      0x99635c,
      s,
    );
    if (!folded) {
      trim.strip(
        [
          [s * 0.126, 0.53, 0.368],
          [s * 0.126, 0.53, 0.415],
        ],
        [0, 0.01, 0],
        0x8f9994,
        s,
      );
      rod(bars, silver, [s * 0.116, 0.82, -0.042], [s * 0.193, 0.794, -0.024], 0.006);
    }
  }
  trim.turn(
    2,
    0,
    0.53,
    0.152,
    [
      [0.039, 0, 0x343335],
      [0.03, 0.007, 0x989691],
      [0, 0.008, 0x363737],
    ],
    10,
  );
  frame.push({ geo: trim.geometry() });
  if (!folded) box(bars, ink, 0, 0.804, -0.064, 0.077, 0.061, 0.053, 0.2);
  box(frame, ink, 0, folded ? 0.543 : 0.641, -0.108, 0.221, 0.062, 0.28, 0.25);
  if (folded) {
    for (const s of [-1, 1]) rod(frame, silver, [s * 0.089, 0.55, 0.31], [s * 0.089, 0.55, -0.01], 0.014);
  } else {
    rod(frame, silver, [0, 0.51, -0.094], [0, 0.616, -0.094], 0.025);
    rod(bars, silver, [0, 0.32, 0], [0, 0.82, -0.042], 0.022);
    rod(bars, silver, [-0.194, 0.826, -0.063], [0.194, 0.826, -0.063], 0.016);
    for (const s of [-1, 1]) rod(bars, ink, [s * 0.135, 0.826, -0.063], [s * 0.208, 0.826, -0.063], 0.021);
  }
  return { frame, tire, bars };
}
export function foldedMotocompo() {
  const { frame, tire } = parts(true);
  for (const z of [-0.405, 0.435])
    for (const part of tire) frame.push({ ...part, geo: part.geo.clone(), pos: [0, 0.158, z] });
  for (const part of tire) part.geo.dispose();
  return frame;
}
export function createMotocompo({ isRemote = false } = {}) {
  if (!cached) {
    const { frame, tire, bars } = parts(false);
    const merged = (a) => markShared(mergeWithVertexColors(a));
    const stand = [];
    rod(stand, ink, [0.1, 0.266, 0], [0.18, 0.009, -0.098], 0.013);
    const middle = [];
    box(middle, red, 0, 0.38, 0, 0.265, 0.29, 0.932, 0.15);
    box(middle, ink, 0, 0.64, -0.108, 0.22, 0.064, 0.28);
    for (const z of [-0.405, 0.435]) cylinder(middle, ink, 0, 0.158, z, 0.158, 0.158, 0.092, [0, 0, Math.PI / 2], 12);
    rod(middle, silver, [0, 0.42, 0.435], [0, 0.82, 0.393], 0.022);
    rod(middle, silver, [-0.2, 0.82, 0.37], [0.2, 0.82, 0.37], 0.016);
    // All three powered states share the same unlit draw, including a
    // separate brake-only state with no light leaking from the headlamp.
    const lights = (head, brake) => {
      const g = new Relief();
      if (head) g.bezel(0, 0.424, 0.484, 0.148, 0.067, 0.009, 0xffe5a9);
      g.bezel(0, 0.389, -0.489, 0.111, 0.052, 0.006, brake ? 0xff3639 : 0xb31a21, -1);
      return markShared(g.geometry());
    };
    rod(middle, ink, [0, 0.492, -0.1], [0, 0.625, -0.1], 0.022);
    cached = {
      middle: merged(middle),
      lamps: [null, lights(true, false), lights(false, true), lights(true, true)],
      lampPaint: markShared(new THREE.MeshBasicMaterial({ vertexColors: true })),
      frame: merged(frame),
      wheel: merged(tire),
      bars: merged(bars),
      stand: merged(stand),
      paint: markShared(
        enamel(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getAnimeToonGradient('crisp3') })),
      ),
    };
  }
  const group = new THREE.Group(),
    lean = new THREE.Group(),
    pitch = new THREE.Group(),
    frontFork = new THREE.Group();
  group.name = 'Motocompo';
  group.visible = false;
  group.add(lean);
  lean.add(pitch);
  pitch.add(frontFork);
  function attach(parent, geo) {
    const obj = new THREE.Mesh(geo, cached.paint);
    parent.add(obj);
    return obj;
  }
  const frame = attach(pitch, cached.frame);
  frame.castShadow = !isRemote;
  frontFork.position.z = 0.435;
  attach(frontFork, cached.bars);
  const frontWheel = attach(frontFork, cached.wheel),
    rearWheel = attach(pitch, cached.wheel);
  frontWheel.position.y = 0.158;
  rearWheel.position.set(0, 0.158, -0.405);
  const kickstand = attach(pitch, cached.stand);
  const lamp = new THREE.Mesh(cached.lamps[1], cached.lampPaint);
  lamp.name = 'MotocompoLights';
  pitch.add(lamp);
  const mount = new THREE.Group();
  mount.position.z = -0.11;
  pitch.add(mount);
  let headlights = false;
  function updateLights(dt, { headlightsOn = headlights, braking = false } = {}) {
    headlights = !!headlightsOn;
    lamp.visible = headlights || !!braking;
    if (lamp.visible) lamp.geometry = cached.lamps[(headlights ? 1 : 0) + (braking ? 2 : 0)];
  }
  const setHeadlights = (on) => updateLights(0, { headlightsOn: on });
  const middle = attach(group, cached.middle);
  const shadow = createBlobShadow(0.23, 0.61, 0.32);
  shadow.userData.keepWorldLayer = true;
  middle.add(shadow);
  middle.visible = false;
  function setLOD(value) {
    const lod = typeof value === 'string' ? Number(value.slice(-1)) : value;
    group.visible = lod < 2;
    lean.visible = lod === 0;
    middle.visible = lod === 1;
    const parent = middle.visible ? middle : pitch;
    if (lamp.parent !== parent) parent.add(lamp);
    frame.castShadow = !isRemote && lod === 0;
  }
  setHeadlights(false);
  return {
    group,
    setLOD,
    setLod: setLOD,
    dispose: () => safeDisposeInstance(group, { removeFromParent: true }),
    riderPose: {
      style: 'scooter',
      seatY: 0.64,
      seatZ: -0.11,
      torsoPitch: 0.18,
      handY: 0.826,
      handZ: 0.372,
      handSpread: 0.172,
      footY: 0.23,
      footZ: 0.06,
      footSpread: 0.15,
      fpEyeY: 1.38,
      fpEyeZ: -0.04,
    },
    handlebarGrips: Object.freeze({
      left: Object.freeze([0.172, 0.826, -0.063]),
      right: Object.freeze([-0.172, 0.826, -0.063]),
    }),
    parts: { lean, pitch, frontWheel, rearWheel, frontFork, kickstand },
    seats: [{ mount, isDriver: true, name: '小摩托座', occupantOffsetY: -0.3 }],
    setHeadlights,
    updateLights,
    update: updateLights,
  };
}
