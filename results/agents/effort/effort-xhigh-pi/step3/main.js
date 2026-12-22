import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ---------------------------------------------------------------------------
// Deterministic random so the island layout is stable between loads
// ---------------------------------------------------------------------------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(1234567);
const randRange = (min, max) => min + rand() * (max - min);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

// ---------------------------------------------------------------------------
// Renderer / scene / camera
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0); // sky comes from the CSS gradient
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.domElement.style.position = 'fixed';
renderer.domElement.style.inset = '0';
document.body.appendChild(renderer.domElement);
window.renderer = renderer; // exposed so draw calls can be checked via renderer.info.render.calls

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe8f5, 38, 75);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 200);
// Framed to show the grassy top, the cottage / trees and the rocky
// underside tapering to a point, with the waterfall on the right edge.
camera.position.set(13, 5.5, 15.5);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -1.6, 0); // island centre (midway between tree tops and the tip)
controls.enableDamping = true; // smooth, inertial orbiting — needs controls.update() each frame
controls.dampingFactor = 0.06;
// Zoom / polar limits keep the whole island (top to tip) in frame:
// at maxDistance 30 the 42° FOV still shows ~23 units vertically.
controls.minDistance = 10;
controls.maxDistance = 30;
controls.minPolarAngle = 0.2; // near top-down, but never inside the island
controls.maxPolarAngle = Math.PI * 0.75; // can dip below the horizon, never flip underneath
controls.enablePan = false; // panning off, so the island can't be dragged out of view
controls.update();

