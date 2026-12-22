import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ---------- Seeded RNG (stable layout) ----------
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(42);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

// ---------- Renderer / Scene / Camera ----------
const container = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);
window.renderer = renderer;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe8f2, 30, 85);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(8.5, 5.5, 10.5);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -1.2, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false; // keep the island centred, always in view
controls.minDistance = 10;
controls.maxDistance = 20;
controls.minPolarAngle = 0.25;
controls.maxPolarAngle = 1.65;
controls.update();

// ---------- Sky dome (gradient) ----------
const skyGeo = new THREE.SphereGeometry(90, 24, 12);
const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x5aa9e0) },
      horizonColor: { value: new THREE.Color(0xd9eef7) },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPosition = wp.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition).y;
        float t = smoothstep(-0.05, 0.45, h);
        gl_FragColor = vec4(mix(horizonColor, topColor, t), 1.0);
      }`,
  });
scene.add(new THREE.Mesh(skyGeo, skyMat));

// ---------- Lighting (soft, with shadows) ----------
const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x6b7a4a, 0.9);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff2d8, 2.2);
sun.position.set(8, 14, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -9;
sun.shadow.camera.right = 9;
sun.shadow.camera.top = 9;
sun.shadow.camera.bottom = -9;
sun.shadow.camera.near = 2;
sun.shadow.camera.far = 40;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun);

const fill = new THREE.DirectionalLight(0xaaccee, 0.5);
fill.position.set(-8, 4, -6);
scene.add(fill);

// ---------- Shared materials ----------
const matTrunk = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, flatShading: true, roughness: 1 });
const matPineDark = new THREE.MeshStandardMaterial({ color: 0x2f6b3a, flatShading: true, roughness: 1 });
const matPineMid = new THREE.MeshStandardMaterial({ color: 0x357a42, flatShading: true, roughness: 1 });
const matPineLight = new THREE.MeshStandardMaterial({ color: 0x3f8a4c, flatShading: true, roughness: 1 });
const matRockGray = new THREE.MeshStandardMaterial({ color: 0x8d8d8d, flatShading: true, roughness: 1 });
const matDirt = new THREE.MeshStandardMaterial({ color: 0x7d5a3e, flatShading: true, roughness: 1 });
const matCloud = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1 });

// ---------- Island group (bobs gently) ----------
const island = new THREE.Group();
scene.add(island);

// Grassy top: patchy low-poly disc (per-face green variation)
{
  const geo = new THREE.CircleGeometry(5.5, 24);
  geo.rotateX(-Math.PI / 2);
  const nonIndexed = geo.toNonIndexed();
  const pos = nonIndexed.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    c.setHSL(0.29 + rand() * 0.04, 0.55, 0.36 + rand() * 0.13);
    for (let j = 0; j < 3; j++) {
      colors[(i + j) * 3] = c.r;
      colors[(i + j) * 3 + 1] = c.g;
      colors[(i + j) * 3 + 2] = c.b;
    }
  }
  nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const grass = new THREE.Mesh(
    nonIndexed,
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 })
  );
  grass.position.y = 0.02;
  grass.receiveShadow = true;
  island.add(grass);
}

// Dirt rim / underside of the top slab
{
  const geo = new THREE.CylinderGeometry(5.5, 5.2, 0.7, 28, 1);
  const mesh = new THREE.Mesh(geo, matDirt); // single material: one draw call
  mesh.position.y = -0.35;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  island.add(mesh);
}

// Rocky underside tapering to a point (displaced, faceted cone)
{
  const H = 6.0;
  const geo = new THREE.ConeGeometry(5.2, H, 28, 5);
  geo.rotateX(Math.PI); // apex down, base up
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const radial = Math.hypot(x, z);
    if (radial < 0.01) continue; // keep the apex a point
    const t = (y + H / 2) / H; // 0 = apex, 1 = base
    const angle = Math.atan2(z, x);
    const bulge = 1
      + 0.10 * Math.sin(angle * 3 + t * 4) * (1 - t)
      + 0.06 * Math.sin(angle * 7 - t * 6) * (1 - t)
      + (rand() - 0.5) * 0.12 * (1 - t * 0.6);
    pos.setX(i, x * bulge);
    pos.setZ(i, z * bulge);
    pos.setY(i, y + (rand() - 0.5) * 0.15 * (1 - t));
  }
  geo.computeVertexNormals();
  const nonIndexed = geo.toNonIndexed();
  const p = nonIndexed.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const palette = [0x8a6f5c, 0x7a6250, 0x9c8570, 0x6b5a4e, 0x85705e].map((h) => new THREE.Color(h));
  for (let i = 0; i < p.count; i += 3) {
    const c = pick(palette).clone();
    const jitter = 0.92 + rand() * 0.16;
    c.multiplyScalar(jitter);
    for (let j = 0; j < 3; j++) {
      colors[(i + j) * 3] = c.r;
      colors[(i + j) * 3 + 1] = c.g;
      colors[(i + j) * 3 + 2] = c.b;
    }
  }
  nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const rock = new THREE.Mesh(
    nonIndexed,
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 })
  );
  rock.position.y = -0.7 - H / 2; // base meets the dirt slab, apex at -6.7
  rock.castShadow = true;
  rock.receiveShadow = true;
  island.add(rock);
}

// ---------- Pine trees (exactly three) ----------
function createPine() {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.9, 6), matTrunk);
  trunk.position.y = 0.45;
  trunk.castShadow = true;
  tree.add(trunk);
  const layers = [
    { r: 1.1, h: 1.4, y: 1.3, mat: matPineDark },
    { r: 0.85, h: 1.3, y: 2.1, mat: matPineMid },
    { r: 0.6, h: 1.2, y: 2.85, mat: matPineLight },
  ];
  for (const layer of layers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(layer.r, layer.h, 8), layer.mat);
    cone.position.y = layer.y;
    cone.castShadow = true;
    tree.add(cone);
  }
  return tree;
}
const treeSpots = [
  { x: -3.6, z: -1.6, scale: 1.3 },
  { x: 3.2, z: -3.0, scale: 1.1 },
  { x: 2.8, z: 3.2, scale: 0.9 },
];
for (const spot of treeSpots) {
  const tree = createPine();
  tree.position.set(spot.x, 0, spot.z);
  tree.scale.setScalar(spot.scale);
  tree.rotation.y = rand() * Math.PI * 2;
  island.add(tree);
}

// ---------- Cottage with chimney ----------
let windowGlassMat;
let cottageLight;
const smokeParticles = [];
{
  const cottage = new THREE.Group();

  const foundation = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.25, 2.0), matRockGray);
  foundation.position.y = 0.125;
  foundation.castShadow = true;
  foundation.receiveShadow = true;
  cottage.add(foundation);

  const walls = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 1.3, 1.8),
    new THREE.MeshStandardMaterial({ color: 0xeadfc9, flatShading: true, roughness: 1 })
  );
  walls.position.y = 0.25 + 0.65;
  walls.castShadow = true;
  walls.receiveShadow = true;
  cottage.add(walls);

  // Triangular-prism roof (ridge along X), built from triangles
  {
    const A = [-1.35, 1.55, -1.15], B = [1.35, 1.55, -1.15], C = [1.35, 1.55, 1.15];
    const D = [-1.35, 1.55, 1.15], E = [-1.35, 2.6, 0], F = [1.35, 2.6, 0];
    const tris = [A, B, F, A, F, E, D, C, F, D, F, E, A, D, E, B, F, C];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tris.flat()), 3));
    geo.computeVertexNormals();
    const roof = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: 0xb0523f, flatShading: true, roughness: 1, side: THREE.DoubleSide })
    );
    roof.castShadow = true;
    cottage.add(roof);
  }

  // Chimney + cap
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 1.0, 0.38),
    new THREE.MeshStandardMaterial({ color: 0x9a6a5a, flatShading: true, roughness: 1 })
  );
  chimney.position.set(0.75, 2.35, -0.45);
  chimney.castShadow = true;
  cottage.add(chimney);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), matRockGray);
  cap.position.set(0.75, 2.9, -0.45);
  cap.castShadow = true;
  cottage.add(cap);

  // Door + knob
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.95, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x6e4a2e, flatShading: true, roughness: 1 })
  );
  door.position.set(0, 0.725, 0.92);
  cottage.add(door);
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xd9b45b, flatShading: true, roughness: 0.4, metalness: 0.6 })
  );
  knob.position.set(0.18, 0.72, 0.98);
  cottage.add(knob);

  // Windows (front pair + one on the side), warmly lit
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xf2ead8, flatShading: true, roughness: 1 });
  windowGlassMat = new THREE.MeshStandardMaterial({
    color: 0x3a2f22, emissive: 0xffca6a, emissiveIntensity: 0.35, flatShading: true, roughness: 0.6,
  });
  function addWindow(x, y, z, rotY) {
    const g = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.04), frameMat);
    g.add(frame);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.06), windowGlassMat);
    glass.position.z = 0.02;
    g.add(glass);
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    cottage.add(g);
  }
  addWindow(-0.7, 1.15, 0.92, 0);
  addWindow(0.7, 1.15, 0.92, 0);
  addWindow(1.12, 1.15, 0, Math.PI / 2);

  // Warm light spilling from the cottage at night
  cottageLight = new THREE.PointLight(0xffb85c, 0, 7, 2);
  cottageLight.position.set(0, 1.3, 1.3);
  cottage.add(cottageLight);

  // Step in front of the door
  const step = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.4), matRockGray);
  step.position.set(0, 0.06, 1.15);
  step.receiveShadow = true;
  cottage.add(step);

  // Chimney smoke (animated in the render loop)
  const smokeGeo = new THREE.IcosahedronGeometry(0.16, 0);
  for (let i = 0; i < 7; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, flatShading: true, roughness: 1, transparent: true, opacity: 0.7,
    });
    const puff = new THREE.Mesh(smokeGeo, mat);
    puff.position.set(0.75, 2.96, -0.45);
    puff.userData = { age: (i / 7) * 2.4, life: 2.4, seed: rand() * Math.PI * 2 };
    cottage.add(puff);
    smokeParticles.push(puff);
  }

  cottage.position.set(-1.7, 0, 0.7);
  cottage.rotation.y = 0.45;
  island.add(cottage);
}

// ---------- Waterfall off the +X edge ----------
const waterfallTheta = 0.35; // ~20 deg from +X toward +Z
const waterfallDir = new THREE.Vector2(Math.cos(waterfallTheta), Math.sin(waterfallTheta));
let waterfallTexture;
let foamInst;
const foamBasePositions = [];
{
  // Streaky canvas texture, scrolled in the render loop
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 256);
  for (let i = 0; i < 46; i++) {
    const x = rand() * 128;
    const w = 2 + rand() * 5;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.5, 'rgba(190,230,250,0.75)');
    grad.addColorStop(1, 'rgba(255,255,255,0.95)');
    ctx.fillStyle = grad;
    ctx.globalAlpha = 0.35 + rand() * 0.55;
    ctx.fillRect(x, -10, w, 276);
  }
  waterfallTexture = new THREE.CanvasTexture(canvas);
  waterfallTexture.wrapS = THREE.RepeatWrapping;
  waterfallTexture.wrapT = THREE.RepeatWrapping;

  const fallMat = new THREE.MeshBasicMaterial({
    map: waterfallTexture, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false,
  });
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 4.6), fallMat);
  fall.position.set(waterfallDir.x * 5.35, -2.15, waterfallDir.y * 5.35);
  fall.rotation.y = Math.PI / 2 - waterfallTheta;
  island.add(fall);

  // Inner, fainter sheet for depth
  const inner = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 4.4),
    new THREE.MeshBasicMaterial({ map: waterfallTexture, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false })
  );
  inner.position.set(waterfallDir.x * 5.22, -2.1, waterfallDir.y * 5.22);
  inner.rotation.y = Math.PI / 2 - waterfallTheta;
  island.add(inner);

  // Pool on the grass + stream leading to the edge
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x4aa8d8, flatShading: true, roughness: 0.3, metalness: 0.1 });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(0.9, 16), waterMat);
  pool.geometry.rotateX(-Math.PI / 2);
  pool.position.set(waterfallDir.x * 4.9, 0.04, waterfallDir.y * 4.9);
  pool.receiveShadow = true;
  island.add(pool);

  const streamGeo = new THREE.PlaneGeometry(2.2, 0.7);
  streamGeo.rotateX(-Math.PI / 2);
  const stream = new THREE.Mesh(streamGeo, waterMat);
  stream.position.set(waterfallDir.x * 3.9, 0.035, waterfallDir.y * 3.9);
  stream.rotation.y = -waterfallTheta;
  stream.receiveShadow = true;
  island.add(stream);

  // Rock lip where the water pours over
  const lip = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), matRockGray);
  lip.position.set(waterfallDir.x * 5.2, 0.15, waterfallDir.y * 5.2);
  lip.rotation.set(rand() * 3, rand() * 3, rand() * 3);
  lip.castShadow = true;
  island.add(lip);

  // Foam at the foot of the fall (one InstancedMesh: one draw call)
  const foamGeo = new THREE.IcosahedronGeometry(0.18, 0);
  const foamMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1 });
  foamInst = new THREE.InstancedMesh(foamGeo, foamMat, 5);
  const foamDummy = new THREE.Object3D();
  for (let i = 0; i < 5; i++) {
    const base = new THREE.Vector3(
      waterfallDir.x * 5.35 + (rand() - 0.5) * 0.9,
      -4.45 + (rand() - 0.5) * 0.15,
      waterfallDir.y * 5.35 + (rand() - 0.5) * 0.9
    );
    foamBasePositions.push(base);
    foamDummy.position.copy(base);
    foamDummy.rotation.set(0, rand() * Math.PI, 0);
    foamDummy.scale.setScalar(1);
    foamDummy.updateMatrix();
    foamInst.setMatrixAt(i, foamDummy.matrix);
  }
  foamInst.instanceMatrix.needsUpdate = true;
  island.add(foamInst);
}

// ---------- Scatter: grass tufts, rocks, flowers (instanced: 4 draw calls) ----------
{
  const tuftMat = new THREE.MeshStandardMaterial({ color: 0x3d7d33, flatShading: true, roughness: 1 });
  const tuftGeo = new THREE.ConeGeometry(0.12, 0.4, 5);
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const stemGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.3, 5);
  const headGeo = new THREE.IcosahedronGeometry(0.08, 0);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x3d7d33, flatShading: true, roughness: 1 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.8 });
  const flowerColors = [0xe85d75, 0xffd166, 0xb388eb, 0xffffff];

  function clearOf(x, z) {
    if (Math.hypot(x - (-1.7), z - 0.7) < 2.2) return false; // cottage
    for (const t of treeSpots) if (Math.hypot(x - t.x, z - t.z) < 1.1) return false;
    const r = Math.hypot(x, z);
    if (r > 3.4) {
      const ang = Math.atan2(z, x);
      let diff = Math.abs(ang - waterfallTheta);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff < 0.35) return false; // waterfall stream / pool
    }
    return true;
  }

  const tufts = [], rocks = [], flowers = [];
  for (let i = 0; i < 25; i++) {
    const a = rand() * Math.PI * 2;
    const r = 1.2 + rand() * 3.4;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!clearOf(x, z)) continue;
    tufts.push({ x, z, rx: (rand() - 0.5) * 0.3, ry: rand() * Math.PI, rz: (rand() - 0.5) * 0.3 });
  }
  for (let i = 0; i < 5; i++) {
    const a = rand() * Math.PI * 2;
    const r = 2.0 + rand() * 2.4;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!clearOf(x, z)) continue;
    rocks.push({ x, z, scale: 0.25 + rand() * 0.2, rx: rand() * 3, ry: rand() * 3, rz: rand() * 3 });
  }
  for (let i = 0; i < 10; i++) {
    const a = rand() * Math.PI * 2;
    const r = 1.2 + rand() * 3.2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!clearOf(x, z)) continue;
    flowers.push({ x, z, color: pick(flowerColors) });
  }

  const dummy = new THREE.Object3D();
  if (tufts.length) {
    const inst = new THREE.InstancedMesh(tuftGeo, tuftMat, tufts.length);
    tufts.forEach((t, i) => {
      dummy.position.set(t.x, 0.18, t.z);
      dummy.rotation.set(t.rx, t.ry, t.rz);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.castShadow = true;
    inst.instanceMatrix.needsUpdate = true;
    island.add(inst);
  }
  if (rocks.length) {
    const inst = new THREE.InstancedMesh(rockGeo, matRockGray, rocks.length);
    rocks.forEach((r, i) => {
      dummy.position.set(r.x, 0.1, r.z);
      dummy.rotation.set(r.rx, r.ry, r.rz);
      dummy.scale.set(r.scale, r.scale * 0.6, r.scale);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.instanceMatrix.needsUpdate = true;
    island.add(inst);
  }
  if (flowers.length) {
    const stems = new THREE.InstancedMesh(stemGeo, stemMat, flowers.length);
    const heads = new THREE.InstancedMesh(headGeo, headMat, flowers.length);
    flowers.forEach((f, i) => {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.position.set(f.x, 0.15, f.z);
      dummy.updateMatrix();
      stems.setMatrixAt(i, dummy.matrix);
      dummy.position.set(f.x, 0.34, f.z);
      dummy.updateMatrix();
      heads.setMatrixAt(i, dummy.matrix);
      heads.setColorAt(i, new THREE.Color(f.color));
    });
    stems.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
    island.add(stems, heads);
  }
}

// ---------- Clouds (drift slowly) ----------
const clouds = [];
function createCloud() {
  const cloud = new THREE.Group();
  const puffs = 4 + Math.floor(rand() * 3);
  // One InstancedMesh per cloud: one draw call instead of one per puff
  const inst = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), matCloud, puffs);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < puffs; i++) {
    const r = 0.8 + rand() * 0.9;
    dummy.position.set((rand() - 0.5) * 3.2, (rand() - 0.5) * 0.7, (rand() - 0.5) * 1.6);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(r, r * 0.55, r);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  cloud.add(inst);
  return cloud;
}
const cloudSpots = [
  { x: -14, y: 5, z: -8, scale: 1.6, speed: 0.35 },
  { x: 12, y: 6, z: -12, scale: 1.9, speed: 0.25 },
  { x: -10, y: 4, z: 10, scale: 1.3, speed: 0.45 },
  { x: 15, y: 4.5, z: 8, scale: 1.4, speed: 0.3 },
  { x: 0, y: 7.5, z: -18, scale: 2.2, speed: 0.2 },
];
for (const spot of cloudSpots) {
  const cloud = createCloud();
  cloud.position.set(spot.x, spot.y, spot.z);
  cloud.scale.setScalar(spot.scale);
  cloud.userData = { speed: spot.speed, baseY: spot.y, phase: rand() * Math.PI * 2 };
  scene.add(cloud);
  clouds.push(cloud);
}

// ---------- Stars and moon (night only) ----------
const starPositions = [];
while (starPositions.length < 600 * 3) {
  const v = new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
  if (v.lengthSq() > 1 || v.lengthSq() < 0.01) continue;
  v.normalize();
  if (v.y < 0.05) continue; // keep stars above the horizon
  v.multiplyScalar(85);
  starPositions.push(v.x, v.y, v.z);
}
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(starPositions), 3));
const starsMat = new THREE.PointsMaterial({
  color: 0xffffff, size: 1.6, sizeAttenuation: false,
  transparent: true, opacity: 0, depthWrite: false, fog: false,
});
scene.add(new THREE.Points(starGeo, starsMat));

const moonMat = new THREE.MeshBasicMaterial({ color: 0xf5eeda, transparent: true, opacity: 0, fog: false });
const moon = new THREE.Mesh(new THREE.SphereGeometry(2.2, 16, 12), moonMat);
moon.position.set(-35, 28, -55);
scene.add(moon);

// ---------- Day / Night ----------
const DAY_PALETTE = {
  skyTop: new THREE.Color(0x5aa9e0),
  skyHorizon: new THREE.Color(0xd9eef7),
  fog: new THREE.Color(0xcfe8f2),
  hemiSky: new THREE.Color(0xbfe3ff),
  hemiGround: new THREE.Color(0x6b7a4a),
  sun: new THREE.Color(0xfff2d8),
  cloud: new THREE.Color(0xffffff),
};
const NIGHT_PALETTE = {
  skyTop: new THREE.Color(0x0b1e3a),
  skyHorizon: new THREE.Color(0x243b5e),
  fog: new THREE.Color(0x16283f),
  hemiSky: new THREE.Color(0x33486e),
  hemiGround: new THREE.Color(0x1a2430),
  sun: new THREE.Color(0x9db8e8),
  cloud: new THREE.Color(0x7d93b5),
};
let isNight = false;
let nightAmount = 0; // 0 = day, 1 = night; eased toward the target each frame
function applyDayNight(t, elapsed = 0) {
  skyMat.uniforms.topColor.value.lerpColors(DAY_PALETTE.skyTop, NIGHT_PALETTE.skyTop, t);
  skyMat.uniforms.horizonColor.value.lerpColors(DAY_PALETTE.skyHorizon, NIGHT_PALETTE.skyHorizon, t);
  scene.fog.color.lerpColors(DAY_PALETTE.fog, NIGHT_PALETTE.fog, t);
  hemi.color.lerpColors(DAY_PALETTE.hemiSky, NIGHT_PALETTE.hemiSky, t);
  hemi.groundColor.lerpColors(DAY_PALETTE.hemiGround, NIGHT_PALETTE.hemiGround, t);
  hemi.intensity = THREE.MathUtils.lerp(0.9, 0.35, t);
  sun.color.lerpColors(DAY_PALETTE.sun, NIGHT_PALETTE.sun, t);
  sun.intensity = THREE.MathUtils.lerp(2.2, 0.55, t);
  fill.intensity = THREE.MathUtils.lerp(0.5, 0.15, t);
  matCloud.color.lerpColors(DAY_PALETTE.cloud, NIGHT_PALETTE.cloud, t);
  if (windowGlassMat) windowGlassMat.emissiveIntensity = THREE.MathUtils.lerp(0.35, 2.4, t);
  if (cottageLight) cottageLight.intensity = t * 1.6;
  starsMat.opacity = t * (0.85 + 0.15 * Math.sin(elapsed * 1.7));
  moonMat.opacity = t;
}
const dayNightButton = document.getElementById('day-night-btn');
if (dayNightButton) {
  dayNightButton.addEventListener('click', () => {
    isNight = !isNight;
    dayNightButton.setAttribute('aria-pressed', String(isNight));
  });
}
applyDayNight(0);

// ---------- Resize ----------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

// ---------- Animation ----------
const foamDummy = new THREE.Object3D();
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  // Day / Night transition (smooth, ~1.4s)
  const targetNight = isNight ? 1 : 0;
  if (nightAmount !== targetNight) {
    const step = dt / 1.4;
    nightAmount = nightAmount < targetNight
      ? Math.min(targetNight, nightAmount + step)
      : Math.max(targetNight, nightAmount - step);
  }
  applyDayNight(nightAmount, elapsed);

  // Gentle floating motion
  island.position.y = Math.sin(elapsed * 0.6) * 0.12;
  island.rotation.z = Math.sin(elapsed * 0.45) * 0.012;
  island.rotation.x = Math.cos(elapsed * 0.38) * 0.01;

  // Waterfall flow
  if (waterfallTexture) waterfallTexture.offset.y += dt * 1.4;
  if (foamInst) {
    foamBasePositions.forEach((base, i) => {
      foamDummy.position.set(base.x, -4.45 + 0.05 * Math.sin(elapsed * 5 + i * 2.1), base.z);
      foamDummy.rotation.set(0, elapsed * 0.5 + i, 0);
      foamDummy.scale.setScalar(1 + 0.3 * Math.sin(elapsed * 6 + i * 1.3));
      foamDummy.updateMatrix();
      foamInst.setMatrixAt(i, foamDummy.matrix);
    });
    foamInst.instanceMatrix.needsUpdate = true;
  }

  // Chimney smoke
  for (const puff of smokeParticles) {
    puff.userData.age += dt;
    if (puff.userData.age > puff.userData.life) puff.userData.age = 0;
    const t = puff.userData.age / puff.userData.life;
    puff.position.set(
      0.75 + Math.sin(t * 5 + puff.userData.seed) * 0.15 + t * 0.4,
      2.96 + t * 1.6,
      -0.45 + t * 0.15
    );
    puff.scale.setScalar(0.6 + t * 2.2);
    puff.material.opacity = 0.7 * (1 - t);
  }

  // Drifting clouds
  for (const cloud of clouds) {
    cloud.position.x += cloud.userData.speed * dt;
    if (cloud.position.x > 24) cloud.position.x = -24;
    cloud.position.y = cloud.userData.baseY + Math.sin(elapsed * 0.3 + cloud.userData.phase) * 0.2;
  }

  controls.update();
  renderer.render(scene, camera);
}
animate();
