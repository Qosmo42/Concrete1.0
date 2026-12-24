import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createStreetAvatar } from '../player/StreetAvatar.js';
import { REST_TABLE } from '../net/NetSyncFlags.js';
import { DICE_SEAT_HEIGHT, DICE_SEAT_RADIUS, diceAngle } from '../map/landmarks/luobozhou-sunset-bar/ClubTables.js';
import {
  boxPart,
  cylPart,
  lathePart,
  torusPart,
  mergePartsWithColors,
} from '../map/landmarks/luobozhou-sunset-bar/LuobozhouBarKit.js';
import { holdTableView } from './IslandTableView.js';
import { createDiceHand } from './DiceHand.js';

const half = Math.PI / 2;
const dieRotations = [
  [0, 0],
  [0, 0],
  [-half, 0],
  [0, half],
  [0, -half],
  [half, 0],
  [Math.PI, 0],
];
const positions = [
  [-0.061, -0.032],
  [0.051, -0.048],
  [-0.052, 0.042],
  [0.057, 0.044],
  [0, 0],
];
const looks = {
  alin: { gender: 'female', hairStyle: 'ponytail', hoodie: 0xfa9ec6, hoodieTrim: 0x7f2a84, hair: 0x462345 },
  laochen: {
    gender: 'male',
    hairStyle: 'curtain',
    hoodie: 0xbfeaea,
    vest: 0x144664,
    skin: 0xd89d76,
    accessory: 'glasses',
  },
  ahao: { gender: 'male', hairStyle: 'cap_back', hoodie: 0xffecad, vest: 0xd06441, cap: 0x413561, capBrim: 0xa777f0 },
};

// Soft two-tone bounce off the table, baked once into the cup and sleeve.
// Keep the turquoise enamel legible at night without adding a point light.
function tableFill(geo) {
  const { color, normal } = geo.attributes;
  for (let i = 0; i < color.count; i++) {
    const dot = normal.getY(i) * 0.85 - normal.getX(i) * 0.39 + normal.getZ(i) * 0.29;
    const light = dot > 0.64 ? 0.88 : dot > -0.26 ? 0.59 : 0.35;
    const warm = normal.getX(i) > 0.5;
    color.setXYZ(
      i,
      color.getX(i) * light + (warm ? 0.019 : 0.003),
      color.getY(i) * light + 0.009,
      color.getZ(i) * light + (warm ? 0.016 : 0.043)
    );
  }
  return geo;
}

function makeDie() {
  const body = new RoundedBoxGeometry(0.046, 0.046, 0.046, 1, 0.005);
  const parts = [{ geo: body, pos: [0, 0, 0], color: 0xfff9e7, disposeSource: true }];
  // Top, front and right faces are 1, 2 and 3. Opposite faces add up to 7.
  const rotations = [null, [half, 0, 0], [0, 0, -half], [0, 0, half], [-half, 0, 0], [Math.PI, 0, 0]];
  const dots = [[4], [0, 8], [2, 4, 6], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
  for (let i = 0; i < 6; i++) {
    const rot = rotations[i];
    for (const k of dots[i]) {
      const p = new THREE.Vector3(((k % 3) - 1) * 0.012, 0.023, (Math.floor(k / 3) - 1) * 0.012);
      if (rot) p.applyEuler(new THREE.Euler(...rot));
      const r = i === 0 ? 0.0084 : 0.0043;
      parts.push(cylPart(r, r, 0.001, 8, p.x, p.y, p.z, i === 0 || i === 3 ? 0xdc254a : 0x0b172b, rot));
    }
  }
  return mergePartsWithColors(parts, 'IvoryDice');
}

function makeCup() {
  const parts = [
    lathePart(
      [
        [0.11, 0],
        [0.111, 0.012],
        [0.092, 0.168],
        [0.083, 0.18],
        [0, 0.18],
        [0, 0.164],
        [0.08, 0.164],
        [0.1, 0],
        [0.11, 0],
      ],
      24,
      0,
      0,
      0,
      0x172442
    ),
    cylPart(0.089, 0.095, 0.022, 24, 0, 0.154, 0, 0x3e5183),
    cylPart(0.071, 0.076, 0.006, 24, 0, 0.182, 0, 0x0a1126),
    cylPart(0.03, 0.038, 0.007, 8, 0, 0.188, 0, 0xc3f9fc),
  ];
  for (const [h, r] of [
    [0.008, 0.111],
    [0.136, 0.096],
    [0.17, 0.091],
    [0.185, 0.059],
  ]) {
    parts.push(torusPart(r, 0.004, 5, 24, 0, h, 0, 0x72f9ea, [half, 0, 0]));
  }
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12;
    parts.push(
      boxPart(0.009, 0.048, 0.004, Math.sin(a) * 0.103, 0.081, Math.cos(a) * 0.103, i % 4 ? 0x375382 : 0xe974e0, [
        -0.111,
        a,
        0,
      ])
    );
  }
  return mergePartsWithColors(parts, 'NeonDiceCup');
}