// ---------------------------------------------------------------------------
// Lighting — soft, warm sun with shadows plus a cool sky fill
// ---------------------------------------------------------------------------
const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x6a8f5a, 0.9);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff2d0, 2.2);
sun.position.set(12, 18, 9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -13;
sun.shadow.camera.right = 13;
sun.shadow.camera.top = 13;
sun.shadow.camera.bottom = -13;
sun.shadow.camera.near = 2;
sun.shadow.camera.far = 45;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 4;
scene.add(sun);

const fill = new THREE.DirectionalLight(0xa8c8ff, 0.5);
fill.position.set(-10, 6, -8);
scene.add(fill);

// Day / Night state: nightAmount is eased toward 0 (day) or 1 (night)
// every frame, and applyDayNight() interpolates all sky / light values.
let isNight = false;
let nightAmount = 0;
const DAY_SKY = [0x5ea9e6, 0x8ec8ee, 0xc4e4f5, 0xeaf6fb].map((c) => new THREE.Color(c));
const NIGHT_SKY = [0x020610, 0x081a36, 0x14294e, 0x243d63].map((c) => new THREE.Color(c));
const DAY_FOG = new THREE.Color(0xcfe8f5);
const NIGHT_FOG = new THREE.Color(0x0d1c36);
const DAY_SUN = new THREE.Color(0xfff2d0);
const NIGHT_SUN = new THREE.Color(0x9db8ff);
const DAY_HEMI_SKY = new THREE.Color(0xbfe3ff);
const NIGHT_HEMI_SKY = new THREE.Color(0x2a3f66);
const DAY_HEMI_GROUND = new THREE.Color(0x6a8f5a);
const NIGHT_HEMI_GROUND = new THREE.Color(0x1a2430);
const DAY_CLOUD = new THREE.Color(0xffffff);
const NIGHT_CLOUD = new THREE.Color(0x7d8fae);
const _skyStop = new THREE.Color();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function std(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color, flatShading: true, roughness: 0.9, metalness: 0, ...opts,
  });
}
function shadowify(obj, cast = true, receive = true) {
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; } });
  return obj;
}
function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
// One draw call for many copies of a geometry. items: {pos, rot:[x,y,z], scale}
const _dummy = new THREE.Object3D();
function instanced(geo, material, items, { cast = true, receive = true } = {}) {
  const m = new THREE.InstancedMesh(geo, material, items.length);
  items.forEach((item, i) => {
    _dummy.position.copy(item.pos);
    _dummy.rotation.set(...(item.rot || [0, 0, 0]));
    _dummy.scale.setScalar(item.scale ?? 1);
    _dummy.updateMatrix();
    m.setMatrixAt(i, _dummy.matrix);
  });
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

const island = new THREE.Group();
scene.add(island);

// ---------------------------------------------------------------------------
// Island: grassy top slab + rocky underside tapering to a point
// ---------------------------------------------------------------------------
const grassSlab = new THREE.Mesh(
  new THREE.CylinderGeometry(7, 6.5, 0.8, 12, 1),
  [std(0x8a6a4a), std(0x58a84b), std(0x8a6a4a)] // side, top (grass), bottom
);
grassSlab.position.y = -0.4; // top surface at y = 0
grassSlab.castShadow = true;
grassSlab.receiveShadow = true;
island.add(grassSlab);

function buildUnderside() {
  const SEG = 9;
  const rings = [
    { y: -0.7, r: 6.7 },  // tucked into the slab so there is no seam
    { y: -1.9, r: 5.4 },
    { y: -3.6, r: 4.1 },
    { y: -5.3, r: 2.5 },
    { y: -6.8, r: 1.2 },
    { y: -8.2, r: 0.0 },  // the point
  ];
  const ringVerts = rings.map((ring, ri) => {
    const offset = ri * 0.35; // rotate each ring for irregular facets
    const verts = [];
    for (let j = 0; j < SEG; j++) {
      const angle = (j / SEG) * Math.PI * 2 + offset;
      let r = ring.r;
      let y = ring.y;
      if (r > 0.01) {
        const jitter = ri === 0 ? 0.03 : 0.09;
        r *= 1 + randRange(-jitter, jitter);
        if (ri > 0 && ri < rings.length - 1) y += randRange(-0.12, 0.12);
      }
      verts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    }
    return verts;
  });

  const positions = [];
  const colors = [];
  const pushTri = (a, b, c, color) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let k = 0; k < 3; k++) colors.push(color.r, color.g, color.b);
  };
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < SEG; j++) {
      const jn = (j + 1) % SEG;
      const a = ringVerts[i][j], b = ringVerts[i][jn];
      const c = ringVerts[i + 1][jn], d = ringVerts[i + 1][j];
      // Per-facet colour variation: grey-brown rock
      const color = new THREE.Color().setHSL(
        randRange(0.07, 0.1), randRange(0.15, 0.3), randRange(0.35, 0.5)
      );
      pushTri(a, b, c, color);
      pushTri(a, c, d, color);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const rock = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    vertexColors: true, flatShading: true, roughness: 1, metalness: 0,
  }));
  rock.castShadow = true;
  rock.receiveShadow = true;
  return rock;
}
island.add(buildUnderside());

// ---------------------------------------------------------------------------
// Layout anchors (kept clear of scattered decoration)
// ---------------------------------------------------------------------------
const COTTAGE_POS = new THREE.Vector3(-2.2, 0, 2.6);
const POND_POS = new THREE.Vector3(5.1, 0, 0.9);
const TREE_POSITIONS = [
  { pos: new THREE.Vector3(-4.2, 0, -2.8), scale: 1.0 },  // back-left
  { pos: new THREE.Vector3(3.2, 0, -3.8), scale: 0.85 },  // back-right
  { pos: new THREE.Vector3(-4.8, 0, 1.2), scale: 0.75 },  // front-left
];
function clearOfFeatures(x, z, pad = 0) {
  if (Math.hypot(x - COTTAGE_POS.x, z - COTTAGE_POS.z) < 2.3 + pad) return false;
  if (Math.hypot(x - POND_POS.x, z - POND_POS.z) < 1.7 + pad) return false;
  for (const t of TREE_POSITIONS) {
    if (Math.hypot(x - t.pos.x, z - t.pos.z) < 1.3 + pad) return false;
  }
  return true;
}
function randomTopPoint(maxR = 6.1) {
  for (let tries = 0; tries < 40; tries++) {
    const angle = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * maxR;
    const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
    if (clearOfFeatures(x, z)) return { x, z };
  }
  return { x: 0, z: 0 };
}

