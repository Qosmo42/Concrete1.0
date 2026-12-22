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
scene.fog = new THREE.Fog(0x87bfe8, 35, 80);

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200);
camera.position.set(13, 7.5, 15);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -0.5, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 9;   // island radius is 6 — stay clear of the surface
controls.maxDistance = 28;  // keep the whole island (incl. underside) framed
controls.minPolarAngle = 0.15 * Math.PI; // don't go fully top-down
controls.maxPolarAngle = 0.72 * Math.PI; // allow viewing the underside, but not from below
controls.update();

// Lighting
const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x5a7a4a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d0, 2.2);
sun.position.set(12, 18, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -12; sun.shadow.camera.right = 12;
sun.shadow.camera.top = 12; sun.shadow.camera.bottom = -12;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 50;
sun.shadow.bias = -0.0005;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xaaccff, 0.4);
fill.position.set(-10, 6, -8);
scene.add(fill);

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, metalness: 0, ...opts });
const shadowed = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

const island = new THREE.Group();
scene.add(island);

// Grassy top: low cylinder disc
const grass = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(6, 5.6, 0.7, 24, 1), mat(0x4caf50)));
grass.position.y = 0;
island.add(grass);
// Dirt rim just below grass
const rim = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.2, 0.5, 24, 1), mat(0x8a6a45)));
rim.position.y = -0.55;
island.add(rim);

// Rocky underside: inverted cone, vertices jittered for low-poly rock
const rockGeo = new THREE.ConeGeometry(5.2, 8, 20, 5);
rockGeo.translate(0, -4, 0); // tip down, base at y=0
const pos = rockGeo.attributes.position;
for (let i = 0; i < pos.count; i++) {
  const y = pos.getY(i);
  if (y < -0.1) { // don't jitter the base ring much
    const s = 1 + (Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.12;
    pos.setX(i, pos.getX(i) * s);
    pos.setZ(i, pos.getZ(i) * s);
  }
}
rockGeo.computeVertexNormals();
const rock = shadowed(new THREE.Mesh(rockGeo, mat(0x8d8d9e)));
rock.position.y = -0.8;
island.add(rock);

// Small rocks on top
for (const [x, z, s] of [[3.8, 2.5, 0.35], [-4.2, -1.5, 0.45], [1.5, -4.5, 0.3]]) {
  const r = shadowed(new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), mat(0x9a9aa8)));
  r.position.set(x, 0.45, z); r.rotation.set(Math.random(), Math.random(), Math.random());
  island.add(r);
}

// Pine trees
function pine(x, z, scale = 1) {
  const g = new THREE.Group();
  const trunk = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.0, 7), mat(0x6b4423)));
  trunk.position.y = 0.5; g.add(trunk);
  const layers = [[0.95, 1.6, 1.15], [0.7, 1.4, 2.1], [0.45, 1.2, 3.0]];
  for (const [r, h, y] of layers) {
    const c = shadowed(new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), mat(0x2e7d32)));
    c.position.y = y; g.add(c);
  }
  g.position.set(x, 0.35, z);
  g.scale.setScalar(scale);
  g.rotation.y = Math.random() * Math.PI;
  return g;
}
island.add(pine(-3.2, 2.2, 1.1));
island.add(pine(-4.3, -2.8, 0.9));
island.add(pine(3.6, -3.4, 1.0));

// Cottage
const windowMats = [];
function cottage(x, z, rotY) {
  const g = new THREE.Group();
  const walls = shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 1.8), mat(0xf2e3c6)));
  walls.position.y = 0.7; g.add(walls);
  // Pyramid roof (4-sided cone)
  const roof = shadowed(new THREE.Mesh(new THREE.ConeGeometry(1.9, 1.1, 4), mat(0xb03a2e)));
  roof.position.y = 1.95; roof.rotation.y = Math.PI / 4; roof.scale.set(1.15, 1, 0.95); g.add(roof);
  // Chimney
  const chimney = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.1, 0.35), mat(0x9e9e9e)));
  chimney.position.set(0.6, 2.2, -0.3); g.add(chimney);
  // Door
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.85, 0.06), mat(0x6b4423));
  door.position.set(-0.4, 0.43, 0.93); g.add(door);
  // Windows (warm emissive; shared material so day/night can brighten them)
  const winMat = new THREE.MeshStandardMaterial({ color: 0xffd54f, emissive: 0xffb300, emissiveIntensity: 0.35 });
  windowMats.push(winMat);
  for (const wx of [0.55]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.06), winMat);
    w.position.set(wx, 0.85, 0.93); g.add(w);
  }
  g.position.set(x, 0.35, z);
  g.rotation.y = rotY;
  return g;
}
island.add(cottage(2.2, 2.6, -0.5));

