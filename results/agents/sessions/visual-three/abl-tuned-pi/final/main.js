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
scene.background = new THREE.Color(0x87bfe8);
scene.fog = new THREE.Fog(0x87bfe8, 55, 110);

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 300);
camera.position.set(20, 13, 24);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -1.5, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false; // island stays centred / in view
controls.minDistance = 15;
controls.maxDistance = 45;
controls.minPolarAngle = Math.PI * 0.15; // not directly overhead
controls.maxPolarAngle = Math.PI * 0.7; // can see underside, but not from underneath
controls.update();
window.controls = controls;

// Soft lighting
const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x6a7a4a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d0, 2.2);
sun.position.set(18, 28, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -18; sun.shadow.camera.right = 18;
sun.shadow.camera.top = 18; sun.shadow.camera.bottom = -18;
sun.shadow.camera.near = 5; sun.shadow.camera.far = 70;
sun.shadow.bias = -0.0005;
sun.shadow.radius = 4;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xaaccee, 0.4);
fill.position.set(-15, 10, -12);
scene.add(fill);

// Stars (hidden during the day)
const starGeo = new THREE.BufferGeometry();
{
  const pts = [];
  for (let i = 0; i < 700; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(90);
    if (v.y < 5) v.y = Math.abs(v.y) + 5; // keep stars above the horizon
    pts.push(v.x, v.y, v.z);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
}
const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.7, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false });
scene.add(new THREE.Points(starGeo, starMat));

const island = new THREE.Group();
scene.add(island);

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.95, metalness: 0, ...opts });
const shadowed = m => { m.castShadow = true; m.receiveShadow = true; return m; };

// --- Island top: grassy disc ---
const topGeo = new THREE.CylinderGeometry(10, 9.2, 1.6, 24, 1);
const top = shadowed(new THREE.Mesh(topGeo, mat(0x5da244)));
top.position.y = 0;
island.add(top);
// Grass rim / dirt edge slightly below
const rim = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(9.6, 9.0, 0.8, 24, 1), mat(0x8a6a45)));
rim.position.y = -1.1;
island.add(rim);

// --- Rocky underside tapering to a point ---
const rockGeo = new THREE.ConeGeometry(9.2, 13, 20, 5);
rockGeo.rotateX(Math.PI); // point down
// Jitter vertices (except tip) for low-poly rocky facets
const pos = rockGeo.attributes.position;
for (let i = 0; i < pos.count; i++) {
  const y = pos.getY(i);
  if (y < -6.2) continue; // keep tip sharp
  const r = Math.hypot(pos.getX(i), pos.getZ(i));
  if (r < 0.1) continue;
  const n = 1 + (Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.12 + (Math.cos(i * 78.233) * 12543.21 % 1) * 0.08;
  pos.setX(i, pos.getX(i) * n);
  pos.setZ(i, pos.getZ(i) * n);
}
rockGeo.computeVertexNormals();
const rock = shadowed(new THREE.Mesh(rockGeo, mat(0x8d7d6b)));
rock.position.y = -7.9; // top of cone overlaps rim, tip at ~ -14.4
island.add(rock);

// Scattered rocks on underside / top edge
for (let i = 0; i < 4; i++) {
  const a = (i / 4) * Math.PI * 2 + 0.3;
  const y = -2 - (i % 4) * 1.6;
  const r = 8.6 - (i % 4) * 1.1;
  const s = 0.4 + ((i * 37) % 10) / 22;
  const boulder = shadowed(new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), mat(0x9a8a76)));
  boulder.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
  boulder.rotation.set(i, i * 2, i * 0.5);
  island.add(boulder);
}
// Small grass tufts / rocks on top
for (let i = 0; i < 4; i++) {
  const a = Math.random() * Math.PI * 2, r = 3.5 + Math.random() * 5.5;
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  if (Math.hypot(x - 3.5, z - 2.5) < 3.5 || Math.hypot(x + 5, z + 4) < 2.5) continue;
  const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.6, 5), mat(0x3f7d33));
  tuft.position.set(x, 1.1, z);
  island.add(tuft);
}

