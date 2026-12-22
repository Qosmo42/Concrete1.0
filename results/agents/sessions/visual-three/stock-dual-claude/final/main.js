import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(9, 6, 11);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.5, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 6;
controls.maxDistance = 18;
controls.minPolarAngle = Math.PI * 0.15;
controls.maxPolarAngle = Math.PI * 0.58;
controls.enablePan = false;
controls.update();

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

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, flatShading: true, ...opts });
const grassMat = mat(0x5da24a);
const dirtMat = mat(0x8a6a4a);
const rockMat = mat(0x8d8d94);
const rockDark = mat(0x6f6f78);
const trunkMat = mat(0x6b4a2f);
const leafMat = mat(0x2e7d32);
const leafMat2 = mat(0x388e3c);
const wallMat = mat(0xf2e3c6);
const roofMat = mat(0xb04a3a);
const chimneyMat = mat(0x9a6a5a);
const waterMat = new THREE.MeshStandardMaterial({ color: 0x4db8e8, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.85 });
const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });

function mesh(geo, material, x=0, y=0, z=0, parent=scene) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
// Merge many transformed geometries into ONE mesh (one draw call).
function mergedMesh(parts, material, parent, { cast = true, receive = true } = {}) {
  const geos = parts.map(p => {
    const g = p.geo.clone();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(p.x || 0, p.y || 0, p.z || 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx || 0, p.ry || 0, p.rz || 0)),
      new THREE.Vector3(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1));
    g.applyMatrix4(m);
    return g;
  });
  const m = new THREE.Mesh(mergeGeometries(geos), material);
  m.castShadow = cast; m.receiveShadow = receive;
  parent.add(m);
  return m;
}

// Island group (bobbing)
const island = new THREE.Group();
scene.add(island);

// Grassy top: cylinder with slightly irregular radius
const topGeo = new THREE.CylinderGeometry(4.2, 3.6, 0.8, 12, 1);
const top = mesh(topGeo, grassMat, 0, 0, 0, island);
top.scale.set(1, 1, 0.85);

// Dirt rim under grass
const rim = mesh(new THREE.CylinderGeometry(3.6, 3.0, 0.6, 12, 1), dirtMat, 0, -0.65, 0, island);
rim.scale.set(1, 1, 0.85);

// Rocky underside tapering to a point: stacked cones / inverted cone with jitter
const rockGroup = new THREE.Group();
island.add(rockGroup);
const layers = [
  { r: 3.0, h: 1.2, y: -1.4 },
  { r: 2.3, h: 1.2, y: -2.3 },
  { r: 1.6, h: 1.2, y: -3.2 },
  { r: 0.9, h: 1.2, y: -4.1 },
  { r: 0.35, h: 1.0, y: -4.9 },
];
function jitteredCone(r, h, seg) {
  const g = new THREE.ConeGeometry(r, h, seg, 1, true);
  const pos = g.attributes.position;
  for (let v = 0; v < pos.count; v++) {
    pos.setXYZ(v, pos.getX(v) + (Math.random()-0.5)*0.08,
                  pos.getY(v) + (Math.random()-0.5)*0.04,
                  pos.getZ(v) + (Math.random()-0.5)*0.08);
  }
  g.computeVertexNormals();
  return g;
}
mergedMesh(layers.filter((_, i) => i % 2 === 0).map(l => ({ geo: jitteredCone(l.r, l.h, 9), y: l.y, rx: Math.PI, sz: 0.85 })), rockMat, rockGroup);
mergedMesh(layers.filter((_, i) => i % 2 === 1).map(l => ({ geo: jitteredCone(l.r, l.h, 9), y: l.y, rx: Math.PI, sz: 0.85 })), rockDark, rockGroup);
mergedMesh(Array.from({ length: 6 }, (_, i) => {
  const a = (i / 6) * Math.PI * 2 + 0.4, r = 1.8 - i * 0.15;
  return { geo: new THREE.ConeGeometry(0.35, 0.9, 6), x: Math.cos(a)*r, y: -1.6 - i*0.45, z: Math.sin(a)*r*0.85, rx: Math.PI + (Math.random()-0.5)*0.3, rz: (Math.random()-0.5)*0.3 };
}), rockDark, rockGroup);

// Pine trees: all trunks merged, all foliage merged (2 draw calls total)
const PINE_DEFS = [[-2.2, -1.2, 1.1], [2.4, -1.6, 0.95], [-1.4, 1.9, 0.85]];
const TIERS = [[0.95, 1.1, 1.15], [0.75, 1.0, 1.95], [0.5, 0.9, 2.7]];
mergedMesh(PINE_DEFS.map(([x, z, s]) => ({ geo: new THREE.CylinderGeometry(0.14, 0.2, 0.9, 7), x, y: 0.4 + 0.45*s, z, sx: s, sy: s, sz: s })), trunkMat, island);
mergedMesh(PINE_DEFS.flatMap(([x, z, s]) => TIERS.map(([r, h, y], i) => ({ geo: new THREE.ConeGeometry(r, h, 8), x, y: 0.4 + y*s, z, sx: s, sy: s, sz: s, mat: i % 2 ? leafMat2 : leafMat }))).filter(p => p.mat === leafMat).map(({ mat, ...p }) => p), leafMat, island);
mergedMesh(PINE_DEFS.flatMap(([x, z, s]) => TIERS.map(([r, h, y], i) => ({ geo: new THREE.ConeGeometry(r, h, 8), x, y: 0.4 + y*s, z, sx: s, sy: s, sz: s, mat: i % 2 ? leafMat2 : leafMat }))).filter(p => p.mat === leafMat2).map(({ mat, ...p }) => p), leafMat2, island);

