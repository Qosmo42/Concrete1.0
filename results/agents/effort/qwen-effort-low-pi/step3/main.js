import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ---------- Renderer / scene / camera ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
window.renderer = renderer; // exposed for draw-call inspection;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5d8);
scene.fog = new THREE.Fog(0x87b5d8, 60, 140);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 500);
camera.position.set(26, 14, 30);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 2, 0);
controls.enableDamping = true;
controls.minDistance = 12;
controls.maxDistance = 90;
controls.maxPolarAngle = Math.PI * 0.62;
controls.update();

// ---------- Lighting ----------
const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x6a5a44, 0.7);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff2d8, 2.2);
sun.position.set(25, 40, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 5;
sun.shadow.camera.far = 120;
sun.shadow.camera.left = -30;
sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30;
sun.shadow.camera.bottom = -30;
sun.shadow.bias = -0.0005;
scene.add(sun);

const fill = new THREE.DirectionalLight(0x9db8ff, 0.35);
fill.position.set(-20, 10, -25);
scene.add(fill);

// ---------- Helpers ----------
const windowMaterials = [];
let cottageInteriorLight = null;

function jitterGeometry(geo, amount) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + (Math.random() - 0.5) * amount,
      pos.getY(i) + (Math.random() - 0.5) * amount,
      pos.getZ(i) + (Math.random() - 0.5) * amount
    );
  }
  geo.computeVertexNormals();
  return geo;
}

const mat = (color, opts = {}) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, metalness: 0, ...opts });

// ---------- Island ----------
const island = new THREE.Group();
scene.add(island);

// Grassy top: flattened, jittered cylinder
const grassGeo = new THREE.CylinderGeometry(9, 8, 2.2, 9, 1);
jitterGeometry(grassGeo, 0.5);
const grass = new THREE.Mesh(grassGeo, mat(0x5fa03c));
grass.position.y = 1.1;
grass.castShadow = true;
grass.receiveShadow = true;
island.add(grass);

// Rocky underside: cone tapering to a point, jittered
const rockGeo = new THREE.ConeGeometry(8.2, 14, 9, 4);
jitterGeometry(rockGeo, 0.7);
const rock = new THREE.Mesh(rockGeo, mat(0x7a6a58));
rock.rotation.x = Math.PI; // point down
rock.position.y = -7;
rock.castShadow = true;
rock.receiveShadow = true;
island.add(rock);

// A few embedded rocks on the surface
const rockMat = mat(0x8a8073);
for (let i = 0; i < 5; i++) {
  const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4 + Math.random() * 0.5, 0), rockMat);
  const a = Math.random() * Math.PI * 2;
  const d = 3 + Math.random() * 4.5;
  r.position.set(Math.cos(a) * d, 2.2, Math.sin(a) * d);
  r.rotation.set(Math.random(), Math.random(), Math.random());
  r.castShadow = true;
  r.receiveShadow = true;
  island.add(r);
}

// ---------- Pine trees ----------
function makePineTree(x, z, scale = 1) {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.2, 6), mat(0x6b4a2f));
  trunk.position.y = 0.6;
  trunk.castShadow = true;
  tree.add(trunk);

  const foliageMat = mat(0x2e6b34);
  const tiers = [
    { r: 1.5, h: 1.8, y: 1.9 },
    { r: 1.15, h: 1.5, y: 3.0 },
    { r: 0.8, h: 1.2, y: 3.95 },
  ];
  for (const t of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 7), foliageMat);
    cone.position.y = t.y;
    cone.castShadow = true;
    cone.receiveShadow = true;
    tree.add(cone);
  }
  tree.position.set(x, 2.1, z);
  tree.scale.setScalar(scale);
  tree.rotation.y = Math.random() * Math.PI;
  return tree;
}
island.add(makePineTree(-4.5, -3.5, 1.1));
island.add(makePineTree(4.8, -2.2, 0.9));
island.add(makePineTree(-2.0, 4.6, 1.0));