// --- Pine trees ---
function pine(x, z, scale = 1) {
  const g = new THREE.Group();
  const trunk = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 1.6, 7), mat(0x6b4a2f)));
  trunk.position.y = 0.8; g.add(trunk);
  const greens = [0x2e6b34, 0x357a3c, 0x3f8a46];
  [[1.5, 2.6, 1.9], [1.15, 2.2, 3.3], [0.75, 1.8, 4.6]].forEach(([r, h, y], i) => {
    const cone = shadowed(new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), mat(greens[i])));
    cone.position.y = y; g.add(cone);
  });
  g.position.set(x, 0.8, z);
  g.scale.setScalar(scale);
  g.rotation.y = Math.random() * Math.PI;
  return g;
}
island.add(pine(-5.5, -4.5, 1.15));
island.add(pine(-7.5, 2.5, 0.95));
island.add(pine(6.5, -5.5, 1.0));

// --- Cottage ---
function cottage(x, z) {
  const g = new THREE.Group();
  const walls = shadowed(new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 2.8), mat(0xe8dcc0)));
  walls.position.y = 1.1; g.add(walls);
  // Roof: 4-sided cone (pyramid) scaled to cover walls
  const roof = shadowed(new THREE.Mesh(new THREE.ConeGeometry(3.1, 1.8, 4), mat(0xa84a3a)));
  roof.position.y = 3.1; roof.rotation.y = Math.PI / 4; roof.scale.set(1.15, 1, 0.95); g.add(roof);
  // Door + windows
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.3, 0.1), mat(0x6b4a2f));
  door.position.set(0, 0.65, 1.45); g.add(door);
  const windowMats = [];
  [-1.1, 1.1].forEach(dx => {
    const wm = new THREE.MeshStandardMaterial({ color: 0xffe9a0, emissive: 0xffc94d, emissiveIntensity: 0.6 });
    windowMats.push(wm);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.1), wm);
    win.position.set(dx, 1.4, 1.45); g.add(win);
  });
  g.userData.windowMats = windowMats;
  const lamp = new THREE.PointLight(0xffc46b, 0, 9, 1.6);
  lamp.position.set(0, 1.6, 2.2); g.add(lamp);
  g.userData.lamp = lamp;
  // Chimney
  const chimney = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.8, 0.55), mat(0x9a8a80)));
  chimney.position.set(1.0, 3.6, -0.6); g.add(chimney);
  // Smoke puffs (static, animated in loop via userData)
  const smokeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, roughness: 1 });
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.28 + i * 0.1, 8, 6), smokeMat.clone());
    puff.position.set(1.0 + i * 0.25, 4.7 + i * 0.55, -0.6);
    puff.userData.baseY = puff.position.y; puff.userData.phase = i * 1.2;
    g.add(puff); g.userData['smoke' + i] = puff;
  }
  g.position.set(x, 0.8, z);
  g.rotation.y = -0.5;
  return g;
}
const cottageObj = cottage(3.5, 2.5);
island.add(cottageObj);

