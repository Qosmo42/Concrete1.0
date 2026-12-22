import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ---------- Renderer / scene / camera ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
window.renderer = renderer; // exposed so draw calls can be inspected

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5d8);
scene.fog = new THREE.Fog(0x87b5d8, 60, 140);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 500);
camera.position.set(26, 14, 30);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 2, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.maxPolarAngle = Math.PI * 0.55;
controls.minDistance = 12;
controls.maxDistance = 90;
controls.update();

// ---------- Lighting (soft, with shadows) ----------
const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x8a7a5a, 0.9);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff2d9, 2.2);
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
sun.shadow.radius = 4;
scene.add(sun);

const fill = new THREE.DirectionalLight(0xaac4ff, 0.4);
fill.position.set(-20, 10, -15);
scene.add(fill);

// ---------- Helpers ----------
const flat = (color, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, metalness: 0.0, ...extra });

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

// ---------- Floating island ----------
const island = new THREE.Group();
scene.add(island);

// Grassy top: irregular low-poly disc
const grassGeo = new THREE.CylinderGeometry(9, 8.2, 2.2, 9, 1);
jitterGeometry(grassGeo, 0.5);
const grass = new THREE.Mesh(grassGeo, flat(0x5fa845));
grass.position.y = 1.1;
grass.castShadow = true;
grass.receiveShadow = true;
island.add(grass);

// Rocky underside: cone tapering to a point
const rockGeo = new THREE.ConeGeometry(8.4, 14, 9, 3);
jitterGeometry(rockGeo, 0.7);
const rock = new THREE.Mesh(rockGeo, flat(0x7a6a58));
rock.rotation.x = Math.PI; // point down
rock.position.y = -7;
rock.castShadow = true;
rock.receiveShadow = true;
island.add(rock);

// A few embedded rocks on the surface
const rockMat = flat(0x8d8d8d);
for (let i = 0; i < 6; i++) {
  const r = 0.3 + Math.random() * 0.5;
  const g = new THREE.DodecahedronGeometry(r, 0);
  const m = new THREE.Mesh(g, rockMat);
  const a = Math.random() * Math.PI * 2;
  const d = 3 + Math.random() * 4.5;
  m.position.set(Math.cos(a) * d, 2.2 + r * 0.3, Math.sin(a) * d);
  m.rotation.set(Math.random(), Math.random(), Math.random());
  m.castShadow = true;
  m.receiveShadow = true;
  island.add(m);
}

// ---------- Pine trees ----------
function makePineTree(x, z, scale = 1) {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.3, 1.4, 6),
    flat(0x6b4a2b)
  );
  trunk.position.y = 0.7;
  trunk.castShadow = true;
  tree.add(trunk);

  const foliageMat = flat(0x2e6b34);
  const tiers = [
    { r: 1.5, h: 1.8, y: 2.0 },
    { r: 1.15, h: 1.5, y: 3.1 },
    { r: 0.8, h: 1.2, y: 4.1 },
  ];
  for (const t of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 7), foliageMat);
    cone.position.y = t.y;
    cone.castShadow = true;
    cone.receiveShadow = true;
    tree.add(cone);
  }
  tree.position.set(x, 2.2, z);
  tree.scale.setScalar(scale);
  return tree;
}
island.add(makePineTree(-4.5, -3.5, 1.1));
island.add(makePineTree(4.8, -2.2, 0.9));
island.add(makePineTree(-1.5, 5.2, 1.0));

// ---------- Cottage ----------
const cottage = new THREE.Group();

const walls = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 2.8), flat(0xe8d9b5));
walls.position.y = 1.1;
walls.castShadow = true;
walls.receiveShadow = true;
cottage.add(walls);

// Roof: triangular prism via extruded shape
const roofShape = new THREE.Shape();
roofShape.moveTo(-2.1, 0);
roofShape.lineTo(2.1, 0);
roofShape.lineTo(0, 1.5);
roofShape.closePath();
const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 3.8, bevelEnabled: false });
roofGeo.rotateY(Math.PI / 2);
roofGeo.translate(-1.9, 2.2, 0);
const roof = new THREE.Mesh(roofGeo, flat(0xa8432e));
roof.castShadow = true;
roof.receiveShadow = true;
cottage.add(roof);

// Chimney
const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.6, 0.55), flat(0x777777));
chimney.position.set(1.0, 3.2, 0.6);
chimney.castShadow = true;
cottage.add(chimney);

// Door
const door = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.4, 0.1), flat(0x5a3a22));
door.position.set(0, 0.7, 1.42);
cottage.add(door);

// Windows
const winMat = flat(0x9fd4e8, { emissive: 0x334455, emissiveIntensity: 0.4 });
for (const wx of [-1.0, 1.0]) {
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.1), winMat);
  win.position.set(wx, 1.3, 1.42);
  cottage.add(win);
}

// Warm interior light, off during the day
const cottageLight = new THREE.PointLight(0xffa64d, 0, 14, 2);
cottageLight.position.set(0, 1.6, 0);
cottage.add(cottageLight);

cottage.position.set(2.2, 2.2, 2.6);
cottage.rotation.y = -0.5;
island.add(cottage);

