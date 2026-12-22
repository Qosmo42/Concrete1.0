import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ---------- deterministic RNG ----------
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(1337);

// Irregular rim shared by the grass slab and the rocky cone so they meet cleanly.
function rimFactor(angle) {
  return 1
    + 0.10 * Math.sin(3 * angle + 1.3)
    + 0.07 * Math.sin(5 * angle + 4.1)
    + 0.04 * Math.sin(8 * angle + 0.7)
    + 0.03 * Math.sin(13 * angle + 2.9);
}

// ---------- renderer / scene / camera ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
document.body.appendChild(renderer.domElement);
window.renderer = renderer; // exposed so draw calls can be read via renderer.info.render.calls

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ecfee);
scene.fog = new THREE.Fog(0x8ecfee, 38, 95);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 300);
camera.position.set(11.5, 3.2, 13.5);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -3.8, 0); // island centre (top at y=0, tip at y=-10.2)
controls.enableDamping = true;
controls.dampingFactor = 0.06;
// Keep the whole island (10.2 tall, ~16 wide) framed at every zoom:
// min 14 keeps it from overflowing the 45deg view, max 32 keeps it prominent.
controls.minDistance = 14;
controls.maxDistance = 32;
controls.minPolarAngle = 0.3; // ~17deg: no straight top-down
controls.maxPolarAngle = 1.65; // ~95deg: slightly below horizon to see the underside, never underneath
controls.enablePan = false; // island stays centred on the target
controls.update();

// ---------- lighting ----------
const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x6a8f5a, 0.95);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff2d9, 2.3);
sun.position.set(12, 18, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -14; sun.shadow.camera.right = 14;
sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -14;
sun.shadow.camera.near = 2; sun.shadow.camera.far = 55;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.03;
scene.add(sun);

const fill = new THREE.DirectionalLight(0xcfe4ff, 0.45);
fill.position.set(-9, 6, -11);
scene.add(fill);

// ---------- materials ----------
const mat = {
  grass: new THREE.MeshStandardMaterial({ color: 0x5da244, roughness: 1, flatShading: true }),
  grassDark: new THREE.MeshStandardMaterial({ color: 0x478a36, roughness: 1, flatShading: true }),
  rock: new THREE.MeshStandardMaterial({ color: 0x8a7f72, roughness: 1, flatShading: true }),
  rockDark: new THREE.MeshStandardMaterial({ color: 0x6f655a, roughness: 1, flatShading: true }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1, flatShading: true }),
  pine: new THREE.MeshStandardMaterial({ color: 0x2e6b34, roughness: 1, flatShading: true }),
  pineDark: new THREE.MeshStandardMaterial({ color: 0x245c2c, roughness: 1, flatShading: true }),
  wall: new THREE.MeshStandardMaterial({ color: 0xe8dcc3, roughness: 0.95, flatShading: true }),
  timber: new THREE.MeshStandardMaterial({ color: 0x5d4128, roughness: 1, flatShading: true }),
  roof: new THREE.MeshStandardMaterial({ color: 0xa34a38, roughness: 1, flatShading: true }),
  brick: new THREE.MeshStandardMaterial({ color: 0x9c5a44, roughness: 1, flatShading: true }),
  door: new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1, flatShading: true }),
  window: new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffb84d, emissiveIntensity: 0.9, roughness: 0.4 }),
  water: new THREE.MeshStandardMaterial({ color: 0x4db8e8, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.85 }),
  cloud: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }),
};

function shadowed(mesh) { mesh.castShadow = true; mesh.receiveShadow = true; return mesh; }

// ---------- island ----------
const island = new THREE.Group();
scene.add(island);

// Grassy top slab (top surface at y = 0).
{
  const geo = new THREE.CylinderGeometry(7.5, 6.8, 1.2, 56, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.01) {
      const s = rimFactor(Math.atan2(z, x));
      pos.setX(i, x * s); pos.setZ(i, z * s);
    }
  }
  geo.computeVertexNormals();
  const slab = new THREE.Mesh(geo, [mat.rock, mat.grass, mat.rockDark]);
  slab.position.y = -0.6;
  shadowed(slab);
  island.add(slab);
}