// The player can sit at one table at a time. Keep one shared set of blank
// pieces, with no seat state or readable pips between visits.
function createPieces() {
  const cupGeo = tableFill(makeCup()),
    dieGeo = makeDie();
  const trim = new THREE.MeshBasicMaterial({ color: 0xccf73a, toneMapped: false });
  const ringGeo = new THREE.TorusGeometry(0.134, 0.006, 5, 32);
  ringGeo.rotateX(half);
  const ivory = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const dice = new THREE.InstancedMesh(dieGeo, ivory, 20);
  dice.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  dice.frustumCulled = false;
  dice.count = 0;
  return { cupGeo, ringGeo, ivory, trim, dice, dieGeo };
}

export function createDiceKit(engine) {
  let pieces = null;
  let idle = null;
  function get() {
    if (!pieces) pieces = createPieces();
    return pieces;
  }
  function prepare() {
    if (idle != null || pieces || !engine?.compileForScene || typeof requestIdleCallback === 'undefined') return;
    idle = requestIdleCallback(
      () => {
        idle = null;
        if (pieces) return;
        const { dice, cupGeo, ringGeo, ivory, trim } = get();
        const sample = new THREE.Group();
        // Compile the two ordinary meshes and the instanced variant off scene.
        sample.add(new THREE.Mesh(cupGeo, ivory), new THREE.Mesh(ringGeo, trim), dice);
        engine.compileForScene(sample)?.catch(() => {});
        sample.clear();
      },
      { timeout: 650 }
    );
  }
  return {
    get,
    prepare,
    dispose() {
      if (idle != null) cancelIdleCallback(idle);
      if (pieces) for (const obj of Object.values(pieces)) obj.dispose();
      idle = pieces = null;
    },
  };
}