// ---------------------------------------------------------------------------
// Pine trees (exactly three)
// ---------------------------------------------------------------------------
const swayingTrees = [];
function createPine(scale) {
  const group = new THREE.Group();
  const trunk = mesh(
    new THREE.CylinderGeometry(0.18 * scale, 0.28 * scale, 1.3 * scale, 6),
    std(0x6b4a2f), 0, 0.65 * scale, 0
  );
  group.add(trunk);

  const foliage = new THREE.Group();
  foliage.position.y = 1.1 * scale;
  const layers = [
    { radius: 1.55, height: 2.3, y: 1.0, color: 0x2f7d4a },
    { radius: 1.2, height: 2.0, y: 2.1, color: 0x358a52 },
    { radius: 0.8, height: 1.7, y: 3.1, color: 0x3f9a5e },
  ];
  for (const layer of layers) {
    foliage.add(mesh(
      new THREE.ConeGeometry(layer.radius * scale, layer.height * scale, 8),
      std(layer.color), 0, layer.y * scale, 0
    ));
  }
  group.add(foliage);
  shadowify(group);
  swayingTrees.push({ foliage, phase: rand() * Math.PI * 2 });
  return group;
}
for (const t of TREE_POSITIONS) {
  const pine = createPine(t.scale);
  pine.position.copy(t.pos);
  pine.rotation.y = rand() * Math.PI * 2;
  island.add(pine);
}

