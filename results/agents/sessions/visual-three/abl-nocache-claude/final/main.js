import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Renderer / scene / camera — fill the window
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);
window.renderer = renderer;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5d6);
scene.fog = new THREE.Fog(0x87b5d6, 40, 90);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 200);
// Frame the island (roughly 12 wide, 10 tall, centred near y=-1) from a 3/4 view.
camera.position.set(11, 5.5, 13);
camera.lookAt(0, -0.8, 0);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -0.8, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
// Keep the whole island (radius ~6, tip at y~-7) framed at 45 deg FOV:
// zoom range brackets the default distance (~17), polar range keeps the
// camera above/below the horizon enough to see top and underside, and
// panning is off so the target never drifts off-centre.
controls.minDistance = 10;
controls.maxDistance = 24;
controls.minPolarAngle = Math.PI * 0.15;
controls.maxPolarAngle = Math.PI * 0.72;
controls.enablePan = false;
controls.update();

// Soft lighting
const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x6a7a4a, 0.9);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff2d8, 2.2);
sun.position.set(12, 18, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -12; sun.shadow.camera.right = 12;
sun.shadow.camera.top = 12; sun.shadow.camera.bottom = -12;
sun.shadow.camera.near = 2; sun.shadow.camera.far = 50;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun);
const ambient = new THREE.AmbientLight(0xffffff, 0.15);
scene.add(ambient);

// Materials (flat-shaded low-poly look)
const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, metalness: 0, ...opts });
const grassMat = mat(0x5da24a);
const dirtMat = mat(0x8a6a4a);
const rockMat = mat(0x8d8d94);
const rockDarkMat = mat(0x74747c);
const trunkMat = mat(0x6b4a2f);
const pineMat = mat(0x2e7d46);
const pineDarkMat = mat(0x256b3c);
const wallMat = mat(0xe8dcc0);
const roofMat = mat(0xa84a3a);
const chimneyMat = mat(0x9a8f85);
const waterMat = new THREE.MeshStandardMaterial({ color: 0x6ec6e8, flatShading: true, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.85 });
const windowMat = mat(0xffe9a8, { emissive: 0xffc860, emissiveIntensity: 0.35 });
let windowLight = null;
const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1, transparent: true, opacity: 0.95 });

function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

// --- Island: grassy top disc ---
const island = new THREE.Group();
scene.add(island);

// Grass top: a squat cylinder with a slightly irregular, displaced rim.
{
  const geo = new THREE.CylinderGeometry(6, 5.2, 1.2, 24, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 4.5) { // rim vertices only: jitter radially for a hand-cut look
      const a = Math.atan2(z, x);
      const jitter = Math.sin(a * 7 + 1.3) * 0.18 + Math.sin(a * 13) * 0.08;
      pos.setX(i, x + Math.cos(a) * jitter);
      pos.setZ(i, z + Math.sin(a) * jitter);
    }
    if (y > 0.5) pos.setY(i, y + Math.sin(Math.atan2(z, x) * 9) * 0.04); // gentle top undulation
  }
  geo.computeVertexNormals();
  const top = mesh(geo, grassMat, 0, 0, 0);
  island.add(top);
  // Dirt band just under the grass rim.
  const band = mesh(new THREE.CylinderGeometry(5.35, 4.9, 0.5, 24, 1), dirtMat, 0, -0.8, 0);
  island.add(band);
}

// Rocky underside: stacked, shrinking, rotated rock rings tapering to a point.
{
  const layers = [
    { y: -1.6, rTop: 4.9, rBottom: 4.2, h: 1.2 },
    { y: -2.6, rTop: 4.2, rBottom: 3.3, h: 1.2 },
    { y: -3.6, rTop: 3.3, rBottom: 2.3, h: 1.2 },
    { y: -4.5, rTop: 2.3, rBottom: 1.2, h: 1.2 },
    { y: -5.3, rTop: 1.2, rBottom: 0.35, h: 1.0 },
  ];
  layers.forEach((l, i) => {
    const geo = new THREE.CylinderGeometry(l.rTop, l.rBottom, l.h, 10, 1);
    const pos = geo.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      const x = pos.getX(j), z = pos.getZ(j);
      const r = Math.hypot(x, z);
      if (r > 0.1) {
        const a = Math.atan2(z, x);
        const jitter = Math.sin(a * 5 + i * 2.1) * 0.22 + Math.sin(a * 11 + i) * 0.1;
        pos.setX(j, x + Math.cos(a) * jitter);
        pos.setZ(j, z + Math.sin(a) * jitter);
      }
    }
    geo.computeVertexNormals();
    const layer = mesh(geo, i % 2 ? rockDarkMat : rockMat, 0, l.y, 0);
    layer.rotation.y = i * 0.35;
    island.add(layer);
  });
  // Final point.
  const tip = mesh(new THREE.ConeGeometry(0.4, 1.2, 8), rockDarkMat, 0, -6.2, 0);
  tip.rotation.x = Math.PI; // point downward
  island.add(tip);
}