export function createLiveDiceTable({ engine, island, player, id, onClose, kit }) {
  const table = island?.getBarVenues?.()?.dice_tables.find((t) => t.id === id);
  if (!engine?.scene || !table || !player?.externalRideApi || typeof document === 'undefined') return null;
  const p = player.position;
  if (Math.hypot(table.x - p.x, table.z - p.z) > 4 || Math.abs(table.y - p.y) > 1.75) return null;
  const enclosed = table.id === 'dice_table_2';
  const view = holdTableView({
    engine,
    player,
    parent: island.group,
    table,
    enclosed,
    onClose,
    update,
  });
  const { root } = view;
  // Keep the camera on chair 1 until the server assigns a seat. Showing the
  // table's undecorated yaw even for one frame loads an entire extra skyline.
  root.rotation.y = table.yaw + diceAngle(0);
  island.stageEffects.setDiceActive(id, true);
  const { cupGeo, ringGeo, ivory, trim, dice } = kit.get();
  dice.count = 0;
  function prop(mesh) {
    // collision-allow-passthrough: covered by the table's permanent OBB.
    mesh.userData.obstacle = false;
    mesh.userData.skipAnimeOutline = true;
    root.add(mesh);
    return mesh;
  }
  prop(dice);
  const hand = createDiceHand((geo) => prop(new THREE.Mesh(tableFill(geo), ivory)), player.avatar?.userData?.look);
  const pieces = Array.from({ length: 4 }, (_, i) => {
    const a = -half * i;
    const cup = prop(new THREE.Mesh(cupGeo, ivory));
    const ring = prop(new THREE.Mesh(ringGeo, trim));
    ring.position.set(Math.sin(a) * 0.522, 0.881, Math.cos(a) * 0.522);
    return {
      cup,
      ring,
      a,
      hand: [],
      guest: null,
      npcId: null,
      shake: 0,
      nod: 0,
      lift: 0,
      visible: false,
      motion: { speed: 0, grounded: true, rest: REST_TABLE, reach: 0 },
    };
  });
  const projected = new THREE.Vector3();
  const item = new THREE.Object3D();
  const left = new THREE.Vector3(),
    right = new THREE.Vector3(),
    grip = new THREE.Vector3();
  const gripOptions = { allowTorsoReach: false, poleOut: 0.62, poleBack: 0.18 };
  let time = 0,
    peek = false,
    reveal = false,
    zoom = 0,
    high = 0,
    turn = -1,
    seat = -2,
    lastBid = '',
    dirty = true;
  const labels = [];
  let hotspot = null;
  function setTable(t) {
    const mine = t.mySeatIndex;
    if (t.phase === 'playing' && reveal) {
      reveal = false;
      peek = false;
      dirty = true;
    }
    if (seat !== mine) {
      seat = mine;
      root.rotation.y = table.yaw + diceAngle(Math.max(0, mine));
      if (mine >= 0) view.sit(0, DICE_SEAT_HEIGHT, DICE_SEAT_RADIUS, Math.PI, REST_TABLE);
    }
    const current = t.currentBid;
    const sig = current ? [t.round, current.seatIndex, current.count, current.face, current.zhai].join('/') : '';
    for (let j = 0; j < 4; j++) {
      const s = t.seats[j];
      const i = (j - Math.max(0, mine) + 4) % 4;
      const part = pieces[i];
      if (lastBid !== sig && current?.seatIndex === j) part.nod = 0.44;
      const next = s?.isNpc ? s.npcId : null;
      if (next === part.npcId) continue;
      removeGuest(part);
      if (next) {
        const guest = createStreetAvatar(engine.materials, { ...looks[next], showBag: false }, { isRemote: true });
        part.npcId = next;
        part.guest = guest;
        guest.position.set(Math.sin(part.a) * DICE_SEAT_RADIUS, DICE_SEAT_HEIGHT, Math.cos(part.a) * DICE_SEAT_RADIUS);
        guest.rotation.y = part.a + Math.PI;
        root.add(guest);
      }
    }
    lastBid = sig;
  }
  function removeGuest(part) {
    if (!part.guest) return;
    part.guest.removeFromParent();
    part.guest.userData.dispose?.();
    part.npcId = part.guest = null;
  }
  function paintDice() {
    let n = 0;
    for (const part of pieces) {
      // Only deal visible values. No placeholder faces under other people's cups.
      if (!part.visible || (!reveal && (!peek || part !== pieces[0]))) continue;
      const sin = Math.sin(part.a),
        cos = Math.cos(part.a);
      for (let j = 0; j < part.hand.length; j++) {
        const [rx, rz] = dieRotations[part.hand[j]] || dieRotations[1];
        const [x, z] = positions[j],
          radial = z + 0.522;
        item.position.set(sin * radial + cos * x, 0.889, cos * radial - sin * x);
        item.rotation.set(rx, part.a + (j % 2 ? 0.22 : -0.21), rz, 'YXZ');
        item.updateMatrix();
        dice.setMatrixAt(n++, item.matrix);
      }
    }
    dice.count = n;
    dice.instanceMatrix.needsUpdate = true;
    dirty = false;
  }
  function pin(el, x, y, z, camera) {
    if (!el) return;
    projected.set(x, y, z).applyMatrix4(root.matrixWorld).project(camera);
    const sx = Math.round((projected.x + 1) * window.innerWidth * 0.5);
    const sy = Math.round((1 - projected.y) * window.innerHeight * 0.5);
    if (el._sx !== sx || el._sy !== sy) {
      el.style.setProperty('--tx', sx + 'px');
      el.style.setProperty('--ty', sy + 'px');
      el._sx = sx;
      el._sy = sy;
    }
  }
  function update(dt, frame, camera) {
    time += dt;
    const approach = 1 - Math.exp(-dt * 10);
    zoom += ((peek ? 0.13 : 0) - zoom) * approach;
    high += ((reveal ? 1 : 0) - high) * approach;
    const narrow = camera.aspect < 1.24;
    const short = window.innerHeight < 510;
    // Let the sightline pass over the opposite player's head and finish on
    // the water. Keep the uncovered hand and the other players in view.
    const openView = narrow || enclosed ? 0 : 1 - zoom;
    const height = (narrow ? 1.98 : 1.94) + openView * 0.29 + high * 0.55 - zoom * 0.29 + (seat === -1 ? 0.41 : 0);
    const eyeZ = (narrow ? 1.88 : 1.56) - zoom * (narrow ? 0.85 : 0.53) - (seat === -1 ? 0.48 : 0);
    const vfov = THREE.MathUtils.clamp(
      (2 * Math.atan(1.5 / (camera.aspect * 1.78)) * 180) / Math.PI,
      short ? 64 : 58,
      85
    );
    frame(
      0,
      height,
      eyeZ,
      0,
      0.91 + (narrow ? 0.115 : 0.082 + 0.064 * openView) * (1 - high) - 0.127 * zoom - (short ? 0.122 : 0),
      0.05 + zoom * 0.4,
      vfov - zoom * 14
    );
    camera.updateMatrixWorld();
    if (dirty) paintDice();
    for (let i = 0; i < 4; i++) {
      const part = pieces[i],
        a = part.a,
        sin = Math.sin(a),
        cos = Math.cos(a);
      const nod = part.nod > 0 ? Math.sin((Math.PI * part.nod) / 0.44) : 0;
      part.nod = Math.max(0, part.nod - dt);
      const shake = part.shake > 0 ? Math.sin((Math.PI * part.shake) / 0.66) : 0;
      part.shake = Math.max(0, part.shake - dt);
      const open = reveal || (peek && i === 0);
      part.lift += ((open ? 1 : 0) - part.lift) * approach;
      const lift = part.lift;
      const r = 0.522 + Math.sin(33 * time) * shake * 0.045;
      const slide = lift * 0.205;
      part.cup.visible = part.visible;
      part.cup.position.set(
        sin * r + cos * slide,
        0.866 + shake * 0.183 + nod * 0.051 + lift * 0.044,
        cos * r - sin * slide
      );
      part.cup.rotation.set(
        0.27 * shake * Math.sin(time * 38),
        a,
        -lift * 0.36 + shake * 0.31 * Math.sin(time * 23),
        'YXZ'
      );
      if (i === 0) {
        const touching = peek || (reveal ? high < 0.97 : lift > 0.16) || part.shake > 0;
        hand.update(part.cup, seat >= 0 && part.visible && touching, dt);
      }
      part.ring.visible = part.visible && i === turn && !reveal;
      if (part.guest) {
        // Rest on the table edge, then follow the moving cup while shaking
        // or calling. Targets and the avatar use the same live table transform.
        const reach = Math.min(1, Math.max(shake * 3, nod * 2, reveal ? (1 - high) * 2 : 0));
        part.motion.reach = Math.max(reach, i === turn ? 0.12 : 0);
        const rig = part.guest.userData;
        rig.animate(dt, part.motion);
        left.set(sin * 0.865 - cos * 0.19, 0.923, cos * 0.865 + sin * 0.19).applyMatrix4(root.matrixWorld);
        right.set(sin * 0.829 + cos * 0.174, 0.928, cos * 0.829 - sin * 0.174);
        grip.set(0.107, 0.126, 0.042).applyQuaternion(part.cup.quaternion).add(part.cup.position);
        right.lerp(grip, reach).applyMatrix4(root.matrixWorld);
        rig.solveArmGrips(left, right, gripOptions);
      }
      pin(labels[i], sin * 0.79, 1.085, cos * 0.79, camera);
    }
    pin(hotspot, 0, 0.976, 0.522, camera);
  }
  return {
    setTable,
    bindPins(elements, button) {
      for (let i = 0; i < 4; i++) labels[i] = elements[i];
      hotspot = button;
    },
    setSeatVisible(i, v) {
      pieces[i].visible = v;
      dirty = true;
    },
    setSeatDice(i, v) {
      pieces[i].hand = v;
      dirty = true;
    },
    setActiveTurn(i) {
      turn = i;
    },
    setPeek(v) {
      peek = v;
      dirty = true;
    },
    setWager() {},
    playShake(i) {
      for (const [j, part] of pieces.entries()) if (i < 0 || i === j) part.shake = 0.66;
    },
    playReveal() {
      reveal = true;
      peek = false;
      dirty = true;
    },
    resetRound() {
      reveal = peek = false;
      dirty = true;
      for (const part of pieces) part.hand = [];
    },
    dispose() {
      island.stageEffects.setDiceActive(id, false);
      for (const part of pieces) removeGuest(part);
      hand.dispose();
      view.release();
      dice.removeFromParent();
      dice.count = 0;
    },
  };
}