// Cottage
const cottage = new THREE.Group();
cottage.position.set(1.2, 0.4, 1.4);
cottage.rotation.y = -0.35;
island.add(cottage);
mergedMesh([{ geo: new THREE.BoxGeometry(1.7, 1.1, 1.4), y: 0.55 }], wallMat, cottage);
mergedMesh([{ geo: new THREE.BoxGeometry(0.4, 0.7, 0.06), x: -0.3, y: 0.35, z: 0.72 }], trunkMat, cottage);
mergedMesh([
  { geo: new THREE.BoxGeometry(2.0, 0.12, 1.05), y: 1.55, z: -0.38, rx: 0.55 },
  { geo: new THREE.BoxGeometry(2.0, 0.12, 1.05), y: 1.55, z: 0.38, rx: -0.55 },
], roofMat, cottage);
const winMat = new THREE.MeshStandardMaterial({ color: 0xffe9a0, emissive: 0xffc94d, emissiveIntensity: 0.6, roughness: 0.4 });
mergedMesh([
  { geo: new THREE.BoxGeometry(0.35, 0.35, 0.06), x: 0.45, y: 0.65, z: 0.72 },
  { geo: new THREE.BoxGeometry(0.35, 0.35, 0.06), x: -0.85, y: 0.65, z: 0.1, ry: -Math.PI/2 },
], winMat, cottage);
mergedMesh([{ geo: new THREE.BoxGeometry(0.32, 0.9, 0.32), x: 0.6, y: 1.9, z: -0.25 }], chimneyMat, cottage);

// Waterfall: pool on top + falling sheet + mist
const pool = mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.15, 10), waterMat, -3.5, 0.45, 0.6, island);
pool.castShadow = false;
// Flowing waterfall: a canvas texture with streaks, scrolled downward each frame.
function makeWaterTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#7fd4f5'; ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * 128, w = 2 + Math.random() * 5, len = 30 + Math.random() * 90;
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.55)' : 'rgba(30,120,180,0.35)';
    ctx.fillRect(x, Math.random() * 256, w, len);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const waterTex = makeWaterTexture();
const fallGeo = new THREE.PlaneGeometry(1.1, 5.2, 1, 8);
const fallMat = new THREE.MeshStandardMaterial({ map: waterTex, transparent: true, opacity: 0.85, roughness: 0.2, side: THREE.DoubleSide });
const fall = new THREE.Mesh(fallGeo, fallMat);
fall.position.set(-4.0, -2.2, 0.6);
fall.rotation.y = -Math.PI / 2;
island.add(fall);
const fall2 = new THREE.Mesh(fallGeo, fallMat.clone());
fall2.material.map = waterTex.clone(); fall2.material.map.needsUpdate = true;
fall2.material.opacity = 0.5;
fall2.position.set(-4.0, -2.2, 0.65);
fall2.rotation.y = -Math.PI / 2;
island.add(fall2);
// Splash particles at the base
const splashGeo = new THREE.BufferGeometry();
const splashCount = 40;
const splashPos = new Float32Array(splashCount * 3);
splashGeo.setAttribute('position', new THREE.BufferAttribute(splashPos, 3));
const splash = new THREE.Points(splashGeo, new THREE.PointsMaterial({ color: 0xcfeeff, size: 0.12, transparent: true, opacity: 0.9 }));
island.add(splash);
const splashVel = Array.from({ length: splashCount }, () => new THREE.Vector3());
function resetSplash(i, randomY = false) {
  splashPos[i*3] = -4.0 + (Math.random()-0.5)*0.8;
  splashPos[i*3+1] = randomY ? -4.7 + Math.random()*0.6 : -4.7;
  splashPos[i*3+2] = 0.6 + (Math.random()-0.5)*0.8;
  splashVel[i].set((Math.random()-0.5)*1.2, 1.5 + Math.random()*1.5, (Math.random()-0.5)*1.2);
}
for (let i = 0; i < splashCount; i++) resetSplash(i, true);
// Splash rocks at base
mesh(new THREE.SphereGeometry(0.3, 7, 6), rockMat, -3.6, -4.6, 0.6, island).scale.set(1, 0.6, 1);

