import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
window.renderer = renderer;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd8f5);
scene.fog = new THREE.Fog(0x9fd8f5, 30, 70);

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 200);
camera.position.set(11, 6.5, 13);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -1.2, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false; // keep the island centred / in view
controls.minDistance = 8;
controls.maxDistance = 22;
controls.minPolarAngle = Math.PI * 0.2;
controls.maxPolarAngle = Math.PI * 0.65;
controls.update();

const hemi = new THREE.HemisphereLight(0xcfeaff, 0x6a8f5a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d0, 2.2);
sun.position.set(10, 16, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -12; sun.shadow.camera.right = 12;
sun.shadow.camera.top = 12; sun.shadow.camera.bottom = -12;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 50;
sun.shadow.bias = -0.0005;
sun.shadow.radius = 4;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xbddfff, 0.4);
fill.position.set(-8, 4, -6);
scene.add(fill);

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, metalness: 0, ...opts });
function mesh(geo, material, x=0, y=0, z=0, parent=scene) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}

const island = new THREE.Group();
scene.add(island);

// Grassy top: slightly domed disc + rim
const top = mesh(new THREE.CylinderGeometry(5.2, 4.6, 1.0, 12), mat(0x5dbb4a), 0, 0, 0, island);
top.geometry.computeVertexNormals();
// Dirt rim under grass
mesh(new THREE.CylinderGeometry(4.6, 4.2, 0.7, 12), mat(0x8a5a33), 0, -0.8, 0, island);
// Rocky underside tapering to a point: stacked inverted cones
const rockMat = mat(0x8d8d94), rockDark = mat(0x6f6f78), rockLight = mat(0xa3a3ab);
mesh(new THREE.ConeGeometry(4.2, 2.2, 10), rockMat, 0, -2.2, 0, island).rotation.x = Math.PI;
mesh(new THREE.ConeGeometry(3.1, 2.2, 9), rockDark, 0, -4.0, 0, island).rotation.x = Math.PI;
mesh(new THREE.ConeGeometry(2.0, 2.2, 8), rockLight, 0, -5.8, 0, island).rotation.x = Math.PI;
mesh(new THREE.ConeGeometry(1.0, 2.0, 7), rockDark, 0, -7.6, 0, island).rotation.x = Math.PI;
// Small rock outcrops (one InstancedMesh = 1 draw call)
{
  const inst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), rockLight, 3);
  [[-3.5, -1.2, 2.2, 0.5], [3.2, -1.0, -2.5, 0.4], [0.5, -1.4, 4.0, 0.35]].forEach(([x, y, z, s], i) =>
    inst.setMatrixAt(i, new THREE.Matrix4().makeScale(s, s, s).setPosition(x, y, z)));
  inst.castShadow = inst.receiveShadow = true; island.add(inst);
}
// Grass tufts (one InstancedMesh = 1 draw call)
{
  const inst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.12, 0.45, 5), mat(0x3f9e35), 14);
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2, r = 1.2 + Math.random() * 3.4;
    inst.setMatrixAt(i, new THREE.Matrix4().setPosition(Math.cos(a) * r, 0.7, Math.sin(a) * r));
  }
  inst.castShadow = inst.receiveShadow = true; island.add(inst);
}
// Flowers (one InstancedMesh = 1 draw call)
{
  const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 6, 5), mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.2 }), 3);
  [[1.8, 2.6], [-2.2, 1.4], [-1.2, -3.0]].forEach(([x, z], i) =>
    inst.setMatrixAt(i, new THREE.Matrix4().setPosition(x, 0.65, z)));
  inst.receiveShadow = true; island.add(inst);
}

// Pine tree
function pine(x, z, s = 1) {
  const g = new THREE.Group(); g.position.set(x, 0.5, z); g.scale.setScalar(s); island.add(g);
  mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.0, 7), mat(0x7a4a26), 0, 0.5, 0, g);
  const greens = [0x2e8b3a, 0x359e42, 0x3fb04d];
  [[0.95, 1.5, 1.35], [0.75, 2.2, 2.25], [0.5, 2.9, 3.1]].forEach(([r, h, y], i) =>
    mesh(new THREE.ConeGeometry(r, h, 8), mat(greens[i]), 0, y, 0, g));
  return g;
}
pine(-3.2, -1.8, 1.15);
pine(3.4, 1.6, 0.95);
pine(-1.6, 3.2, 0.8);