// ---------- Cottage ----------
function makeCottage() {
  const cottage = new THREE.Group();

  const walls = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.0, 2.6), mat(0xd9c39a));
  walls.position.y = 1.0;
  walls.castShadow = true;
  walls.receiveShadow = true;
  cottage.add(walls);

  // Roof: prism via extruded triangle
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-1.9, 0);
  roofShape.lineTo(1.9, 0);
  roofShape.lineTo(0, 1.3);
  roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 3.0, bevelEnabled: false });
  roofGeo.translate(0, 0, -1.5);
  const roof = new THREE.Mesh(roofGeo, mat(0x9c4a2f));
  roof.position.y = 2.0;
  roof.castShadow = true;
  roof.receiveShadow = true;
  cottage.add(roof);

  // Chimney
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.5), mat(0x77706a));
  chimney.position.set(1.0, 3.0, 0.6);
  chimney.castShadow = true;
  cottage.add(chimney);

  // Door
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.2, 0.08), mat(0x5a3a22));
  door.position.set(0, 0.6, 1.32);
  cottage.add(door);

  // Windows
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x9fd4e8,
    emissive: 0x000000,
    flatShading: true,
    roughness: 0.3,
  });
  windowMaterials.push(winMat);
  const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.08), winMat);
  w1.position.set(-1.0, 1.2, 1.32);
  cottage.add(w1);
  const w2 = w1.clone();
  w2.position.set(1.62, 1.2, 0);
  w2.rotation.y = Math.PI / 2;
  cottage.add(w2);

  // Warm interior light, off during the day
  const interior = new THREE.PointLight(0xffb35c, 0, 8, 2);
  interior.position.set(0, 1.4, 0);
  cottage.add(interior);
  cottageInteriorLight = interior;

  return cottage;
}
const cottage = makeCottage();
cottage.position.set(2.2, 2.1, 2.6);
cottage.rotation.y = -0.5;
island.add(cottage);

// ---------- Stars ----------
const starGeo = new THREE.BufferGeometry();
const starPositions = new Float32Array(600 * 3);
for (let i = 0; i < 600; i++) {
  // Random points on a large sphere shell, kept above the horizon
  const theta = Math.random() * Math.PI * 2;
  const phi = Math.acos(2 * Math.random() - 1);
  const r = 120 + Math.random() * 40;
  starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
  starPositions[i * 3 + 1] = Math.abs(r * Math.cos(phi)) * 0.9 + 5;
  starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
}
starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
const starMat = new THREE.PointsMaterial({
  color: 0xffffff,
  size: 0.7,
  sizeAttenuation: true,
  transparent: true,
  opacity: 0,
  depthWrite: false,
});
const stars = new THREE.Points(starGeo, starMat);
scene.add(stars);

// ---------- Day / Night ----------
let isNight = false;

function applyDayNight() {
  if (isNight) {
    scene.background.set(0x0a1030);
    scene.fog.color.set(0x0a1030);
    hemi.intensity = 0.15;
    hemi.color.set(0x334477);
    sun.intensity = 0.35;
    sun.color.set(0x8899ff);
    fill.intensity = 0.1;
    starMat.opacity = 1;
    for (const m of windowMaterials) {
      m.color.set(0xffd9a0);
      m.emissive.set(0xffa640);
      m.emissiveIntensity = 1.2;
    }
    if (cottageInteriorLight) cottageInteriorLight.intensity = 6;
  } else {
    scene.background.set(0x87b5d8);
    scene.fog.color.set(0x87b5d8);
    hemi.intensity = 0.7;
    hemi.color.set(0xbfd9ff);
    sun.intensity = 2.2;
    sun.color.set(0xfff2d8);
    fill.intensity = 0.35;
    starMat.opacity = 0;
    for (const m of windowMaterials) {
      m.color.set(0x9fd4e8);
      m.emissive.set(0x000000);
      m.emissiveIntensity = 1;
    }
    if (cottageInteriorLight) cottageInteriorLight.intensity = 0;
  }
}

document.getElementById('dayNightBtn').addEventListener('click', () => {
  isNight = !isNight;
  applyDayNight();
});