// Clouds: clusters of spheres
function cloud(x, y, z, s = 1) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(s);
  scene.add(g);
  mergedMesh([[0,0,0,1.0],[1.1,0.1,0.2,0.75],[-1.1,0.05,-0.1,0.8],[0.4,0.45,-0.2,0.7],[-0.5,0.4,0.3,0.6]].map(([px,py,pz,r]) => ({ geo: new THREE.SphereGeometry(r, 8, 6), x: px, y: py, z: pz, sy: 0.6 })), cloudMat, g, { cast: false, receive: false });
  return g;
}
const clouds = [
  cloud(-7, 4.5, -4, 1.2),
  cloud(6.5, 5.5, -3, 1.0),
  cloud(4, 3.5, 5, 0.8),
  cloud(-5, 3.8, 4, 0.9),
];
// Stars: points on a dome, hidden during the day
const starCount = 400;
const starPos = new Float32Array(starCount * 3);
for (let i = 0; i < starCount; i++) {
  const a = Math.random() * Math.PI * 2, e = Math.random() * Math.PI * 0.45 + 0.08, r = 55;
  starPos[i*3] = Math.cos(a) * Math.cos(e) * r;
  starPos[i*3+1] = Math.sin(e) * r;
  starPos[i*3+2] = Math.sin(a) * Math.cos(e) * r;
}
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, sizeAttenuation: false, transparent: true, opacity: 0, fog: false });
const stars = new THREE.Points(starGeo, starMat);
scene.add(stars);
// Warm point light inside the cottage, only noticeable at night
const lamp = new THREE.PointLight(0xffb84d, 0, 6, 1.6);
lamp.position.set(1.2, 1.2, 1.4);
scene.add(lamp);

// Small grass tufts, merged into one draw call
const tufts = [];
for (let i = 0; i < 14; i++) {
  const a = Math.random() * Math.PI * 2;
  const r = 1.2 + Math.random() * 2.4;
  const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.85;
  if (Math.hypot(x - 1.2, z - 1.4) < 1.4 || Math.hypot(x + 3.2, z - 0.6) < 1.0) continue;
  tufts.push({ geo: new THREE.ConeGeometry(0.12, 0.35, 5), x, y: 0.55, z, rz: (Math.random()-0.5)*0.3 });
}
if (tufts.length) mergedMesh(tufts, leafMat2, island);

// Day / night toggle with smooth transitions
const DAY = { bg: new THREE.Color(0x87b5d6), hemi: 0.9, sun: 2.2, sunColor: new THREE.Color(0xfff2d0), fill: 0.4, exposure: 1.1, win: 0.6, lamp: 0, stars: 0, cloud: new THREE.Color(0xffffff) };
const NIGHT = { bg: new THREE.Color(0x0b1026), hemi: 0.18, sun: 0.25, sunColor: new THREE.Color(0x8fb4ff), fill: 0.08, exposure: 0.95, win: 3.2, lamp: 14, stars: 1, cloud: new THREE.Color(0x9aa7c4) };
let isNight = false, blend = 0; // blend: 0 = day, 1 = night
const lerp = THREE.MathUtils.lerp;
document.getElementById('dayNight').addEventListener('click', () => { isNight = !isNight; });

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  // Gentle bob + slow sway
  island.position.y = Math.sin(t * 0.6) * 0.18;
  island.rotation.y = Math.sin(t * 0.15) * 0.04;
  island.rotation.z = Math.sin(t * 0.45 + 1) * 0.015;
  // Waterfall flows: scroll streak texture downward, ripple the sheet
  waterTex.offset.y -= dt * 1.4;
  fall2.material.map.offset.y -= dt * 1.9;
  const pos = fallGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, Math.sin(pos.getY(i) * 3 + t * 6) * 0.04);
  }
  pos.needsUpdate = true;
  // Splash particles
  for (let i = 0; i < splashCount; i++) {
    splashVel[i].y -= 4 * dt;
    splashPos[i*3] += splashVel[i].x * dt;
    splashPos[i*3+1] += splashVel[i].y * dt;
    splashPos[i*3+2] += splashVel[i].z * dt;
    if (splashPos[i*3+1] < -4.75) resetSplash(i);
  }
  splashGeo.attributes.position.needsUpdate = true;
  // Clouds drift slowly, wrapping around
  clouds.forEach((c, i) => {
    c.position.x += dt * (0.25 + i * 0.07);
    if (c.position.x > 14) c.position.x = -14;
  });
  // Day/night blend
  blend += ((isNight ? 1 : 0) - blend) * Math.min(1, dt * 2.5);
  scene.background.lerpColors(DAY.bg, NIGHT.bg, blend);
  scene.fog.color.copy(scene.background);
  hemi.intensity = lerp(DAY.hemi, NIGHT.hemi, blend);
  sun.intensity = lerp(DAY.sun, NIGHT.sun, blend);
  sun.color.lerpColors(DAY.sunColor, NIGHT.sunColor, blend);
  fill.intensity = lerp(DAY.fill, NIGHT.fill, blend);
  renderer.toneMappingExposure = lerp(DAY.exposure, NIGHT.exposure, blend);
  winMat.emissiveIntensity = lerp(DAY.win, NIGHT.win, blend);
  lamp.intensity = lerp(DAY.lamp, NIGHT.lamp, blend);
  starMat.opacity = blend;
  cloudMat.color.lerpColors(DAY.cloud, NIGHT.cloud, blend);
  controls.update();
  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