// --- Waterfall off the +X edge ---
function waterfallTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#7ec8e8'; ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 40; i++) {
    ctx.strokeStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.5})`;
    ctx.lineWidth = 2 + Math.random() * 4;
    const x = Math.random() * 128;
    ctx.beginPath(); ctx.moveTo(x, Math.random() * 256); ctx.lineTo(x + (Math.random() - 0.5) * 10, Math.random() * 256 + 60); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(1, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const fallTex = waterfallTexture();
const fall = new THREE.Mesh(
  new THREE.PlaneGeometry(2.2, 13),
  new THREE.MeshStandardMaterial({ map: fallTex, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, roughness: 0.3 })
);
fall.position.set(9.6, -6.2, 1.5);
fall.rotation.y = Math.PI / 2; // face outward (+X)
island.add(fall);
// Splash pool / mist at base
const splash = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 6), new THREE.MeshStandardMaterial({ color: 0xcfeeff, transparent: true, opacity: 0.6, roughness: 0.4 }));
splash.scale.set(1.4, 0.35, 1.4);
splash.position.set(9.8, -12.6, 1.5);
island.add(splash);

// --- Clouds ---
const clouds = [];
function cloud(x, y, z, scale = 1) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1, transparent: true, opacity: 0.95 });
  [[0, 0, 0, 1.6], [1.5, -0.2, 0.3, 1.2]].forEach(([dx, dy, dz, r]) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), m);
    s.position.set(dx, dy, dz); s.scale.y = 0.55; g.add(s);
  });
  g.position.set(x, y, z); g.scale.setScalar(scale);
  scene.add(g); clouds.push(g);
  return g;
}
cloud(-22, 6, -14, 1.4);
cloud(18, 9, -20, 1.2);
cloud(-14, 10, 16, 1.0);
cloud(24, 4, 10, 1.3);
cloud(0, 12, -28, 1.6);
const cloudMats = clouds.flatMap(c => c.children.map(m => m.material));

// --- Day / Night toggle (smoothly interpolated) ---
let isNight = false, nightAmount = 0; // 0 = day, 1 = night
document.getElementById('dayNightBtn').addEventListener('click', () => { isNight = !isNight; });
const DAY = { bg: new THREE.Color(0x87bfe8), hemiSky: new THREE.Color(0xbfe3ff), hemiGround: new THREE.Color(0x6a7a4a), sun: new THREE.Color(0xfff2d0), fill: new THREE.Color(0xaaccee), cloud: new THREE.Color(0xffffff) };
const NIGHT = { bg: new THREE.Color(0x0b1026), hemiSky: new THREE.Color(0x33456e), hemiGround: new THREE.Color(0x1a2438), sun: new THREE.Color(0xaac4ff), fill: new THREE.Color(0x445588), cloud: new THREE.Color(0x8a9bb8) };
const DAY_WIN = new THREE.Color(0xffe9a0), NIGHT_WIN = new THREE.Color(0xffd27a);
function applyDayNight(t) {
  scene.background.lerpColors(DAY.bg, NIGHT.bg, t);
  scene.fog.color.copy(scene.background);
  hemi.color.lerpColors(DAY.hemiSky, NIGHT.hemiSky, t);
  hemi.groundColor.lerpColors(DAY.hemiGround, NIGHT.hemiGround, t);
  hemi.intensity = THREE.MathUtils.lerp(0.9, 0.25, t);
  sun.color.lerpColors(DAY.sun, NIGHT.sun, t);
  sun.intensity = THREE.MathUtils.lerp(2.2, 0.55, t);
  fill.color.lerpColors(DAY.fill, NIGHT.fill, t);
  fill.intensity = THREE.MathUtils.lerp(0.4, 0.12, t);
  renderer.toneMappingExposure = THREE.MathUtils.lerp(1.1, 0.95, t);
  starMat.opacity = t * (0.85 + 0.15 * Math.sin(clock.elapsedTime * 2));
  cloudMats.forEach(m => { m.color.lerpColors(DAY.cloud, NIGHT.cloud, t); m.opacity = THREE.MathUtils.lerp(0.95, 0.35, t); });
  cottageObj.userData.windowMats.forEach(m => {
    m.emissiveIntensity = THREE.MathUtils.lerp(0.6, 2.4, t);
    m.color.lerpColors(DAY_WIN, NIGHT_WIN, t);
  });
  cottageObj.userData.lamp.intensity = THREE.MathUtils.lerp(0, 14, t);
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
  // Waterfall flows downward
  fallTex.offset.y -= dt * 1.4;
  splash.scale.set(1.4 + Math.sin(t * 4) * 0.15, 0.35, 1.4 + Math.cos(t * 3.5) * 0.15);
  // Clouds drift slowly, wrapping around
  clouds.forEach((c, i) => { c.position.x += dt * 0.6; if (c.position.x > 38) c.position.x = -38; });
  // Smooth day/night transition
  nightAmount = THREE.MathUtils.clamp(nightAmount + (isNight ? 1 : -1) * dt * 1.2, 0, 1);
  applyDayNight(nightAmount);
  for (let i = 0; i < 3; i++) {
    const p = cottageObj.userData['smoke' + i];
    if (p) { p.position.y = p.userData.baseY + Math.sin(t * 1.2 + p.userData.phase) * 0.15; p.position.x += 0.0015; }
  }
  island.position.y = Math.sin(t * 0.5) * 0.25;
  controls.update();
  renderer.render(scene, camera);
}
animate();