// Waterfall: textured plane off the +X edge + a small pool on top
function waterTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#bfe8ff'; ctx.fillRect(0, 0, 64, 256);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 40; i++) ctx.fillRect(Math.random() * 60, Math.random() * 256, 3, 20 + Math.random() * 40);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const fallTex = waterTexture();
const fall = new THREE.Mesh(
  new THREE.PlaneGeometry(1.4, 7.5),
  new THREE.MeshBasicMaterial({ map: fallTex, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
);
fall.position.set(6.1, -3.6, 1.2);
fall.rotation.y = Math.PI / 2;
scene.add(fall);
// Mist at base
const mist = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
mist.scale.set(1.4, 0.4, 1.4); mist.position.set(6.1, -7.2, 1.2); scene.add(mist);
// Pool on island edge
const pool = new THREE.Mesh(new THREE.CircleGeometry(0.9, 20),
  new THREE.MeshStandardMaterial({ color: 0x4fc3f7, roughness: 0.2, metalness: 0.1 }));
pool.rotation.x = -Math.PI / 2; pool.position.set(5.2, 0.38, 1.2); island.add(pool);

// Clouds: clusters of flattened spheres
const clouds = [];
function cloud(x, y, z, scale = 1) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1, transparent: true, opacity: 0.95 });
  for (const [dx, dy, dz, r] of [[0, 0, 0, 1.2], [1.2, -0.1, 0.2, 0.9], [-1.2, -0.1, -0.1, 0.85], [0.4, 0.5, -0.2, 0.8]]) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), m);
    s.position.set(dx, dy, dz); s.scale.y = 0.55; g.add(s);
  }
  g.position.set(x, y, z); g.scale.setScalar(scale);
  scene.add(g); clouds.push(g);
  return g;
}
cloud(-14, 6, -8, 1.4);
cloud(12, 8, -12, 1.2);
cloud(-9, 4, 10, 1.0);
cloud(15, 5, 8, 0.9);
cloud(0, 9, -18, 1.6);

// Stars: points on a large dome, hidden during the day
const starGeo = new THREE.BufferGeometry();
{
  const pts = [];
  for (let i = 0; i < 600; i++) {
    const v = new THREE.Vector3().randomDirection();
    if (v.y < 0.05) v.y = Math.abs(v.y) + 0.05;
    pts.push(v.normalize().multiplyScalar(90));
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
}
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
  color: 0xffffff, size: 0.35, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false
}));
scene.add(stars);

// Day / Night toggle with smooth transitions
const DAY = {
  bg: new THREE.Color(0x87bfe8), fog: new THREE.Color(0x87bfe8),
  hemiSky: new THREE.Color(0xbfe3ff), hemiGround: new THREE.Color(0x5a7a4a), hemiIntensity: 0.9,
  sunColor: new THREE.Color(0xfff2d0), sunIntensity: 2.2,
  fillColor: new THREE.Color(0xaaccff), fillIntensity: 0.4,
  starOpacity: 0, windowGlow: 0.35, exposure: 1.1
};
const NIGHT = {
  bg: new THREE.Color(0x0b1026), fog: new THREE.Color(0x0b1026),
  hemiSky: new THREE.Color(0x334466), hemiGround: new THREE.Color(0x1a2433), hemiIntensity: 0.35,
  sunColor: new THREE.Color(0x9db8ff), sunIntensity: 0.55,
  fillColor: new THREE.Color(0x445588), fillIntensity: 0.15,
  starOpacity: 1, windowGlow: 2.2, exposure: 1.0
};
let isNight = false, blend = 0; // blend: 0 = day, 1 = night
const lerpColor = (a, b, t, out) => out.copy(a).lerp(b, t);
function applyBlend(t) {
  lerpColor(DAY.bg, NIGHT.bg, t, scene.background);
  lerpColor(DAY.fog, NIGHT.fog, t, scene.fog.color);
  lerpColor(DAY.hemiSky, NIGHT.hemiSky, t, hemi.color);
  lerpColor(DAY.hemiGround, NIGHT.hemiGround, t, hemi.groundColor);
  hemi.intensity = THREE.MathUtils.lerp(DAY.hemiIntensity, NIGHT.hemiIntensity, t);
  lerpColor(DAY.sunColor, NIGHT.sunColor, t, sun.color);
  sun.intensity = THREE.MathUtils.lerp(DAY.sunIntensity, NIGHT.sunIntensity, t);
  lerpColor(DAY.fillColor, NIGHT.fillColor, t, fill.color);
  fill.intensity = THREE.MathUtils.lerp(DAY.fillIntensity, NIGHT.fillIntensity, t);
  stars.material.opacity = THREE.MathUtils.lerp(DAY.starOpacity, NIGHT.starOpacity, t);
  const glow = THREE.MathUtils.lerp(DAY.windowGlow, NIGHT.windowGlow, t);
  for (const m of windowMats) m.emissiveIntensity = glow;
  renderer.toneMappingExposure = THREE.MathUtils.lerp(DAY.exposure, NIGHT.exposure, t);
}
document.getElementById('dayNight').addEventListener('click', () => { isNight = !isNight; });
applyBlend(0);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
});

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  fallTex.offset.y = -t * 1.2;
  mist.material.opacity = 0.3 + Math.sin(t * 2.5) * 0.08;
  for (const c of clouds) {
    c.position.x += 0.008 * (1 + c.scale.x * 0.3);
    if (c.position.x > 28) c.position.x = -28;
  }
  island.position.y = Math.sin(t * 0.6) * 0.12;
  // Ease the day/night blend toward its target
  const target = isNight ? 1 : 0;
  if (Math.abs(target - blend) > 0.001) {
    blend += Math.sign(target - blend) * Math.min(Math.abs(target - blend), dt * 1.2);
    applyBlend(blend);
  }
  controls.update();
  renderer.render(scene, camera);
}
animate();