// Rocky underside tapering to a point.
{
  const H = 9, R = 6.8;
  const geo = new THREE.ConeGeometry(R, H, 56, 6);
  geo.rotateX(Math.PI); // apex down, base up
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.01) {
      const t = (pos.getY(i) + H / 2) / H; // 0 at tip, 1 at base
      const a = Math.atan2(z, x);
      const s = rimFactor(a) * (1 + 0.14 * Math.sin(4 * a + 2.0) * t + 0.08 * Math.sin(9 * a + 1.1) * t);
      pos.setX(i, x * s); pos.setZ(i, z * s);
    }
  }
  geo.computeVertexNormals();
  const cone = new THREE.Mesh(geo, mat.rock);
  cone.position.y = -1.2 - H / 2; // base at slab bottom, tip at -10.2
  shadowed(cone);
  island.add(cone);

  // A few extra hanging rocks for silhouette interest.
  for (let i = 0; i < 4; i++) {
    const a = rand() * Math.PI * 2;
    const rock = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.5 + rand() * 0.5, 1.2 + rand() * 1.2, 6), mat.rockDark));
    rock.castShadow = false; // keep the shadow pass light
    rock.rotation.x = Math.PI;
    const rr = 2.2 + rand() * 2.2;
    rock.position.set(Math.cos(a) * rr, -3.5 - rand() * 3.5, Math.sin(a) * rr);
    rock.rotation.y = rand() * Math.PI;
    island.add(rock);
  }
}

// ---------- pine trees ----------
function createPine(scale = 1) {
  const tree = new THREE.Group();
  const trunk = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 1.3, 7), mat.trunk));
  trunk.position.y = 0.65;
  tree.add(trunk);
  const layers = [
    { r: 1.45, h: 2.3, y: 2.0, m: mat.pine },
    { r: 1.1, h: 2.0, y: 3.2, m: mat.pineDark },
    { r: 0.7, h: 1.6, y: 4.3, m: mat.pine },
  ];
  for (const l of layers) {
    const cone = shadowed(new THREE.Mesh(new THREE.ConeGeometry(l.r, l.h, 8), l.m));
    cone.position.y = l.y;
    tree.add(cone);
  }
  tree.scale.setScalar(scale);
  return tree;
}
const treeSpots = [
  { x: -4.6, z: -2.6, s: 1.15, rot: 0.4 },
  { x: -3.4, z: 3.6, s: 0.9, rot: 2.1 },
  { x: 4.4, z: 2.8, s: 1.0, rot: 4.0 },
];
for (const t of treeSpots) {
  const pine = createPine(t.s);
  pine.position.set(t.x, 0, t.z);
  pine.rotation.y = t.rot;
  island.add(pine);
}

// ---------- cottage with chimney ----------
const cottage = new THREE.Group();
cottage.position.set(2.4, 0, -2.2);
cottage.rotation.y = -0.55;
island.add(cottage);
{
  const walls = shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.5, 1.9), mat.wall));
  walls.position.y = 0.75;
  cottage.add(walls);

  // Timber corner posts.
  for (const [x, z] of [[-1.15, -0.9], [1.15, -0.9], [-1.15, 0.9], [1.15, 0.9]]) {
    const post = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 0.14), mat.timber));
    post.castShadow = false;
    post.position.set(x, 0.75, z);
    cottage.add(post);
  }

  // Roof: triangular prism via extrusion.
  const tri = new THREE.Shape();
  tri.moveTo(-1.65, 0); tri.lineTo(1.65, 0); tri.lineTo(0, 1.15); tri.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(tri, { depth: 2.3, bevelEnabled: false });
  const roof = shadowed(new THREE.Mesh(roofGeo, mat.roof));
  roof.position.set(0, 1.5, -1.15);
  cottage.add(roof);

  // Door and windows (front face is +Z locally).
  const door = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.0, 0.08), mat.door));
  door.castShadow = false;
  door.position.set(-0.5, 0.5, 0.97);
  cottage.add(door);
  for (const x of [0.55, 0.95]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.06), mat.window);
    win.position.set(x, 0.95, 0.97);
    cottage.add(win);
  }
  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.42), mat.window);
  sideWin.position.set(1.22, 0.95, 0.2);
  cottage.add(sideWin);

  // Chimney.
  const chimney = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.5, 0.45), mat.brick));
  chimney.position.set(0.85, 2.35, -0.45);
  cottage.add(chimney);
  const cap = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.6), mat.rockDark));
  cap.position.set(0.85, 3.12, -0.45);
  cottage.add(cap);
}