// --- Pine trees (three) ---
function makePine(scale = 1) {
  const tree = new THREE.Group();
  const trunk = mesh(new THREE.CylinderGeometry(0.14, 0.22, 1.2, 7), trunkMat, 0, 0.6, 0);
  tree.add(trunk);
  const tiers = [
    { y: 1.5, r: 1.15, h: 1.6 },
    { y: 2.4, r: 0.9, h: 1.4 },
    { y: 3.2, r: 0.6, h: 1.2 },
  ];
  tiers.forEach((t, i) => {
    const cone = mesh(new THREE.ConeGeometry(t.r, t.h, 8), i % 2 ? pineDarkMat : pineMat, 0, t.y, 0);
    tree.add(cone);
  });
  tree.scale.setScalar(scale);
  return tree;
}
const pineSpots = [
  { x: -3.4, z: -1.6, s: 1.15, rot: 0.4 },
  { x: 3.6, z: -2.2, s: 0.95, rot: 2.1 },
  { x: -2.2, z: 3.2, s: 0.85, rot: 4.0 },
];
pineSpots.forEach(p => {
  const tree = makePine(p.s);
  tree.position.set(p.x, 0.55, p.z); // stand on the grass top
  tree.rotation.y = p.rot;
  island.add(tree);
});

// --- Cottage with chimney ---
{
  const cottage = new THREE.Group();
  const walls = mesh(new THREE.BoxGeometry(2.2, 1.4, 1.8), wallMat, 0, 0.7, 0);
  cottage.add(walls);
  // Pitched roof: two sloped boxes meeting at a ridge.
  const roofL = mesh(new THREE.BoxGeometry(2.6, 0.12, 1.35), roofMat, 0, 1.75, -0.55);
  roofL.rotation.x = 0.62;
  const roofR = mesh(new THREE.BoxGeometry(2.6, 0.12, 1.35), roofMat, 0, 1.75, 0.55);
  roofR.rotation.x = -0.62;
  cottage.add(roofL, roofR);
  // Chimney poking through the roof.
  const chimney = mesh(new THREE.BoxGeometry(0.4, 1.1, 0.4), chimneyMat, 0.65, 2.1, -0.35);
  cottage.add(chimney);
  const chimneyCap = mesh(new THREE.BoxGeometry(0.55, 0.12, 0.55), rockDarkMat, 0.65, 2.7, -0.35);
  cottage.add(chimneyCap);
  // Door and windows.
  const door = mesh(new THREE.BoxGeometry(0.45, 0.85, 0.06), trunkMat, -0.4, 0.43, 0.92);
  const win1 = mesh(new THREE.BoxGeometry(0.4, 0.4, 0.06), windowMat, 0.55, 0.85, 0.92);
  const win2 = mesh(new THREE.BoxGeometry(0.4, 0.4, 0.06), windowMat, -0.55, 0.85, -0.92);
  cottage.add(door, win1, win2);
  // Warm light spilling from the cottage — bright at night, faint by day.
  windowLight = new THREE.PointLight(0xffb85c, 0.4, 7, 1.6);
  windowLight.position.set(0, 1.1, 0);
  cottage.add(windowLight);
  cottage.position.set(2.6, 0.55, 2.4);
  cottage.rotation.y = -0.5;
  island.add(cottage);
}

function makeFallTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#6ec6e8'; g.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 46; i++) { // vertical streaks, brighter = faster-looking flow
    const x = Math.random() * 128, w = 2 + Math.random() * 5, len = 30 + Math.random() * 120;
    g.fillStyle = Math.random() > 0.5 ? 'rgba(230,250,255,0.85)' : 'rgba(40,130,180,0.5)';
    g.fillRect(x, Math.random() * 256, w, len);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function resetDropState(st, randomY = false) {
  st.pos.set(5.55 + Math.random() * 0.7, randomY ? 0.4 - Math.random() * 7 : 0.4, 0.5 + (Math.random() - 0.5) * 0.7);
  st.scale = 0.7 + Math.random() * 0.8;
}