// ---------------------------------------------------------------------------
// Cottage with chimney
// ---------------------------------------------------------------------------
const smokeParticles = [];
const windowMaterials = [];
let cottageLight;
function buildCottage() {
  const cottage = new THREE.Group();
  const WALL_H = 1.7;
  const WALL_W = 2.8, WALL_D = 2.1;

  // Walls
  cottage.add(mesh(new THREE.BoxGeometry(WALL_W, WALL_H, WALL_D), std(0xf2e3c6), 0, WALL_H / 2, 0));

  // Timber corner posts + front beam
  const timber = std(0x5d4030);
  for (const [x, z] of [[-1.36, 1.02], [1.36, 1.02], [-1.36, -1.02], [1.36, -1.02]]) {
    const post = mesh(new THREE.BoxGeometry(0.12, WALL_H, 0.12), timber, x, WALL_H / 2, z);
    post.castShadow = false; // small trim: main pass only, saves shadow draws
    cottage.add(post);
  }
  const beam = mesh(new THREE.BoxGeometry(WALL_W + 0.04, 0.12, 0.12), timber, 0, WALL_H - 0.06, 1.06);
  beam.castShadow = false;
  cottage.add(beam);

  // Roof: triangular prism (ridge along X), built as flat-shaded facets
  const roofTopY = WALL_H + 1.25;
  const ridgeA = new THREE.Vector3(-1.7, roofTopY, 0);
  const ridgeB = new THREE.Vector3(1.7, roofTopY, 0);
  const eaveL1 = new THREE.Vector3(-1.7, WALL_H, -1.35);
  const eaveL2 = new THREE.Vector3(1.7, WALL_H, -1.35);
  const eaveR1 = new THREE.Vector3(-1.7, WALL_H, 1.35);
  const eaveR2 = new THREE.Vector3(1.7, WALL_H, 1.35);
  const roofPositions = [];
  const tri = (a, b, c) => roofPositions.push(
    a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z
  );
  tri(ridgeA, ridgeB, eaveL2); tri(ridgeA, eaveL2, eaveL1); // back slope
  tri(ridgeA, eaveR1, eaveR2); tri(ridgeA, eaveR2, ridgeB); // front slope
  tri(ridgeA, eaveL1, eaveR1);                              // left gable
  tri(ridgeB, eaveR2, eaveL2);                              // right gable
  const roofGeo = new THREE.BufferGeometry();
  roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(roofPositions, 3));
  roofGeo.computeVertexNormals();
  const roof = new THREE.Mesh(roofGeo, std(0xb5533c, { side: THREE.DoubleSide }));
  roof.castShadow = true;
  roof.receiveShadow = true;
  cottage.add(roof);

  // Door (front, +Z)
  const door = mesh(new THREE.BoxGeometry(0.62, 1.05, 0.08), std(0x6b4423), -0.55, 0.525, 1.07);
  door.castShadow = false;
  cottage.add(door);
  const knob = mesh(new THREE.SphereGeometry(0.05, 8, 6), std(0xd9a441, { metalness: 0.6, roughness: 0.4 }), -0.35, 0.52, 1.13);
  knob.castShadow = false;
  cottage.add(knob);

  // Windows: warm glowing panes with pale frames
  const addWindow = (x, y, z, rotY) => {
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    holder.rotation.y = rotY;
    const frame = mesh(new THREE.BoxGeometry(0.56, 0.56, 0.06), std(0xfff8e6), 0, 0, 0);
    frame.castShadow = false;
    holder.add(frame);
    const paneMat = std(0xffdf8a, { emissive: 0xffca5a, emissiveIntensity: 0.9, roughness: 0.4 });
    windowMaterials.push(paneMat);
    const pane = mesh(new THREE.BoxGeometry(0.44, 0.44, 0.07), paneMat, 0, 0, 0.01);
    pane.castShadow = false;
    holder.add(pane);
    cottage.add(holder);
  };
  addWindow(0.65, 1.05, 1.06, 0);                    // front
  addWindow(1.41, 1.05, 0.2, Math.PI / 2);           // east side

  // Chimney + cap
  cottage.add(mesh(new THREE.BoxGeometry(0.45, 1.5, 0.45), std(0x9a8f85), 1.0, 2.55, -0.35));
  cottage.add(mesh(new THREE.BoxGeometry(0.6, 0.12, 0.6), std(0x7a6f66), 1.0, 3.32, -0.35));

  // Warm light spilling from the cottage at night (intensity animated)
  cottageLight = new THREE.PointLight(0xffb84d, 0, 7, 2);
  cottageLight.position.set(0.65, 1.1, 1.7);
  cottage.add(cottageLight);

  // Chimney smoke (particles relative to the chimney top)
  const smokeGroup = new THREE.Group();
  smokeGroup.position.set(1.0, 3.38, -0.35);
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 6),
      new THREE.MeshStandardMaterial({
        color: 0xffffff, transparent: true, opacity: 0.6, roughness: 1,
        flatShading: true, depthWrite: false,
      })
    );
    m.castShadow = false;
    m.receiveShadow = false;
    smokeGroup.add(m);
    const life = randRange(2.2, 3.6);
    smokeParticles.push({ mesh: m, age: rand() * life, life, seed: rand() * Math.PI * 2 });
  }
  cottage.add(smokeGroup);

  shadowify(cottage);
  // Smoke puffs are translucent: no shadow pass for them
  smokeGroup.children.forEach((m) => { m.castShadow = false; m.receiveShadow = false; });
  return cottage;
}
const cottage = buildCottage();
cottage.position.copy(COTTAGE_POS);
island.add(cottage);

// ---------------------------------------------------------------------------
// Pond + waterfall pouring off the east (+X) edge
// ---------------------------------------------------------------------------
const pond = new THREE.Mesh(
  new THREE.CircleGeometry(1.25, 12),
  std(0x5fb8d6, { roughness: 0.2, metalness: 0.1 })
);
pond.rotation.x = -Math.PI / 2;
pond.position.set(POND_POS.x, 0.02, POND_POS.z);
pond.receiveShadow = true;
island.add(pond);

// Rocks ringing the pond / lip at the waterfall source (1 instanced draw)
const pondRocks = [];
for (let i = 0; i < 6; i++) {
  const angle = (i / 6) * Math.PI * 2 + randRange(-0.2, 0.2);
  pondRocks.push({
    pos: new THREE.Vector3(POND_POS.x + Math.cos(angle) * 1.25, 0.08, POND_POS.z + Math.sin(angle) * 1.25),
    rot: [rand() * 3, rand() * 3, rand() * 3],
    scale: randRange(0.18, 0.32),
  });
}
island.add(instanced(new THREE.DodecahedronGeometry(1, 0), std(0x8d8172), pondRocks));