// Warm light spilling from the cottage windows at night (child of cottage,
// so it follows the island bob). Intensity is driven by the day/night blend.
const cottageLight = new THREE.PointLight(0xffb84d, 0, 7, 2);
cottageLight.position.set(0, 1.2, 1.4);
cottage.add(cottageLight);

// Chimney smoke (child of cottage so it follows the island bob).
const smokePuffs = [];
{
  const smokeMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 1, flatShading: true, transparent: true, opacity: 0.8 });
  for (let i = 0; i < 6; i++) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), smokeMat.clone());
    puff.position.set(0.85, 3.3 + i * 0.55, -0.45);
    puff.userData.phase = i / 6;
    cottage.add(puff);
    smokePuffs.push(puff);
  }
}

// ---------- waterfall ----------
const fallDir = new THREE.Vector2(-0.55, 0.83).normalize(); // toward front-left, visible from default camera
const fallAngle = Math.atan2(fallDir.y, fallDir.x);
const rimR = 7.5 * rimFactor(fallAngle);
const rimPoint = new THREE.Vector3(fallDir.x * rimR, 0, fallDir.y * rimR);

function makeWaterTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 256);
  for (let i = 0; i < 26; i++) {
    const x = rand() * 128, w = 2 + rand() * 5, alpha = 0.35 + rand() * 0.55;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
    grad.addColorStop(1, `rgba(190,235,255,${alpha * 0.7})`);
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, w, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const fallTexture = makeWaterTexture();
{
  const H = 8.6, W = 1.7;
  const geo = new THREE.PlaneGeometry(W, H, 1, 16);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const v = (pos.getY(i) + H / 2) / H; // 0 bottom, 1 top
    pos.setX(i, pos.getX(i) * (0.7 + 0.3 * v)); // taper toward the bottom
    pos.setZ(i, (1 - v) * (1 - v) * 1.3); // bow outward as it falls
  }
  geo.computeVertexNormals();
  const fall = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    map: fallTexture, color: 0xbfeaff, transparent: true, opacity: 0.9,
    roughness: 0.2, side: THREE.DoubleSide, depthWrite: false,
  }));
  fall.position.copy(rimPoint).add(new THREE.Vector3(fallDir.x * 0.25, -H / 2 + 0.15, fallDir.y * 0.25));
  fall.rotation.y = Math.PI / 2 - fallAngle;
  island.add(fall);

  // Stream on the grass leading to the edge, plus a small pool at the lip.
  const stream = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 4.2), mat.water);
  stream.position.set(fallDir.x * (rimR - 2.4), 0.03, fallDir.y * (rimR - 2.4));
  stream.rotation.y = Math.atan2(fallDir.x, fallDir.y); // box length (Z) along fallDir
  island.add(stream);
  const pool = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.08, 12), mat.water);
  pool.position.set(fallDir.x * (rimR - 0.4), 0.04, fallDir.y * (rimR - 0.4));
  island.add(pool);
}

// Falling droplets along the waterfall (one InstancedMesh = 1 draw call).
const droplets = [];
const dropletMesh = new THREE.InstancedMesh(
  new THREE.IcosahedronGeometry(0.09, 0),
  new THREE.MeshStandardMaterial({ color: 0xdff4ff, roughness: 0.2, transparent: true, opacity: 0.9 }),
  32,
);
for (let i = 0; i < 32; i++) droplets.push({ t: rand(), lateral: (rand() - 0.5) * 1.1 });
island.add(dropletMesh);
const dropletDummy = new THREE.Object3D();

