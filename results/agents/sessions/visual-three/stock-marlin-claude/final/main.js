import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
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

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 200);
camera.position.set(9, 6, 11);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.5, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 6;
controls.maxDistance = 20;
controls.minPolarAngle = Math.PI * 0.15;
controls.maxPolarAngle = Math.PI * 0.75;
controls.enablePan = false;

// Lighting
const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x6a8a5a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d0, 2.2);
sun.position.set(8, 14, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -10; sun.shadow.camera.right = 10;
sun.shadow.camera.top = 10; sun.shadow.camera.bottom = -10;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 40;
sun.shadow.bias = -0.0005;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xaaccee, 0.4);
fill.position.set(-6, 4, -8);
scene.add(fill);

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, metalness: 0, ...opts });
const shadowed = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

const island = new THREE.Group();
scene.add(island);

// Grassy top: flattened cylinder with irregular edge
const topGeo = new THREE.CylinderGeometry(4.2, 3.6, 0.7, 12, 1);
const top = shadowed(new THREE.Mesh(topGeo, mat(0x5da24a)));
top.position.y = 0;
island.add(top);
// Slightly darker rim / dirt edge
const rim = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(4.25, 3.7, 0.25, 12, 1), mat(0x8a6b4a)));
rim.position.y = -0.42;
island.add(rim);

// Rocky underside tapering to a point: stacked cones / inverted cone with jitter
const rockMat = mat(0x8d8578);
const rockMat2 = mat(0x7a7266);
const layers = [
  { r: 3.6, h: 1.6, y: -1.3 },
  { r: 2.7, h: 1.6, y: -2.6 },
  { r: 1.8, h: 1.6, y: -3.9 },
  { r: 1.0, h: 1.6, y: -5.2 },
  { r: 0.35, h: 1.4, y: -6.4 },
];
for (const [i, l] of layers.entries()) {
  const geo = new THREE.CylinderGeometry(l.r * 0.55, l.r, l.h, 9, 1);
  // jitter vertices for low-poly rock feel
  const pos = geo.attributes.position;
  for (let v = 0; v < pos.count; v++) {
    if (Math.abs(pos.getY(v)) < l.h / 2 - 0.01) continue;
    pos.setX(v, pos.getX(v) * (1 + (Math.sin(v * 12.9898 + i * 7) * 43758.5453 % 1) * 0.08));
    pos.setZ(v, pos.getZ(v) * (1 + (Math.cos(v * 78.233 + i * 3) * 12543.21 % 1) * 0.08));
  }
  geo.computeVertexNormals();
  const m = shadowed(new THREE.Mesh(geo, i % 2 ? rockMat2 : rockMat));
  m.position.y = l.y;
  m.rotation.y = i * 0.35;
  island.add(m);
}
// Small rock outcrops
for (const [x, z, s] of [[3.2, 1.2, 0.5], [-3.4, -0.8, 0.6], [0.5, -3.6, 0.45]]) {
  const r = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockMat2);
  r.receiveShadow = true;
  r.position.set(x, -0.55, z);
  r.rotation.set(Math.random(), Math.random(), Math.random());
  island.add(r);
}

// Pine tree builder
function pine(scale = 1) {
  const g = new THREE.Group();
  const trunk = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.9, 7), mat(0x6b4a2f)));
  trunk.position.y = 0.45;
  g.add(trunk);
  const greens = [0x2e7d32, 0x35913c, 0x2a7030];
  [[0.85, 1.5, 1.15], [0.65, 1.3, 1.95], [0.42, 1.1, 2.65]].forEach(([r, h, y], i) => {
    const c = shadowed(new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), mat(greens[i % 3])));
    c.position.y = y;
    g.add(c);
  });
  g.scale.setScalar(scale);
  return g;
}
const treePositions = [[-2.6, -1.4, 1.1], [2.8, -2.0, 0.9], [-1.2, 2.6, 1.25]];
for (const [x, z, s] of treePositions) {
  const t = pine(s);
  t.position.set(x, 0.35, z);
  t.rotation.y = Math.random() * Math.PI;
  island.add(t);
}