// ---------- Waterfall ----------
// Pond at the edge
const pond = new THREE.Mesh(
  new THREE.CylinderGeometry(1.6, 1.6, 0.25, 12),
  mat(0x3f8fd4, { roughness: 0.2, metalness: 0.1 })
);
pond.position.set(-6.2, 2.25, 1.8);
pond.receiveShadow = true;
island.add(pond);

// Stream of falling water: thin box, animated via texture offset
const waterCanvas = document.createElement('canvas');
waterCanvas.width = 32;
waterCanvas.height = 128;
const wctx = waterCanvas.getContext('2d');
const grad = wctx.createLinearGradient(0, 0, 0, 128);
grad.addColorStop(0, 'rgba(190,225,255,0.95)');
grad.addColorStop(0.5, 'rgba(120,180,235,0.85)');
grad.addColorStop(1, 'rgba(190,225,255,0.9)');
wctx.fillStyle = grad;
wctx.fillRect(0, 0, 32, 128);
wctx.fillStyle = 'rgba(255,255,255,0.55)';
for (let i = 0; i < 14; i++) {
  wctx.fillRect(Math.random() * 28, Math.random() * 128, 2, 8 + Math.random() * 14);
}
const waterTex = new THREE.CanvasTexture(waterCanvas);
waterTex.wrapS = THREE.RepeatWrapping;
waterTex.wrapT = THREE.RepeatWrapping;
waterTex.repeat.set(1, 3);

const fallMat = new THREE.MeshStandardMaterial({
  map: waterTex,
  transparent: true,
  opacity: 0.9,
  side: THREE.DoubleSide,
  roughness: 0.3,
});
const fall = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 13), fallMat);
fall.position.set(-7.6, -4.2, 1.8);
fall.rotation.y = Math.PI / 2 + 0.25;
island.add(fall);

// Splash foam at the bottom of the fall
const foam = new THREE.Mesh(
  new THREE.SphereGeometry(0.9, 8, 6),
  new THREE.MeshStandardMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.7, flatShading: true })
);
foam.position.set(-7.9, -10.4, 1.8);
foam.scale.set(1.4, 0.5, 1.4);
island.add(foam);

// ---------- Clouds ----------
const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1 });
const clouds = [];
function makeCloud(x, y, z, s) {
  const cloud = new THREE.Group();
  const puffs = 3 + Math.floor(Math.random() * 3);
  for (let i = 0; i < puffs; i++) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9 + Math.random() * 0.7, 0), cloudMat);
    puff.position.set((i - puffs / 2) * 1.1 + Math.random() * 0.5, Math.random() * 0.5, Math.random() * 0.8);
    cloud.add(puff);
  }
  cloud.position.set(x, y, z);
  cloud.scale.setScalar(s);
  cloud.userData.speed = 0.15 + Math.random() * 0.25;
  scene.add(cloud);
  clouds.push(cloud);
}
makeCloud(-16, 12, -10, 1.6);
makeCloud(14, 16, -14, 2.0);
makeCloud(18, 9, 8, 1.3);
makeCloud(-12, 18, 12, 1.7);
makeCloud(0, 22, -20, 2.4);

// ---------- Animation ----------
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = clock.getDelta();
  const t = clock.elapsedTime;

  // Gentle island bob
  island.position.y = Math.sin(t * 0.6) * 0.25;
  island.rotation.y = Math.sin(t * 0.15) * 0.02;

  // Waterfall flow
  waterTex.offset.y = (waterTex.offset.y - dt * 0.8) % 1;

  // Drifting clouds
  for (const c of clouds) {
    c.position.x += c.userData.speed * dt;
    if (c.position.x > 40) c.position.x = -40;
  }

  // Star twinkle at night
  if (isNight) {
    starMat.opacity = 0.75 + Math.sin(t * 2.3) * 0.15 + Math.sin(t * 5.7) * 0.1;
  }

  controls.update();
  renderer.render(scene, camera);
}
animate();

// ---------- Resize ----------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