// --- Waterfall pouring off one edge (+x side) ---
const waterfall = new THREE.Group();
{
  // Source pool on the grass edge.
  const pool = mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.15, 12), waterMat, 5.2, 0.6, 0.5);
  waterfall.add(pool);
  // Falling sheet with a scrolling streak texture so the water visibly flows.
  const fallTex = makeFallTexture();
  const fallMat = new THREE.MeshStandardMaterial({
    map: fallTex, color: 0x9fd8f0, flatShading: true, roughness: 0.2,
    transparent: true, opacity: 0.85, side: THREE.DoubleSide,
  });
  const sheet = mesh(new THREE.BoxGeometry(0.9, 7.5, 0.18), fallMat, 5.9, -3.2, 0.5);
  sheet.rotation.z = 0.12;
  waterfall.add(sheet);
  waterfall.userData.fallTex = fallTex;
  // Droplets that fall from the sheet and splash out at the base.
  // One InstancedMesh (1 draw call) instead of 60 individual meshes.
  const dropGeo = new THREE.SphereGeometry(0.05, 6, 5);
  const dropMat = new THREE.MeshStandardMaterial({ color: 0xcfeeff, roughness: 0.15, transparent: true, opacity: 0.9 });
  const drops = new THREE.InstancedMesh(dropGeo, dropMat, 60);
  drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  drops.castShadow = false;
  const dropState = [];
  for (let i = 0; i < 60; i++) {
    const st = { pos: new THREE.Vector3(), speed: 4 + Math.random() * 3, scale: 0.7 + Math.random() * 0.8 };
    resetDropState(st, true);
    dropState.push(st);
  }
  waterfall.add(drops);
  waterfall.userData.drops = drops;
  waterfall.userData.dropState = dropState;
  // Splash rocks at the base.
  [[5.6, -6.6, 0.3], [6.3, -6.7, 0.9], [5.2, -6.5, 1.1]].forEach(([x, y, z]) => {
    const rock = mesh(new THREE.DodecahedronGeometry(0.35, 0), rockMat, x, y, z);
    rock.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    waterfall.add(rock);
  });
  // Drifting mist puffs at the base.
  for (let i = 0; i < 4; i++) {
    const puff = mesh(new THREE.SphereGeometry(0.35 + Math.random() * 0.2, 7, 6), cloudMat, 5.6 + Math.random() * 0.8, -6.9 + Math.random() * 0.3, 0.5 + (Math.random() - 0.5) * 0.8);
    puff.scale.y = 0.5;
    puff.castShadow = false;
    waterfall.add(puff);
  }
}
island.add(waterfall);

// --- Clouds: clusters of flat-shaded spheres ---
function makeCloud(x, y, z, scale = 1) {
  const cloud = new THREE.Group();
  const puffs = [
    [0, 0, 0, 1.1], [1.2, -0.15, 0.2, 0.8], [-1.2, -0.1, -0.1, 0.85],
    [0.5, 0.35, -0.3, 0.7], [-0.5, 0.3, 0.3, 0.65],
  ];
  // One InstancedMesh per cloud (1 draw call) instead of 5 meshes.
  const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), cloudMat, puffs.length);
  inst.castShadow = false;
  const dummy = new THREE.Object3D();
  puffs.forEach(([px, py, pz, r], i) => {
    dummy.position.set(px, py, pz);
    dummy.scale.set(r, r * 0.55, r);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  });
  cloud.add(inst);
  cloud.position.set(x, y, z);
  cloud.scale.setScalar(scale);
  return cloud;
}
const clouds = [
  makeCloud(-11, 4.5, -6, 1.3),
  makeCloud(10, 6, -9, 1.5),
  makeCloud(-8, 7, 7, 1.0),
  makeCloud(12, 3.5, 6, 0.9),
  makeCloud(0, 8.5, -13, 1.6),
];
clouds.forEach(c => scene.add(c));

// --- Stars: a shell of points, faded in at night ---
const starGeo = new THREE.BufferGeometry();
{
  const N = 900, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(70);
    if (v.y < -8) v.y = Math.abs(v.y) + 8; // keep stars above the horizon
    pos.set([v.x, v.y, v.z], i * 3);
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
}
const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, sizeAttenuation: true, transparent: true, opacity: 0, fog: false });
scene.add(new THREE.Points(starGeo, starMat));