// ---------- Waterfall ----------
// Small pond near the edge
const pond = new THREE.Mesh(
  new THREE.CylinderGeometry(1.6, 1.6, 0.25, 10),
  flat(0x3f8fd4, { roughness: 0.2, metalness: 0.1 })
);
pond.position.set(-6.2, 2.25, 3.4);
pond.receiveShadow = true;
island.add(pond);

// Water stream pouring off the edge, with a scrolling streak texture so it looks like it flows
function makeWaterTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#5fb0e8';
  ctx.fillRect(0, 0, 64, 256);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  for (let i = 0; i < 16; i++) {
    const x = Math.random() * 64;
    const y = Math.random() * 256;
    const h = 20 + Math.random() * 60;
    ctx.fillRect(x, y, 2 + Math.random() * 3, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  return tex;
}
const waterTex = makeWaterTexture();
const waterMat = new THREE.MeshStandardMaterial({
  map: waterTex,
  roughness: 0.15,
  metalness: 0.1,
  transparent: true,
  opacity: 0.85,
  flatShading: true,
});
const stream = new THREE.Mesh(new THREE.BoxGeometry(1.1, 12, 0.35), waterMat);
stream.position.set(-7.6, -3.6, 4.2);
stream.rotation.z = 0.12;
island.add(stream);

// Foam at the top lip
const foam = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.3, 0.6), flat(0xeaf6ff));
foam.position.set(-7.3, 2.3, 4.2);
island.add(foam);

// ---------- Clouds ----------
const cloudMat = flat(0xffffff, { roughness: 1 });
const clouds = [];
function makeCloud(x, y, z, s) {
  const cloud = new THREE.Group();
  const puffs = [
    [0, 0, 0, 1.4],
    [1.3, 0.2, 0.3, 1.0],
    [-1.3, 0.1, -0.2, 1.1],
    [0.5, 0.5, -0.4, 0.9],
  ];
  for (const [px, py, pz, pr] of puffs) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(pr, 0), cloudMat);
    puff.position.set(px, py, pz);
    // Clouds float high with no ground beneath, so skip shadow casting to save draw calls.
    cloud.add(puff);
  }
  cloud.position.set(x, y, z);
  cloud.scale.setScalar(s);
  cloud.userData.speed = 0.15 + Math.random() * 0.2;
  scene.add(cloud);
  clouds.push(cloud);
}
makeCloud(-16, 12, -8, 1.2);
makeCloud(14, 15, -12, 1.5);
makeCloud(6, 10, 14, 1.0);
makeCloud(-10, 17, 10, 0.8);

// ---------- Stars (visible at night) ----------
const starGeo = new THREE.BufferGeometry();
const starCount = 900;
const starPos = new Float32Array(starCount * 3);
const tmpDir = new THREE.Vector3();
for (let i = 0; i < starCount; i++) {
  tmpDir.randomDirection().multiplyScalar(160 + Math.random() * 60);
  starPos.set([tmpDir.x, tmpDir.y, tmpDir.z], i * 3);
}
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
const starMat = new THREE.PointsMaterial({
  color: 0xffffff,
  size: 2,
  sizeAttenuation: false,
  transparent: true,
  opacity: 0,
  fog: false,
  depthWrite: false,
});
const stars = new THREE.Points(starGeo, starMat);
scene.add(stars);

// ---------- Day / Night ----------
const skyDay = new THREE.Color(0x87b5d8);
const skyNight = new THREE.Color(0x070d26);
const sunDay = new THREE.Color(0xfff2d9);
const sunNight = new THREE.Color(0x9db4ff);
const winEmissiveDay = new THREE.Color(0x334455);
const winEmissiveNight = new THREE.Color(0xffa64d);
let isNight = false;
let nightMix = 0; // 0 = day, 1 = night; eased toward the target each frame
document.getElementById('dayNight').addEventListener('click', () => {
  isNight = !isNight;
});

// ---------- Animation ----------
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  // Gentle island bob
  island.position.y = Math.sin(t * 0.6) * 0.25;
  island.rotation.y = Math.sin(t * 0.15) * 0.02;

  // Clouds drift slowly
  for (const c of clouds) {
    c.position.x += c.userData.speed * dt;
    if (c.position.x > 30) c.position.x = -30;
    c.position.y += Math.sin(t + c.position.z) * 0.002;
  }

  // Waterfall flows: scroll the streak texture downward
  waterTex.offset.y += dt * 0.7;
  waterMat.opacity = 0.8 + Math.sin(t * 3) * 0.05;

  // Day / night transition
  nightMix += ((isNight ? 1 : 0) - nightMix) * Math.min(1, dt * 2.5);
  scene.background.lerpColors(skyDay, skyNight, nightMix);
  scene.fog.color.copy(scene.background);
  hemi.intensity = THREE.MathUtils.lerp(0.9, 0.12, nightMix);
  sun.intensity = THREE.MathUtils.lerp(2.2, 0.35, nightMix);
  sun.color.lerpColors(sunDay, sunNight, nightMix);
  fill.intensity = THREE.MathUtils.lerp(0.4, 0.08, nightMix);
  starMat.opacity = nightMix;
  winMat.emissive.lerpColors(winEmissiveDay, winEmissiveNight, nightMix);
  winMat.emissiveIntensity = THREE.MathUtils.lerp(0.4, 2.4, nightMix);
  cottageLight.intensity = nightMix * 3;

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