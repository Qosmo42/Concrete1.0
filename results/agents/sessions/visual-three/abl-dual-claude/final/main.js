import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
document.body.appendChild(renderer.domElement);
window.renderer = renderer;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5d6);
scene.fog = new THREE.Fog(0x87b5d6, 30, 70);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(11, 6.5, 13);
camera.lookAt(0, -0.5, 0);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -0.5, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 8;
controls.maxDistance = 25;
controls.minPolarAngle = Math.PI * 0.15;
controls.maxPolarAngle = Math.PI * 0.8;
controls.enablePan = false; // keep the island centred on the target
controls.update();

// Lighting: soft hemisphere + warm directional with shadows
const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x6a8a5a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d0, 2.2);
sun.position.set(8, 14, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -12; sun.shadow.camera.right = 12;
sun.shadow.camera.top = 12; sun.shadow.camera.bottom = -12;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 40;
sun.shadow.bias = -0.0005;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xaaccee, 0.4);
fill.position.set(-6, 4, -8);
scene.add(fill);

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, metalness: 0, ...opts });
const grassMat = mat(0x5da24a);
const dirtMat = mat(0x8a6a4a);
const rockMat = mat(0x8d8d94);
const rockDark = mat(0x6f6f78);
const trunkMat = mat(0x6b4a2f);
const pineMat = mat(0x2e7d46);
const pineDark = mat(0x256b3c);
const wallMat = mat(0xe8dcc0);
const roofMat = mat(0xa84a3a);
const chimneyMat = mat(0x9a8a80);
const waterMat = new THREE.MeshStandardMaterial({ color: 0x6ec6e8, transparent: true, opacity: 0.75, roughness: 0.2, metalness: 0.1, flatShading: true });
const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1, transparent: true, opacity: 0.95 });

function mesh(geo, material, x=0, y=0, z=0, parent=scene) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}

// --- Island ---
const island = new THREE.Group();
scene.add(island);

// Grassy top: flattened cylinder with irregular low-poly edge
const topGeo = new THREE.CylinderGeometry(5.2, 4.6, 0.7, 24, 1);
const pos = topGeo.attributes.position;
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i), z = pos.getZ(i);
  const r = Math.hypot(x, z);
  if (r > 4.5) { // jitter rim vertices for organic edge
    const angle = Math.atan2(z, x);
    const jitter = Math.sin(angle * 7 + 1.3) * 0.18 + Math.sin(angle * 13) * 0.08;
    const nr = r + jitter;
    pos.setX(i, Math.cos(angle) * nr);
    pos.setZ(i, Math.sin(angle) * nr);
  }
}
topGeo.computeVertexNormals();
const top = mesh(topGeo, grassMat, 0, 0, 0, island);
top.receiveShadow = true;

// Dirt rim just below grass
const rim = mesh(new THREE.CylinderGeometry(4.7, 4.2, 0.5, 24, 1), dirtMat, 0, -0.55, 0, island);

// Rocky underside: inverted cone tapering to a point, with displaced facets
const rockGeo = new THREE.ConeGeometry(4.4, 6.5, 20, 5);
const rp = rockGeo.attributes.position;
for (let i = 0; i < rp.count; i++) {
  const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i);
  const angle = Math.atan2(z, x);
  const jitter = Math.sin(angle * 5 + y * 1.2) * 0.22 + Math.sin(angle * 11 + y) * 0.1;
  const r = Math.hypot(x, z);
  if (r > 0.05) {
    const nr = r + jitter * (0.4 + 0.6 * (y + 3.25) / 6.5);
    rp.setX(i, Math.cos(angle) * nr);
    rp.setZ(i, Math.sin(angle) * nr);
  }
}
rockGeo.computeVertexNormals();
const rock = mesh(rockGeo, rockMat, 0, -4.05, 0, island);
rock.rotation.x = Math.PI; // point down (cone apex originally up)

// Small rock outcrops on underside
for (const [x, y, z, s] of [[2.2, -2.2, 1.2, 0.5], [-2.4, -3.0, -0.8, 0.4], [0.8, -4.8, -1.6, 0.35]]) {
  const o = mesh(new THREE.IcosahedronGeometry(s, 0), rockDark, x, y, z, island);
  o.rotation.set(Math.random()*3, Math.random()*3, 0);
}