function makeWaterSheet(width, opacity, color, emissiveIntensity) {
  const geo = new THREE.PlaneGeometry(width, 7.0, 4, 24);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color, transparent: true, opacity, roughness: 0.1, metalness: 0,
    side: THREE.DoubleSide, depthWrite: false,
    emissive: 0x2a7a9a, emissiveIntensity,
  }));
  m.userData.base = Float32Array.from(geo.attributes.position.array);
  m.castShadow = false;
  m.receiveShadow = false;
  return m;
}
const waterfallGroup = new THREE.Group();
waterfallGroup.position.set(6.7, 0, 0.9);
waterfallGroup.rotation.z = -0.1; // bottom drifts outward as it falls
const mainSheet = makeWaterSheet(1.5, 0.8, 0x8fd4ec, 0.25);
mainSheet.rotation.y = Math.PI / 2; // face +X, width spans Z
mainSheet.position.y = -3.5;
waterfallGroup.add(mainSheet);
const innerSheet = makeWaterSheet(0.9, 0.55, 0xcdeef7, 0.35);
innerSheet.rotation.y = Math.PI / 2;
innerSheet.position.set(-0.12, -3.5, 0);
waterfallGroup.add(innerSheet);

// Falling streaks so the flow reads clearly as water pouring down
// (one InstancedMesh, matrices rewritten each frame in animate())
const waterfallDrops = [];
for (let i = 0; i < 18; i++) {
  waterfallDrops.push({ y: randRange(-7, 0), z: randRange(-0.65, 0.65), speed: randRange(4, 6.5) });
}
const dropMesh = new THREE.InstancedMesh(
  new THREE.SphereGeometry(0.05, 6, 5),
  new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, roughness: 0.2, depthWrite: false }),
  waterfallDrops.length
);
dropMesh.castShadow = false;
dropMesh.receiveShadow = false;
dropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
waterfallGroup.add(dropMesh);
island.add(waterfallGroup);

function animateWater(sheet, time, phase) {
  const pos = sheet.geometry.attributes.position;
  const base = sheet.userData.base;
  for (let i = 0; i < pos.count; i++) {
    const x = base[i * 3];
    const y = base[i * 3 + 1];
    const fallFactor = (3.5 - y) / 7; // ripples grow as the water falls
    // +time makes the ripples travel downward, as falling water should
    pos.setZ(i,
      Math.sin(y * 2.8 + time * 7 + phase + x * 1.5) * 0.09 * fallFactor +
      Math.sin(y * 5.5 + time * 11 + phase * 2) * 0.04 * fallFactor
    );
  }
  pos.needsUpdate = true;
  sheet.geometry.computeVertexNormals();
}

// Foam / mist where the waterfall ends
const mistGroup = new THREE.Group();
mistGroup.position.set(7.1, -6.9, 0.9);
for (let i = 0; i < 4; i++) {
  const puff = new THREE.Mesh(
    new THREE.SphereGeometry(randRange(0.35, 0.55), 8, 6),
    new THREE.MeshStandardMaterial({
      color: 0xffffff, transparent: true, opacity: 0.6, roughness: 1,
      flatShading: true, depthWrite: false,
    })
  );
  puff.position.set(randRange(-0.4, 0.4), randRange(-0.25, 0.25), randRange(-0.5, 0.5));
  puff.castShadow = false;
  puff.receiveShadow = false;
  mistGroup.add(puff);
}
island.add(mistGroup);

// ---------------------------------------------------------------------------
// Dirt path from the cottage door toward the front edge (1 instanced draw)
// ---------------------------------------------------------------------------
island.add(instanced(
  new THREE.CylinderGeometry(0.38, 0.42, 0.05, 8),
  std(0xb09a7a),
  [[-2.2, 4.3], [-1.7, 5.0], [-1.0, 5.5], [-0.2, 5.8]].map(([x, z]) => ({
    pos: new THREE.Vector3(x, 0.025, z), rot: [0, 0, 0], scale: 1,
  })),
  { cast: false, receive: true }
));