// Cottage
const cottage = new THREE.Group();
const walls = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.3), mat(0xf2e3c6)));
walls.position.y = 0.55;
cottage.add(walls);
// Roof: prism via cone with 4 segments rotated, or custom
const roofGeo = new THREE.ConeGeometry(1.35, 0.9, 4, 1);
const roof = shadowed(new THREE.Mesh(roofGeo, mat(0xb04a3a)));
roof.position.y = 1.55;
roof.rotation.y = Math.PI / 4;
roof.scale.set(1.25, 1, 1.0);
cottage.add(roof);
// Door
const door = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.65, 0.06), mat(0x6b4a2f));
door.position.set(0, 0.33, 0.68);
cottage.add(door);
// Windows (shared material so night glow can be toggled)
const windowMat = mat(0xffe9a0, { emissive: 0xffc94d, emissiveIntensity: 0.15 });
for (const x of [-0.5, 0.5]) {
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.06), windowMat);
  win.position.set(x, 0.65, 0.68);
  cottage.add(win);
}
// Warm point light inside the cottage, only visible at night
const cottageLight = new THREE.PointLight(0xffb84d, 0, 6, 1.8);
cottageLight.position.set(0, 0.8, 0.4);
cottage.add(cottageLight);
// Chimney
const chimney = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, 0.3), mat(0x9a8a7a)));
chimney.position.set(0.55, 1.7, -0.25);
cottage.add(chimney);
cottage.position.set(1.2, 0.35, 1.6);
cottage.rotation.y = -0.5;
island.add(cottage);

// Waterfall: pond on top + falling translucent sheet + mist
const pond = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.12, 12), mat(0x4db8d8, { roughness: 0.3 }));
pond.position.set(-3.2, 0.38, 0.6);
island.add(pond);

const fallMat = new THREE.MeshStandardMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.65, roughness: 0.15, flatShading: true, side: THREE.DoubleSide });
const fall = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 6.2, 10, 1, true), fallMat);
fall.position.set(-3.2, -2.8, 0.6);
island.add(fall);
// Falling streaks: thin vertical lines that scroll down the sheet to read as flowing water
const streakMat = new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.85 });
const streaks = [];
{
  // One InstancedMesh for all streaks: 1 draw call instead of 14
  const geo = new THREE.BoxGeometry(0.05, 0.7, 0.05);
  const inst = new THREE.InstancedMesh(geo, streakMat, 14);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
    const r = 0.62 + Math.random() * 0.1;
    streaks.push({
      x: -3.2 + Math.cos(a) * r, z: 0.6 + Math.sin(a) * r,
      y: 0.3 - Math.random() * 6.0, speed: 2.2 + Math.random() * 1.2,
    });
  }
  inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  island.add(inst);
  streaks.instancedMesh = inst;
  streaks.dummy = dummy;
}
// Splash mist: small white spheres at base, one InstancedMesh (1 draw call)
const mist = [];
{
  const geo = new THREE.SphereGeometry(1, 6, 5);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, flatShading: true });
  const inst = new THREE.InstancedMesh(geo, m, 6);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 6; i++) {
    mist.push({
      x: -3.2 + (Math.random() - 0.5) * 0.8, z: 0.6 + (Math.random() - 0.5) * 0.8,
      r: 0.18 + Math.random() * 0.15, phase: i,
    });
  }
  inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  island.add(inst);
  mist.instancedMesh = inst;
  mist.dummy = dummy;
}

// Clouds: clusters of white spheres, one shared material
const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1, transparent: true });
function cloud(x, y, z, s = 1) {
  const g = new THREE.Group();
  for (const [dx, dy, dz, r] of [[0, 0, 0, 0.7], [0.7, -0.1, 0.1, 0.5], [-0.7, -0.1, -0.1, 0.5], [0.3, 0.3, -0.2, 0.45], [-0.3, 0.25, 0.2, 0.4]]) {
    const p = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), cloudMat);
    p.position.set(dx, dy, dz);
    g.add(p);
  }
  g.position.set(x, y, z);
  g.scale.setScalar(s);
  return g;
}
const clouds = [
  cloud(-7, 3.5, -4, 1.2),
  cloud(6.5, 4.5, -3, 1.0),
  cloud(5, 2.5, 5, 0.9),
  cloud(-6, 2.0, 4, 0.8),
];
clouds.forEach(c => scene.add(c));

// Stars: points on a dome, hidden during the day
const starGeo = new THREE.BufferGeometry();
{
  const pts = [];
  for (let i = 0; i < 600; i++) {
    const a = Math.random() * Math.PI * 2;
    const e = Math.acos(Math.random() * 0.95); // upper hemisphere
    const r = 55;
    pts.push(r * Math.sin(e) * Math.cos(a), r * Math.cos(e) + 2, r * Math.sin(e) * Math.sin(a));
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
}
const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, sizeAttenuation: true, transparent: true, opacity: 0, fog: false });
const stars = new THREE.Points(starGeo, starMat);
scene.add(stars);