// ---------- grass tufts, rocks, bushes (3 InstancedMeshes = 3 draw calls) ----------
{
  const dummy = new THREE.Object3D();
  const tuftMatrices = [], rockMatrices = [], bushMatrices = [];
  for (let i = 0; i < 60; i++) {
    const a = rand() * Math.PI * 2, r = 1.2 + rand() * 4.6;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.hypot(x - 2.4, z + 2.2) < 2.3) continue; // keep cottage clear
    if (x * fallDir.x + z * fallDir.y > 3.2 && Math.abs(-x * fallDir.y + z * fallDir.x) < 1.3) continue; // keep stream clear
    const kind = rand();
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, 0, 0);
    if (kind < 0.65) {
      dummy.position.y = 0.2;
      dummy.scale.setScalar(0.7 + rand() * 0.8);
    } else if (kind < 0.85) {
      dummy.position.y = 0.12;
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      dummy.scale.set(0.6 + rand() * 0.9, 0.4 + rand() * 0.5, 0.6 + rand() * 0.9);
    } else {
      dummy.position.y = 0.3;
      dummy.scale.set(0.8 + rand() * 0.7, 0.6 + rand() * 0.4, 0.8 + rand() * 0.7);
    }
    dummy.updateMatrix();
    (kind < 0.65 ? tuftMatrices : kind < 0.85 ? rockMatrices : bushMatrices).push(dummy.matrix.clone());
  }
  const build = (geo, material, matrices) => {
    if (!matrices.length) return;
    const mesh = new THREE.InstancedMesh(geo, material, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.receiveShadow = true;
    island.add(mesh);
  };
  build(new THREE.ConeGeometry(0.14, 0.45, 5), mat.grassDark, tuftMatrices);
  build(new THREE.DodecahedronGeometry(0.35, 0), mat.rockDark, rockMatrices);
  build(new THREE.IcosahedronGeometry(0.45, 0), mat.grassDark, bushMatrices);
}

// ---------- clouds ----------
const clouds = [];
function createCloud(x, y, z, scale) {
  const group = new THREE.Group();
  const puffs = 4 + Math.floor(rand() * 3);
  // One InstancedMesh per cloud = 1 draw call instead of one per puff.
  const dummy = new THREE.Object3D();
  const cloudMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), mat.cloud, puffs);
  for (let i = 0; i < puffs; i++) {
    const r = 0.9 + rand() * 0.9;
    dummy.position.set((rand() - 0.5) * 3.2, (rand() - 0.5) * 0.7, (rand() - 0.5) * 1.6);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(r, r * 0.55, r);
    dummy.updateMatrix();
    cloudMesh.setMatrixAt(i, dummy.matrix);
  }
  group.add(cloudMesh);
  group.position.set(x, y, z);
  group.scale.setScalar(scale);
  scene.add(group);
  clouds.push(group);
  return group;
}
createCloud(-15, 2.5, -9, 1.6);
createCloud(14, 4.5, -13, 1.9);
createCloud(-11, -3.5, 11, 1.3);
createCloud(16, -1.5, 9, 1.5);
createCloud(2, 6, -20, 2.2);
createCloud(-19, 0.5, 4, 1.2);

// ---------- stars & moon ----------
const stars = (() => {
  const count = 900;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    // Random point on a large sphere, kept above the horizon.
    let dir;
    do {
      dir = new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
    } while (dir.lengthSq() > 1 || dir.lengthSq() < 0.01 || dir.y < -0.12);
    dir.normalize().multiplyScalar(90 + rand() * 20);
    positions.set([dir.x, dir.y, dir.z], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xffffff, size: 1.4, sizeAttenuation: true,
    transparent: true, opacity: 0, depthWrite: false,
  }));
  points.visible = false;
  scene.add(points);
  return points;
})();
const moon = new THREE.Mesh(
  new THREE.SphereGeometry(3, 20, 16),
  new THREE.MeshBasicMaterial({ color: 0xf5f0d0, transparent: true, opacity: 0, fog: false }),
);
moon.position.set(-38, 30, -48);
scene.add(moon);