// ---------------------------------------------------------------------------
// Scattered decoration: grass tufts, flowers, rocks — all instanced,
// so 66 decorations cost only 4 draw calls (2 for flowers: stems + heads)
// ---------------------------------------------------------------------------
const tuftItems = [];
for (let i = 0; i < 40; i++) {
  const { x, z } = randomTopPoint(6.1);
  tuftItems.push({
    pos: new THREE.Vector3(x, 0.22, z),
    rot: [randRange(-0.15, 0.15), rand() * Math.PI, randRange(-0.15, 0.15)],
    scale: 1,
  });
}
island.add(instanced(new THREE.ConeGeometry(0.12, 0.45, 5), std(0x3e8a3a), tuftItems));

const flowerColors = [0xff6b9d, 0xffd93d, 0xff8c42, 0xffffff, 0xc084fc];
const flowerPoints = [];
for (let i = 0; i < 18; i++) flowerPoints.push(randomTopPoint(6.1));
island.add(instanced(
  new THREE.CylinderGeometry(0.02, 0.02, 0.3, 5),
  std(0x3e8a3a),
  flowerPoints.map(({ x, z }) => ({ pos: new THREE.Vector3(x, 0.15, z), rot: [0, 0, 0], scale: 1 })),
  { cast: false, receive: false }
));
const flowerHeads = new THREE.InstancedMesh(
  new THREE.SphereGeometry(0.09, 6, 5), std(0xffffff), flowerPoints.length
);
flowerHeads.castShadow = false;
flowerHeads.receiveShadow = false;
flowerPoints.forEach(({ x, z }, i) => {
  _dummy.position.set(x, 0.34, z);
  _dummy.rotation.set(0, 0, 0);
  _dummy.scale.setScalar(1);
  _dummy.updateMatrix();
  flowerHeads.setMatrixAt(i, _dummy.matrix);
  flowerHeads.setColorAt(i, new THREE.Color(pick(flowerColors)));
});
if (flowerHeads.instanceColor) flowerHeads.instanceColor.needsUpdate = true;
island.add(flowerHeads);

const topRockItems = [];
for (let i = 0; i < 8; i++) {
  const { x, z } = randomTopPoint(6.2);
  topRockItems.push({
    pos: new THREE.Vector3(x, 0.1, z),
    rot: [rand() * 3, rand() * 3, rand() * 3],
    scale: randRange(0.6, 1.4),
  });
}
island.add(instanced(new THREE.DodecahedronGeometry(0.3, 0), std(0x8d8172), topRockItems));

// ---------------------------------------------------------------------------
// Clouds — clusters of low-poly puffs, drifting slowly
// ---------------------------------------------------------------------------
const cloudMaterial = new THREE.MeshStandardMaterial({
  color: 0xffffff, flatShading: true, roughness: 1, metalness: 0,
  transparent: true, opacity: 0.95,
});
// All 25 cloud puffs in a single InstancedMesh (1 draw call); instance
// matrices are rewritten each frame as the clouds drift and bob.
const cloudPuffDefs = [
  { pos: [0, 0, 0], r: 1.2 },
  { pos: [1.3, -0.15, 0.2], r: 0.9 },
  { pos: [-1.3, -0.1, -0.1], r: 0.95 },
  { pos: [0.4, 0.55, -0.2], r: 0.8 },
  { pos: [-0.5, 0.4, 0.3], r: 0.7 },
];
const clouds = [];
const cloudInstances = [];
const cloudSpecs = [
  { pos: [-13, 4.5, -7], scale: 1.8, speed: 0.22 },
  { pos: [11, 6, -10], scale: 2.2, speed: 0.16 },
  { pos: [-10, -1.5, 9], scale: 1.5, speed: 0.3 },
  { pos: [14, 2, 7], scale: 1.4, speed: 0.26 },
  { pos: [-2, 7.5, -14], scale: 2.0, speed: 0.18 },
];
for (const spec of cloudSpecs) {
  const cloud = {
    position: new THREE.Vector3(...spec.pos),
    scale: spec.scale,
    userData: { speed: spec.speed, baseY: spec.pos[1], phase: rand() * Math.PI * 2 },
  };
  clouds.push(cloud);
  for (const puff of cloudPuffDefs) {
    cloudInstances.push({ cloud, offset: new THREE.Vector3(...puff.pos), radius: puff.r });
  }
}
const cloudMesh = new THREE.InstancedMesh(
  new THREE.IcosahedronGeometry(1, 0), cloudMaterial, cloudInstances.length
);
cloudMesh.castShadow = false;
cloudMesh.receiveShadow = false;
cloudMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
scene.add(cloudMesh);
function updateCloudInstances() {
  cloudInstances.forEach((inst, i) => {
    _dummy.position.copy(inst.cloud.position).addScaledVector(inst.offset, inst.cloud.scale);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(inst.radius * inst.cloud.scale);
    _dummy.updateMatrix();
    cloudMesh.setMatrixAt(i, _dummy.matrix);
  });
  cloudMesh.instanceMatrix.needsUpdate = true;
}
updateCloudInstances();