// --- Pine trees: one InstancedMesh per material (trunk / foliage) ---
const pineInstances = { trunk: [], pine: [], pineDark: [] };
function pine(x, z, scale = 1) {
  const base = new THREE.Vector3(x, 0.35, z);
  const add = (list, geoKey, localPos, localScale) => {
    const m = new THREE.Matrix4().compose(
      base.clone().add(localPos.clone().multiplyScalar(scale)),
      new THREE.Quaternion(), new THREE.Vector3().setScalar(scale).multiply(localScale));
    list.push({ geoKey, matrix: m });
  };
  add(pineInstances.trunk, 'trunk', new THREE.Vector3(0, 0.55, 0), new THREE.Vector3(1, 1, 1));
  add(pineInstances.pine, 'cone1', new THREE.Vector3(0, 1.7, 0), new THREE.Vector3(1.15, 1.6, 1.15));
  add(pineInstances.pineDark, 'cone2', new THREE.Vector3(0, 2.6, 0), new THREE.Vector3(0.9, 1.4, 0.9));
  add(pineInstances.pine, 'cone3', new THREE.Vector3(0, 3.4, 0), new THREE.Vector3(0.6, 1.2, 0.6));
}
pine(-3.2, -1.8, 1.15);
pine(3.4, -2.6, 1.0);
pine(-2.6, 2.8, 0.85);
{
  const unitCyl = new THREE.CylinderGeometry(0.14, 0.22, 1.1, 7);
  const unitCone = new THREE.ConeGeometry(1, 1, 8);
  const build = (list, geo, material) => {
    const im = new THREE.InstancedMesh(geo, material, list.length);
    list.forEach((e, i) => im.setMatrixAt(i, e.matrix));
    im.castShadow = im.receiveShadow = true;
    island.add(im);
  };
  build(pineInstances.trunk, unitCyl, trunkMat);
  build(pineInstances.pine, unitCone, pineMat);
  build(pineInstances.pineDark, unitCone, pineDark);
}

// --- Cottage ---
const cottage = new THREE.Group();
cottage.position.set(2.2, 0.35, 2.2);
cottage.rotation.y = -0.5;
island.add(cottage);
mesh(new THREE.BoxGeometry(2.2, 1.4, 1.8), wallMat, 0, 0.7, 0, cottage);
// Roof: prism via rotated box + gable ends using cone with 4 segments squashed, simpler: two sloped boxes
const roofGeo = new THREE.BoxGeometry(2.6, 0.12, 1.15);
const r1 = mesh(roofGeo, roofMat, 0, 1.75, -0.48, cottage); r1.rotation.x = 0.6;
const r2 = mesh(roofGeo, roofMat, 0, 1.75, 0.48, cottage); r2.rotation.x = -0.6;
// Gable triangles: extruded triangle shape
const triShape = new THREE.Shape();
triShape.moveTo(-1.1, 0); triShape.lineTo(1.1, 0); triShape.lineTo(0, 0.85); triShape.closePath();
const gableGeo2 = new THREE.ExtrudeGeometry(triShape, { depth: 0.08, bevelEnabled: false });
for (const z of [-0.9, 0.82]) {
  // Triangle lies in XY plane, extruded along Z — correct for gable ends at front/back
  mesh(gableGeo2, wallMat, 0, 1.4, z, cottage);
}
// Door and windows
mesh(new THREE.BoxGeometry(0.45, 0.85, 0.06), mat(0x6b4a2f), -0.5, 0.43, 0.92, cottage);
const windowMat = mat(0xffe9a0, { emissive: 0xffcc55, emissiveIntensity: 0.15 });
{
  const windows = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.4, 0.06), windowMat, 2);
  [0.45, 0.85].forEach((wx, i) => windows.setMatrixAt(i, new THREE.Matrix4().makeTranslation(wx, 0.9, 0.92)));
  windows.castShadow = windows.receiveShadow = true;
  cottage.add(windows);
}
const cottageLight = new THREE.PointLight(0xffb84d, 0, 7, 1.6);
cottageLight.position.set(0, 1.1, 1.2);
cottage.add(cottageLight);
// Chimney
mesh(new THREE.BoxGeometry(0.35, 1.1, 0.35), chimneyMat, 0.7, 2.1, -0.3, cottage);
mesh(new THREE.BoxGeometry(0.45, 0.12, 0.45), rockDark, 0.7, 2.7, -0.3, cottage);