// ---------- day / night ----------
const DAY = {
  sky: new THREE.Color(0x8ecfee), hemiSky: new THREE.Color(0xbfd9ff),
  hemiGround: new THREE.Color(0x6a8f5a), sun: new THREE.Color(0xfff2d9),
  windowColor: new THREE.Color(0xffd98a), windowEmissive: new THREE.Color(0xffb84d),
  cloud: new THREE.Color(0xffffff),
};
const NIGHT = {
  sky: new THREE.Color(0x0b1026), hemiSky: new THREE.Color(0x33406b),
  hemiGround: new THREE.Color(0x1c2a1e), sun: new THREE.Color(0xaec6ff),
  windowColor: new THREE.Color(0xffc966), windowEmissive: new THREE.Color(0xffa63d),
  cloud: new THREE.Color(0x8a94b8),
};
let isNight = false;
let nightFactor = 0; // 0 = day, 1 = night; eased toward the target each frame
function applyDayNight(f, t) {
  scene.background.lerpColors(DAY.sky, NIGHT.sky, f);
  scene.fog.color.copy(scene.background);
  hemi.intensity = THREE.MathUtils.lerp(0.95, 0.28, f);
  hemi.color.lerpColors(DAY.hemiSky, NIGHT.hemiSky, f);
  hemi.groundColor.lerpColors(DAY.hemiGround, NIGHT.hemiGround, f);
  sun.intensity = THREE.MathUtils.lerp(2.3, 0.4, f); // moonlight at night
  sun.color.lerpColors(DAY.sun, NIGHT.sun, f);
  fill.intensity = THREE.MathUtils.lerp(0.45, 0.12, f);
  // Windows glow warmly at night, and the cottage lamp spills onto the grass.
  mat.window.emissiveIntensity = THREE.MathUtils.lerp(0.9, 2.8, f);
  mat.window.color.lerpColors(DAY.windowColor, NIGHT.windowColor, f);
  mat.window.emissive.lerpColors(DAY.windowEmissive, NIGHT.windowEmissive, f);
  cottageLight.intensity = f * 1.6;
  mat.cloud.color.lerpColors(DAY.cloud, NIGHT.cloud, f);
  stars.visible = f > 0.01;
  stars.material.opacity = f * (0.85 + 0.15 * Math.sin(t * 2.3)); // gentle twinkle
  moon.material.opacity = f;
  renderer.toneMappingExposure = THREE.MathUtils.lerp(1.1, 1.0, f);
}
const dayNightButton = document.getElementById('day-night');
dayNightButton.addEventListener('click', () => {
  isNight = !isNight;
  dayNightButton.setAttribute('aria-pressed', String(isNight));
});

// ---------- animation ----------
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  // Ease the day/night blend toward its target (smooth, not a snap).
  const target = isNight ? 1 : 0;
  nightFactor = THREE.MathUtils.clamp(nightFactor + Math.sign(target - nightFactor) * dt * 1.4, 0, 1);
  if (Math.abs(target - nightFactor) < dt * 1.4) nightFactor = target;
  applyDayNight(nightFactor, t);

  // Gentle floating.
  island.position.y = Math.sin(t * 0.5) * 0.18;
  island.rotation.z = Math.sin(t * 0.35) * 0.008;
  island.rotation.x = Math.cos(t * 0.28) * 0.006;

  // Waterfall flow.
  fallTexture.offset.y -= dt * 1.4;
  for (let i = 0; i < droplets.length; i++) {
    const d = droplets[i];
    d.t += dt * 0.55;
    if (d.t > 1) d.t -= 1;
    const v = d.t;
    const outward = 0.3 + (1 - v) * (1 - v) * 1.3;
    dropletDummy.position.copy(rimPoint)
      .addScaledVector(new THREE.Vector3(fallDir.x, 0, fallDir.y), outward)
      .addScaledVector(new THREE.Vector3(-fallDir.y, 0, fallDir.x), d.lateral * (0.7 + 0.3 * v));
    dropletDummy.position.y = -v * 8.4;
    dropletDummy.rotation.set(0, 0, 0);
    dropletDummy.scale.setScalar(1);
    dropletDummy.updateMatrix();
    dropletMesh.setMatrixAt(i, dropletDummy.matrix);
  }
  dropletMesh.instanceMatrix.needsUpdate = true;

  // Chimney smoke rising, expanding and fading.
  for (const puff of smokePuffs) {
    puff.userData.phase = (puff.userData.phase + dt * 0.22) % 1;
    const p = puff.userData.phase;
    puff.position.set(0.85 + p * 0.7, 3.3 + p * 2.2, -0.45 + p * 0.3);
    puff.scale.setScalar(0.6 + p * 1.8);
    puff.material.opacity = 0.75 * (1 - p);
  }

  // Clouds drift slowly.
  for (const cloud of clouds) {
    cloud.position.x += dt * 0.35;
    if (cloud.position.x > 26) cloud.position.x = -26;
  }

  controls.update();
  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
});