// Cottage
const cottage = new THREE.Group(); cottage.position.set(1.2, 0.5, -1.6); cottage.rotation.y = -0.35; island.add(cottage);
mesh(new THREE.BoxGeometry(2.2, 1.4, 1.8), mat(0xf2e3c2), 0, 0.7, 0, cottage);
// Roof: 4-sided cone squashed into a prism-like gable
const roof = mesh(new THREE.ConeGeometry(1.9, 1.1, 4), mat(0xb84a3a), 0, 1.95, 0, cottage);
roof.rotation.y = Math.PI / 4; roof.scale.set(1.25, 1, 0.95);
// Chimney
mesh(new THREE.BoxGeometry(0.4, 1.1, 0.4), mat(0x9a6a55), 0.7, 2.3, -0.4, cottage);
// Door & windows
const door = mesh(new THREE.BoxGeometry(0.5, 0.9, 0.06), mat(0x6b3f22), 0, 0.45, 0.92, cottage);
door.castShadow = false;
const winMat = mat(0xffe9a8, { emissive: 0xffc94d, emissiveIntensity: 0.15 });
// Warm interior light: only noticeable at night
const lamp = new THREE.PointLight(0xffb347, 0, 6, 1.8);
lamp.position.set(0, 1.0, 0.6); cottage.add(lamp);
mesh(new THREE.BoxGeometry(0.45, 0.45, 0.06), winMat, -0.65, 0.85, 0.92, cottage).castShadow = false;
mesh(new THREE.BoxGeometry(0.45, 0.45, 0.06), winMat, 0.65, 0.85, 0.92, cottage).castShadow = false;
// Smoke puffs from chimney
const smokeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, roughness: 1 });
const smokes = [];
for (let i = 0; i < 4; i++) {
  const s = new THREE.Mesh(new THREE.SphereGeometry(0.22 + i * 0.06, 8, 6), smokeMat.clone());
  s.position.set(0.7, 2.9 + i * 0.45, -0.4); s.castShadow = false; cottage.add(s); smokes.push(s);
}

// Waterfall: canvas streak texture, scrolling
const c = document.createElement('canvas'); c.width = 64; c.height = 128;
const ctx = c.getContext('2d');
ctx.fillStyle = '#7ec8f7'; ctx.fillRect(0, 0, 64, 128);
for (let i = 0; i < 40; i++) {
  ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.7)' : 'rgba(40,120,200,0.5)';
  ctx.fillRect(Math.random() * 60, Math.random() * 128, 2 + Math.random() * 3, 12 + Math.random() * 30);
}
const waterTex = new THREE.CanvasTexture(c);
waterTex.wrapS = waterTex.wrapT = THREE.RepeatWrapping; waterTex.repeat.set(1, 3);
const fall = new THREE.Mesh(
  new THREE.PlaneGeometry(1.3, 9.5),
  new THREE.MeshStandardMaterial({ map: waterTex, transparent: true, opacity: 0.85, side: THREE.DoubleSide, roughness: 0.2, depthWrite: false })
);
fall.position.set(5.0, -4.2, 1.2); fall.rotation.y = -Math.PI / 2 + 0.15;
island.add(fall);
// Source pool on top edge
mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.15, 10), mat(0x4db2e8), 4.6, 0.55, 1.2, island);
// Foam at base
const foam = mesh(new THREE.SphereGeometry(0.55, 8, 6), mat(0xffffff), 5.0, -8.9, 1.2, island);
foam.scale.set(1.4, 0.35, 1.4); foam.castShadow = false;