// ---------------------------------------------------------------------------
// Stars and moon (fade in at night)
// ---------------------------------------------------------------------------
const starCount = 900;
const starPositions = new Float32Array(starCount * 3);
let placedStars = 0;
while (placedStars < starCount) {
  const v = new THREE.Vector3(randRange(-1, 1), randRange(-1, 1), randRange(-1, 1));
  if (v.lengthSq() < 0.01 || v.lengthSq() > 1) continue;
  v.normalize().multiplyScalar(90);
  if (v.y < -8) continue; // keep stars above the horizon
  starPositions[placedStars * 3] = v.x;
  starPositions[placedStars * 3 + 1] = v.y;
  starPositions[placedStars * 3 + 2] = v.z;
  placedStars++;
}
const starGeometry = new THREE.BufferGeometry();
starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
const starMaterial = new THREE.PointsMaterial({
  color: 0xffffff, size: 2, sizeAttenuation: false,
  transparent: true, opacity: 0, depthWrite: false, fog: false,
});
scene.add(new THREE.Points(starGeometry, starMaterial));

const moonMaterial = new THREE.MeshBasicMaterial({ color: 0xf7f0c8, transparent: true, opacity: 0, fog: false });
const moon = new THREE.Mesh(new THREE.SphereGeometry(3.2, 16, 12), moonMaterial);
moon.position.set(-35, 28, -45);
scene.add(moon);
const moonHaloMaterial = new THREE.MeshBasicMaterial({
  color: 0xfff8d0, transparent: true, opacity: 0, fog: false, depthWrite: false,
});
const moonHalo = new THREE.Mesh(new THREE.SphereGeometry(4.8, 16, 12), moonHaloMaterial);
moonHalo.position.copy(moon.position);
scene.add(moonHalo);

// ---------------------------------------------------------------------------
// Day / Night blending
// ---------------------------------------------------------------------------
function applyDayNight(n, t = 0) {
  const stops = DAY_SKY.map((day, i) => _skyStop.lerpColors(day, NIGHT_SKY[i], n).getHexString());
  document.body.style.background =
    `linear-gradient(to bottom, #${stops[0]} 0%, #${stops[1]} 38%, #${stops[2]} 68%, #${stops[3]} 100%)`;
  scene.fog.color.lerpColors(DAY_FOG, NIGHT_FOG, n);
  sun.color.lerpColors(DAY_SUN, NIGHT_SUN, n);
  sun.intensity = THREE.MathUtils.lerp(2.2, 0.35, n);
  hemi.color.lerpColors(DAY_HEMI_SKY, NIGHT_HEMI_SKY, n);
  hemi.groundColor.lerpColors(DAY_HEMI_GROUND, NIGHT_HEMI_GROUND, n);
  hemi.intensity = THREE.MathUtils.lerp(0.9, 0.28, n);
  fill.intensity = THREE.MathUtils.lerp(0.5, 0.18, n);
  cloudMaterial.color.lerpColors(DAY_CLOUD, NIGHT_CLOUD, n);
  cloudMaterial.opacity = THREE.MathUtils.lerp(0.95, 0.65, n);
  for (const m of windowMaterials) m.emissiveIntensity = THREE.MathUtils.lerp(0.9, 2.6, n);
  if (cottageLight) cottageLight.intensity = THREE.MathUtils.lerp(0, 12, n);
  starMaterial.opacity = n * (0.85 + 0.15 * Math.sin(t * 2.5)); // gentle twinkle
  moonMaterial.opacity = n;
  moonHaloMaterial.opacity = n * 0.18;
  renderer.toneMappingExposure = THREE.MathUtils.lerp(1.05, 0.95, n);
}