// --- Waterfall off the -X edge ---
const fallGroup = new THREE.Group();
fallGroup.position.set(-5.0, 0.2, 0.5);
island.add(fallGroup);
// Scrolling streak texture so the water visibly flows downward
const fallCanvas = document.createElement('canvas'); fallCanvas.width = 128; fallCanvas.height = 256;
const fctx = fallCanvas.getContext('2d');
fctx.fillStyle = '#6ec6e8'; fctx.fillRect(0, 0, 128, 256);
for (let i = 0; i < 40; i++) {
  fctx.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.5})`;
  const x = Math.random() * 128, w = 2 + Math.random() * 5, y = Math.random() * 256, h = 30 + Math.random() * 90;
  fctx.fillRect(x, y, w, h);
}
const fallTex = new THREE.CanvasTexture(fallCanvas);
fallTex.wrapS = fallTex.wrapT = THREE.RepeatWrapping; fallTex.repeat.set(2, 2);
const fallMat = new THREE.MeshStandardMaterial({ map: fallTex, transparent: true, opacity: 0.85, roughness: 0.15, metalness: 0.1, flatShading: true });
const fall = mesh(new THREE.CylinderGeometry(0.45, 0.65, 7.5, 10, 4), fallMat, 0, -3.6, 0, fallGroup);
fall.castShadow = false;
// Falling streaks that drop from the lip to the foam
const streaks = [];
const streakMesh = new THREE.InstancedMesh(
  new THREE.CylinderGeometry(0.03, 0.03, 0.7, 5),
  new THREE.MeshBasicMaterial({ color: 0xeaf8ff, transparent: true, opacity: 0.9 }), 14);
for (let i = 0; i < 14; i++) {
  const a = Math.random() * Math.PI * 2, r = 0.25 + Math.random() * 0.3;
  streaks.push({ x: Math.cos(a) * r, y: 0.2 - Math.random() * 7.2, z: Math.sin(a) * r, speed: 3.5 + Math.random() * 2.5 });
}
fallGroup.add(streakMesh);
// Animated foam at base
const foam = mesh(new THREE.SphereGeometry(0.7, 8, 6), cloudMat, 0, -7.2, 0, fallGroup);
foam.scale.set(1.4, 0.35, 1.4); foam.castShadow = false;
// Small pool lip on island edge
mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.15, 10), waterMat, -4.6, 0.42, 0.5, island).castShadow = false;

// --- Clouds ---
const clouds = [];
function cloud(x, y, z, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  scene.add(g);
  const puffs = [[0,0,0,1.1], [1.2, -0.1, 0.2, 0.8], [-1.2, -0.1, -0.1, 0.85], [0.4, 0.35, -0.3, 0.7], [-0.5, 0.3, 0.3, 0.65]];
  const puffsMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), cloudMat, puffs.length);
  puffs.forEach(([px, py, pz, r], i) => puffsMesh.setMatrixAt(i,
    new THREE.Matrix4().compose(new THREE.Vector3(px, py, pz), new THREE.Quaternion(), new THREE.Vector3(r, r * 0.6, r))));
  g.add(puffsMesh);
  g.userData = { baseY: y, phase: Math.random() * Math.PI * 2, speed: Math.random() * 0.35 };
  clouds.push(g);
  return g;
}
cloud(-9, 4.5, -6, 1.3);
cloud(8, 5.5, -8, 1.1);
cloud(10, 3.5, 5, 0.9);
cloud(-7, 3.0, 7, 0.8);

// --- Stars: a dome of points, faded in at night ---
const starGeo = new THREE.BufferGeometry();
{
  const pts = [];
  for (let i = 0; i < 600; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(60);
    if (v.y < 2) v.y = Math.abs(v.y) + 3; // keep stars above the horizon
    pts.push(v.x, v.y, v.z);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
}
const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, sizeAttenuation: false, transparent: true, opacity: 0, fog: false });
scene.add(new THREE.Points(starGeo, starMat));

// --- Day / Night toggle (smoothly lerped) ---
let isNight = false, nightMix = 0; // 0 = day, 1 = night
document.getElementById('dayNightBtn').addEventListener('click', () => { isNight = !isNight; });
const DAY = { sky: new THREE.Color(0x87b5d6), hemi: 0.9, sun: 2.2, sunColor: new THREE.Color(0xfff2d0), fill: 0.4, windowGlow: 0.15, cottageLight: 0, stars: 0, cloud: 0.95 };
const NIGHT = { sky: new THREE.Color(0x0b1026), hemi: 0.25, sun: 0.35, sunColor: new THREE.Color(0x9db8ff), fill: 0.12, windowGlow: 2.2, cottageLight: 14, stars: 1, cloud: 0.75 };
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
function applyDayNight(m) {
  scene.background.lerpColors(DAY.sky, NIGHT.sky, m);
  scene.fog.color.copy(scene.background);
  hemi.intensity = THREE.MathUtils.lerp(DAY.hemi, NIGHT.hemi, m);
  sun.intensity = THREE.MathUtils.lerp(DAY.sun, NIGHT.sun, m);
  sun.color.lerpColors(DAY.sunColor, NIGHT.sunColor, m);
  fill.intensity = THREE.MathUtils.lerp(DAY.fill, NIGHT.fill, m);
  windowMat.emissiveIntensity = THREE.MathUtils.lerp(DAY.windowGlow, NIGHT.windowGlow, m);
  cottageLight.intensity = THREE.MathUtils.lerp(DAY.cottageLight, NIGHT.cottageLight, m);
  starMat.opacity = THREE.MathUtils.lerp(DAY.stars, NIGHT.stars, m);
  cloudMat.opacity = THREE.MathUtils.lerp(DAY.cloud, NIGHT.cloud, m);
  cloudMat.color.lerpColors(_c1.set(0xffffff), _c2.set(0x8a94b8), m);
}

// Gentle idle animation: island bob, waterfall flow, cloud drift
const clock = new THREE.Clock();
let prevT = 0;
function animate() {
  requestAnimationFrame(animate);
  const t = clock.getElapsedTime();
  const dt = Math.min(t - prevT, 0.05); prevT = t;
  // Island bobs gently (trees, cottage and waterfall ride along in the group)
  island.position.y = Math.sin(t * 0.55) * 0.14;
  island.rotation.z = Math.sin(t * 0.4) * 0.012;
  island.rotation.x = Math.cos(t * 0.33) * 0.01;
  // Waterfall flows: scroll texture, drop streaks, pulse foam
  fallTex.offset.y -= dt * 1.6;
  fallMat.opacity = 0.8 + Math.sin(t * 3) * 0.08;
  const _m4 = new THREE.Matrix4();
  streaks.forEach((st, i) => {
    st.y -= st.speed * dt;
    if (st.y < -7.1) st.y = 0.2;
    streakMesh.setMatrixAt(i, _m4.makeTranslation(st.x, st.y, st.z));
  });
  streakMesh.instanceMatrix.needsUpdate = true;
  foam.scale.set(1.4 + Math.sin(t * 2.5) * 0.15, 0.35, 1.4 + Math.cos(t * 2.2) * 0.15);
  // Clouds drift slowly, wrapping around, with a gentle bob
  for (const c of clouds) {
    c.position.x += dt * (0.25 + (c.userData.speed || 0));
    if (c.position.x > 18) c.position.x = -18;
    c.position.y = c.userData.baseY + Math.sin(t * 0.25 + c.userData.phase) * 0.15;
  }
  // Smooth day <-> night transition
  nightMix += ((isNight ? 1 : 0) - nightMix) * Math.min(1, dt * 2.2);
  if (Math.abs((isNight ? 1 : 0) - nightMix) < 0.001) nightMix = isNight ? 1 : 0;
  applyDayNight(nightMix);
  controls.update();
  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