// Clouds: flattened sphere clusters
const clouds = [];
function cloud(x, y, z, s = 1) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); scene.add(g);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1, transparent: true, opacity: 0.95 });
  // All puffs in one InstancedMesh = 1 draw call per cloud
  const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), m, 4);
  [[0, 0, 0, 1.1], [1.1, -0.15, 0.2, 0.8], [-1.1, -0.1, -0.1, 0.85], [0.4, 0.35, -0.2, 0.7]].forEach(([cx, cy, cz, r], i) =>
    inst.setMatrixAt(i, new THREE.Matrix4().makeScale(r, r * 0.55, r).setPosition(cx, cy, cz)));
  g.add(inst);
  clouds.push(g); return g;
}
cloud(-9, 3.5, -5, 1.3); cloud(8, 5, -7, 1.1); cloud(-6, 1.5, 7, 0.9);
cloud(10, 2, 5, 1.0); cloud(0, 6.5, -10, 1.4); cloud(-11, -2, 2, 0.8);

// Stars (hidden during the day)
const starGeo = new THREE.BufferGeometry();
{
  const pts = [];
  for (let i = 0; i < 600; i++) {
    const a = Math.random() * Math.PI * 2, e = Math.random() * Math.PI * 0.45 + 0.08, r = 45 + Math.random() * 20;
    pts.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
}
const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.18, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false });
scene.add(new THREE.Points(starGeo, starMat));

// Day / Night toggle (smoothly interpolated)
let isNight = false, nightMix = 0; // 0 = day, 1 = night
const dayBg = new THREE.Color(0x9fd8f5), nightBg = new THREE.Color(0x0b1026);
const daySun = new THREE.Color(0xfff2d0), nightSun = new THREE.Color(0x8fb4ff);
const dayHemiSky = new THREE.Color(0xcfeaff), nightHemiSky = new THREE.Color(0x33406b);
const dayHemiGround = new THREE.Color(0x6a8f5a), nightHemiGround = new THREE.Color(0x1c2433);
document.getElementById('dayNightBtn').addEventListener('click', (e) => {
  isNight = !isNight;
  e.currentTarget.setAttribute('aria-pressed', String(isNight));
});
function applyNightMix(m) {
  scene.background.lerpColors(dayBg, nightBg, m);
  scene.fog.color.copy(scene.background);
  hemi.intensity = THREE.MathUtils.lerp(0.9, 0.25, m);
  hemi.color.lerpColors(dayHemiSky, nightHemiSky, m);
  hemi.groundColor.lerpColors(dayHemiGround, nightHemiGround, m);
  sun.intensity = THREE.MathUtils.lerp(2.2, 0.35, m);
  sun.color.lerpColors(daySun, nightSun, m);
  fill.intensity = THREE.MathUtils.lerp(0.4, 0.08, m);
  renderer.toneMappingExposure = THREE.MathUtils.lerp(1.1, 0.85, m);
  starMat.opacity = m;
  winMat.emissiveIntensity = THREE.MathUtils.lerp(0.15, 2.2, m);
  lamp.intensity = THREE.MathUtils.lerp(0, 8, m);
}

addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w, h);
});

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  // Gentle bob + slow sway
  island.position.y = Math.sin(t * 0.55) * 0.22;
  island.rotation.z = Math.sin(t * 0.4) * 0.015;
  island.rotation.x = Math.cos(t * 0.33) * 0.012;
  // Waterfall flows downward (texture scrolls, speed in repeats/sec)
  waterTex.offset.y -= dt * 1.6;
  foam.scale.x = 1.4 + Math.sin(t * 4) * 0.1;
  foam.scale.z = 1.4 + Math.cos(t * 3.2) * 0.08;
  smokes.forEach((s, i) => {
    const life = (t * 0.35 + i * 0.25) % 1.6;
    s.position.y = 2.9 + life;
    s.position.x = 0.7 + Math.sin(t + i) * 0.08 + life * 0.12;
    s.material.opacity = 0.55 * (1 - life / 1.6);
  });
  // Clouds drift slowly, wrapping around
  clouds.forEach((cl, i) => {
    cl.position.x += dt * (0.35 + (i % 3) * 0.12);
    cl.position.y += Math.sin(t * 0.3 + i * 1.7) * dt * 0.05;
    if (cl.position.x > 18) cl.position.x = -18;
  });
  // Ease day/night transition
  nightMix += ((isNight ? 1 : 0) - nightMix) * Math.min(1, dt * 2.5);
  if (Math.abs((isNight ? 1 : 0) - nightMix) < 0.001) nightMix = isNight ? 1 : 0;
  applyNightMix(nightMix);
  controls.update();
  renderer.render(scene, camera);
}
animate();