const dayNightBtn = document.getElementById('dayNightBtn');
if (dayNightBtn) {
  dayNightBtn.addEventListener('click', () => {
    isNight = !isNight;
    dayNightBtn.setAttribute('aria-pressed', String(isNight));
    dayNightBtn.classList.toggle('night', isNight);
  });
}

// ---------------------------------------------------------------------------
// Animation
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  // Ease day <-> night so the sky, lights and windows blend smoothly
  nightAmount += ((isNight ? 1 : 0) - nightAmount) * Math.min(1, dt * 2.2);
  if (Math.abs((isNight ? 1 : 0) - nightAmount) < 0.001) nightAmount = isNight ? 1 : 0;
  applyDayNight(nightAmount, t);

  // Gentle floating bob
  island.position.y = Math.sin(t * 0.5) * 0.18;
  island.rotation.z = Math.sin(t * 0.35) * 0.008;
  island.rotation.x = Math.sin(t * 0.28 + 1.3) * 0.006;

  // Waterfall ripples + falling streaks
  animateWater(mainSheet, t, 0);
  animateWater(innerSheet, t, 1.7);
  waterfallDrops.forEach((drop, i) => {
    drop.y -= drop.speed * dt;
    if (drop.y < -7) {
      drop.y = 0;
      drop.z = randRange(-0.65, 0.65);
    }
    _dummy.position.set(0.06, drop.y, drop.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 3, 1); // elongated streak
    _dummy.updateMatrix();
    dropMesh.setMatrixAt(i, _dummy.matrix);
  });
  dropMesh.instanceMatrix.needsUpdate = true;

  // Mist pulsing at the foot of the waterfall
  mistGroup.children.forEach((puff, i) => {
    const s = 1 + Math.sin(t * 2.2 + i * 1.3) * 0.15;
    puff.scale.set(s, s * 0.45, s);
    puff.material.opacity = 0.55 + Math.sin(t * 2.2 + i * 1.3) * 0.12;
  });

  // Chimney smoke rising, expanding and fading
  for (const p of smokeParticles) {
    p.age += dt;
    if (p.age >= p.life) {
      p.age = 0;
      p.life = randRange(2.2, 3.6);
      p.seed = rand() * Math.PI * 2;
    }
    const k = p.age / p.life;
    p.mesh.position.set(
      Math.sin(p.age * 2.5 + p.seed) * 0.12 * k + k * 0.7,
      k * 1.9,
      Math.cos(p.age * 2.0 + p.seed) * 0.08 * k + k * 0.15
    );
    p.mesh.scale.setScalar(0.5 + k * 2.0);
    p.mesh.material.opacity = 0.6 * (1 - k);
  }

  // Clouds drift and bob (then rewrite the single instanced draw)
  for (const cloud of clouds) {
    cloud.position.x += cloud.userData.speed * dt;
    if (cloud.position.x > 24) cloud.position.x = -24;
    cloud.position.y = cloud.userData.baseY + Math.sin(t * 0.3 + cloud.userData.phase) * 0.3;
  }
  updateCloudInstances();

  // Subtle tree sway
  for (const entry of swayingTrees) {
    entry.foliage.rotation.z = Math.sin(t * 0.9 + entry.phase) * 0.025;
    entry.foliage.rotation.x = Math.cos(t * 0.7 + entry.phase) * 0.02;
  }

  controls.update();
  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight); // canvas fills the window
});