// Day / night toggle with smooth transition
const DAY = {
  bg: new THREE.Color(0x87b5d6), hemiSky: new THREE.Color(0xcfe8ff), hemiGround: new THREE.Color(0x6a8a5a),
  hemiIntensity: 0.9, sunColor: new THREE.Color(0xfff2d0), sunIntensity: 2.2,
  fillColor: new THREE.Color(0xaaccee), fillIntensity: 0.4, exposure: 1.1,
  windowEmissive: 0.15, cottageLight: 0, starOpacity: 0, cloudOpacity: 1,
};
const NIGHT = {
  bg: new THREE.Color(0x0b1026), hemiSky: new THREE.Color(0x33415e), hemiGround: new THREE.Color(0x1a2433),
  hemiIntensity: 0.35, sunColor: new THREE.Color(0x9db8ff), sunIntensity: 0.35,
  fillColor: new THREE.Color(0x445577), fillIntensity: 0.15, exposure: 0.95,
  windowEmissive: 2.2, cottageLight: 8, starOpacity: 1, cloudOpacity: 0.55,
};
let isNight = false;
let nightMix = 0; // 0 = day, 1 = night; eased toward target each frame
const lerp = THREE.MathUtils.lerp;
function applyMix(m) {
  scene.background.lerpColors(DAY.bg, NIGHT.bg, m);
  scene.fog.color.copy(scene.background);
  hemi.color.lerpColors(DAY.hemiSky, NIGHT.hemiSky, m);
  hemi.groundColor.lerpColors(DAY.hemiGround, NIGHT.hemiGround, m);
  hemi.intensity = lerp(DAY.hemiIntensity, NIGHT.hemiIntensity, m);
  sun.color.lerpColors(DAY.sunColor, NIGHT.sunColor, m);
  sun.intensity = lerp(DAY.sunIntensity, NIGHT.sunIntensity, m);
  fill.color.lerpColors(DAY.fillColor, NIGHT.fillColor, m);
  fill.intensity = lerp(DAY.fillIntensity, NIGHT.fillIntensity, m);
  renderer.toneMappingExposure = lerp(DAY.exposure, NIGHT.exposure, m);
  windowMat.emissiveIntensity = lerp(DAY.windowEmissive, NIGHT.windowEmissive, m);
  cottageLight.intensity = lerp(DAY.cottageLight, NIGHT.cottageLight, m);
  starMat.opacity = lerp(DAY.starOpacity, NIGHT.starOpacity, m);
  cloudMat.opacity = lerp(DAY.cloudOpacity, NIGHT.cloudOpacity, m);
}
document.getElementById('dayNight').addEventListener('click', () => { isNight = !isNight; });
applyMix(0);

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  // Ease day/night transition
  nightMix += ((isNight ? 1 : 0) - nightMix) * Math.min(1, dt * 2.5);
  if (Math.abs(nightMix - (isNight ? 1 : 0)) < 0.001) nightMix = isNight ? 1 : 0;
  applyMix(nightMix);

  // Island bob + slow sway
  island.position.y = Math.sin(t * 0.6) * 0.15;
  island.rotation.y = Math.sin(t * 0.15) * 0.03;
  island.rotation.z = Math.sin(t * 0.45 + 1) * 0.012;

  // Waterfall flow: streaks fall and recycle, sheet shimmers, mist churns
  for (let i = 0; i < streaks.length; i++) {
    const s = streaks[i];
    s.y -= s.speed * dt;
    if (s.y < -5.9) s.y = 0.3;
    streaks.dummy.position.set(s.x, s.y, s.z);
    streaks.dummy.updateMatrix();
    streaks.instancedMesh.setMatrixAt(i, streaks.dummy.matrix);
  }
  streaks.instancedMesh.instanceMatrix.needsUpdate = true;
  fallMat.opacity = 0.55 + Math.sin(t * 3) * 0.12;
  for (let i = 0; i < mist.length; i++) {
    const p = mist[i];
    const scale = p.r * (1 + Math.sin(t * 3 + i * 1.7) * 0.15);
    mist.dummy.position.set(p.x, -5.9 + Math.abs(Math.sin(t * 2 + p.phase)) * 0.35, p.z);
    mist.dummy.scale.setScalar(scale);
    mist.dummy.updateMatrix();
    mist.instancedMesh.setMatrixAt(i, mist.dummy.matrix);
  }
  mist.instancedMesh.instanceMatrix.needsUpdate = true;

  // Clouds drift slowly along +x, wrapping around
  for (const c of clouds) {
    c.position.x += dt * 0.35;
    if (c.position.x > 14) c.position.x = -14;
  }
  controls.update();
  renderer.render(scene, camera);
}
animate();

function onResize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
}
addEventListener('resize', onResize);