// --- Day / Night ---
const DAY = {
  bg: new THREE.Color(0x87b5d6), hemiSky: new THREE.Color(0xcfe8ff), hemiGround: new THREE.Color(0x6a7a4a),
  hemi: 0.9, sun: 2.2, sunColor: new THREE.Color(0xfff2d8), ambient: 0.15,
  cloud: new THREE.Color(0xffffff), cloudOpacity: 0.95, windowGlow: 0.35, windowLight: 0.4, exposure: 1.05,
};
const NIGHT = {
  bg: new THREE.Color(0x0b1026), hemiSky: new THREE.Color(0x33456e), hemiGround: new THREE.Color(0x1a2030),
  hemi: 0.35, sun: 0.35, sunColor: new THREE.Color(0x9db8e8), ambient: 0.06,
  cloud: new THREE.Color(0x8a97b8), cloudOpacity: 0.75, windowGlow: 2.2, windowLight: 14, exposure: 0.95,
};
let nightAmount = 0, nightTarget = 0; // 0 = day, 1 = night; eased toward target each frame
const _c = new THREE.Color();
function applyDayNight(k) {
  scene.background.lerpColors(DAY.bg, NIGHT.bg, k);
  scene.fog.color.copy(scene.background);
  hemi.color.lerpColors(DAY.hemiSky, NIGHT.hemiSky, k);
  hemi.groundColor.lerpColors(DAY.hemiGround, NIGHT.hemiGround, k);
  hemi.intensity = THREE.MathUtils.lerp(DAY.hemi, NIGHT.hemi, k);
  sun.intensity = THREE.MathUtils.lerp(DAY.sun, NIGHT.sun, k);
  sun.color.lerpColors(DAY.sunColor, NIGHT.sunColor, k);
  ambient.intensity = THREE.MathUtils.lerp(DAY.ambient, NIGHT.ambient, k);
  cloudMat.color.lerpColors(DAY.cloud, NIGHT.cloud, k);
  cloudMat.opacity = THREE.MathUtils.lerp(DAY.cloudOpacity, NIGHT.cloudOpacity, k);
  windowMat.emissiveIntensity = THREE.MathUtils.lerp(DAY.windowGlow, NIGHT.windowGlow, k);
  if (windowLight) windowLight.intensity = THREE.MathUtils.lerp(DAY.windowLight, NIGHT.windowLight, k);
  starMat.opacity = k * 0.95;
  renderer.toneMappingExposure = THREE.MathUtils.lerp(DAY.exposure, NIGHT.exposure, k);
}
const dayNightBtn = document.getElementById('dayNight');
dayNightBtn.addEventListener('click', () => {
  nightTarget = nightTarget === 0 ? 1 : 0;
  dayNightBtn.setAttribute('aria-pressed', String(nightTarget === 1));
});
applyDayNight(0);

// Gentle idle animation: island bobbing, waterfall flowing, clouds drifting.
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  // Island bobs gently and rocks almost imperceptibly.
  island.position.y = Math.sin(t * 0.55) * 0.18;
  island.rotation.z = Math.sin(t * 0.4) * 0.012;
  island.rotation.x = Math.sin(t * 0.33 + 1) * 0.01;
  // Waterfall flows: scroll the streak texture and rain droplets down the sheet.
  waterfall.userData.fallTex.offset.y -= dt * 1.6;
  waterMat.opacity = 0.82 + Math.sin(t * 3) * 0.06;
  {
    const dummy = new THREE.Object3D();
    waterfall.userData.dropState.forEach((st, i) => {
      st.pos.y -= st.speed * dt;
      st.pos.x += dt * 0.35; // drift outward as it falls
      if (st.pos.y < -6.9) resetDropState(st);
      dummy.position.copy(st.pos);
      dummy.scale.setScalar(st.scale);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      waterfall.userData.drops.setMatrixAt(i, dummy.matrix);
    });
    waterfall.userData.drops.instanceMatrix.needsUpdate = true;
  }
  // Clouds drift slowly eastward, wrapping around; slight vertical bob.
  clouds.forEach((c, i) => {
    c.position.x += dt * (0.35 + (i % 3) * 0.12);
    c.position.y += Math.sin(t * 0.25 + i * 2.1) * dt * 0.08;
    if (c.position.x > 22) c.position.x = -22;
  });
  // Ease the day/night blend toward its target.
  if (Math.abs(nightTarget - nightAmount) > 0.001) {
    nightAmount += Math.sign(nightTarget - nightAmount) * dt * 0.7;
    nightAmount = THREE.MathUtils.clamp(nightAmount, 0, 1);
    applyDayNight(nightAmount);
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
