import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ---------- Renderer / scene / camera ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b7d8);
scene.fog = new THREE.Fog(0x87b7d8, 60, 140);

const camera = new THREE.PerspectiveCamera(
  50, window.innerWidth / window.innerHeight, 0.1, 500
);
camera.position.set(26, 14, 30);

// Orbit controls: damped, with zoom + polar limits so the island stays framed.
// Scene is low-poly (~35 meshes + 1 points cloud), well under 100 draw calls;
// renderer is exposed on window for verification via renderer.info.render.calls.
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1, 0);          // aim at the island body
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 16;             // don't let the camera clip into the island
controls.maxDistance = 70;             // don't let it drift out of the fog
controls.maxPolarAngle = Math.PI * 0.52; // stay at/above the horizon line
controls.minPolarAngle = Math.PI * 0.12; // don't go fully overhead
controls.update();

window.renderer = renderer;

// ---------- Lighting (soft, with shadows) ----------
const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x6b5a44, 0.55);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff2d9, 1.6);
sun.position.set(24, 34, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 5;
sun.shadow.camera.far = 120;
sun.shadow.camera.left = -30;
sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30;
sun.shadow.camera.bottom = -30;
sun.shadow.bias = -0.0004;
sun.shadow.radius = 4;
scene.add(sun);

const fill = new THREE.DirectionalLight(0x9db8ff, 0.35);
fill.position.set(-20, 10, -16);
scene.add(fill);

// ---------- Helpers ----------
const flat = (color, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.95, metalness: 0, ...extra });

function shadowed(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

// ---------- Floating island ----------
const island = new THREE.Group();
scene.add(island);

// Grassy top: squat cylinder
const grass = shadowed(new THREE.Mesh(
  new THREE.CylinderGeometry(9, 8.2, 2.2, 9, 1),
  flat(0x5fae4a)
));
grass.position.y = 1.1;
island.add(grass);

// Rocky underside: inverted cone tapering to a point
const rock = shadowed(new THREE.Mesh(
  new THREE.ConeGeometry(8.2, 13, 9, 3),
  flat(0x7a6a58)
));
rock.rotation.x = Math.PI; // point down
rock.position.y = -5.5;
island.add(rock);

// A couple of rock chunks hanging off the underside for character
const chunkGeo = new THREE.DodecahedronGeometry(1.1, 0);
[[-4.5, -6.5, 2.5], [3.8, -8.5, -3], [1.5, -10.5, 4.2]].forEach((p, i) => {
  const c = shadowed(new THREE.Mesh(chunkGeo, flat(0x6d5d4c)));
  c.position.set(...p);
  c.scale.setScalar(0.7 + i * 0.25);
  c.rotation.set(i, i * 2, 0);
  island.add(c);
});

// ---------- Pine trees ----------
function makePineTree(x, z, scale = 1) {
  const tree = new THREE.Group();
  const trunk = shadowed(new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.3, 1.4, 6),
    flat(0x6e4a2b)
  ));
  trunk.position.y = 0.7;
  tree.add(trunk);

  const foliageMat = flat(0x2f7d3a);
  const tiers = [
    { r: 1.5, h: 1.8, y: 2.0 },
    { r: 1.15, h: 1.5, y: 3.1 },
    { r: 0.8, h: 1.2, y: 4.1 },
  ];
  for (const t of tiers) {
    const cone = shadowed(new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 7), foliageMat));
    cone.position.y = t.y;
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

const walls = shadowed(new THREE.Mesh(
  new THREE.BoxGeometry(3.4, 2.2, 2.8),
  flat(0xd9c39a)
));
walls.position.y = 1.1;
cottage.add(walls);

// Prism roof
const roof = shadowed(new THREE.Mesh(
  new THREE.CylinderGeometry(0, 2.5, 1.6, 4, 1),
  flat(0xa8452e)
));
roof.rotation.y = Math.PI / 4;
roof.scale.set(1.15, 1, 0.95);
roof.position.y = 2.9;
cottage.add(roof);

// Chimney
const chimney = shadowed(new THREE.Mesh(
  new THREE.BoxGeometry(0.55, 1.6, 0.55),
  flat(0x8a8378)
));
chimney.position.set(1.0, 3.4, 0.6);
cottage.add(chimney);

// Door
const door = shadowed(new THREE.Mesh(
  new THREE.BoxGeometry(0.8, 1.4, 0.1),
  flat(0x5a3a22)
), false, false);
door.position.set(0, 0.7, 1.42);
cottage.add(door);

// Windows (glow at night)
const windowMat = new THREE.MeshStandardMaterial({
  color: 0x3a3f52, flatShading: true, roughness: 0.4,
  emissive: 0xffb347, emissiveIntensity: 0,
});
const windowGeo = new THREE.BoxGeometry(0.7, 0.7, 0.08);
const winFront = new THREE.Mesh(windowGeo, windowMat);
winFront.position.set(-1.0, 1.3, 1.42);
cottage.add(winFront);
const winSide = new THREE.Mesh(windowGeo, windowMat);
winSide.rotation.y = Math.PI / 2;
winSide.position.set(1.72, 1.3, -0.4);
cottage.add(winSide);

// Warm interior light, only on at night
const cottageLight = new THREE.PointLight(0xffa64d, 0, 12, 2);
cottageLight.position.set(0, 1.4, 0);
cottage.add(cottageLight);

cottage.position.set(2.2, 2.2, 2.6);
cottage.rotation.y = -0.5;
island.add(cottage);

// ---------- Waterfall ----------
// Small pond at the edge, water sheet pouring off the island
const pond = shadowed(new THREE.Mesh(
  new THREE.CylinderGeometry(1.6, 1.6, 0.25, 10),
  flat(0x3f8fd4, { roughness: 0.3, metalness: 0.1 })
), false, true);
pond.position.set(-6.2, 2.25, 3.4);
island.add(pond);

// Flowing water texture: vertical streaks on a canvas, scrolled over time
function makeFlowTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#6fc3ef';
  g.fillRect(0, 0, 64, 256);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 14; i++) {
    const x = Math.random() * 64;
    const y = Math.random() * 256;
    const h = 20 + Math.random() * 60;
    g.fillRect(x, y, 2 + Math.random() * 3, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  return tex;
}
const flowTex = makeFlowTexture();

const waterMat = new THREE.MeshStandardMaterial({
  color: 0xffffff, map: flowTex, flatShading: true, roughness: 0.25, metalness: 0.05,
  transparent: true, opacity: 0.85,
});
const fall = new THREE.Mesh(new THREE.BoxGeometry(1.5, 11, 0.35), waterMat);
fall.position.set(-7.6, -3.2, 3.4);
fall.rotation.z = 0.06;
island.add(fall);

// Foam at the base of the falls
const foam = new THREE.Mesh(
  new THREE.SphereGeometry(0.9, 6, 5),
  new THREE.MeshStandardMaterial({ color: 0xeaf7ff, flatShading: true, transparent: true, opacity: 0.8 })
);
foam.position.set(-7.7, -8.6, 3.4);
foam.scale.set(1.4, 0.5, 1.4);
island.add(foam);

// ---------- Clouds ----------
const cloudMat = new THREE.MeshStandardMaterial({
  color: 0xffffff, flatShading: true, roughness: 1, transparent: true, opacity: 0.92,
});
const clouds = [];
function makeCloud(x, y, z, s) {
  const cloud = new THREE.Group();
  const puffs = [
    [0, 0, 0, 1.6], [1.5, 0.2, 0.3, 1.1], [-1.5, 0.1, -0.2, 1.2], [0.6, 0.6, -0.5, 0.9],
  ];
  for (const [px, py, pz, pr] of puffs) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(pr, 0), cloudMat);
    puff.position.set(px, py, pz);
    cloud.add(puff);
  }
  cloud.position.set(x, y, z);
  cloud.scale.setScalar(s);
  cloud.userData.speed = 0.4 + Math.random() * 0.5;
  scene.add(cloud);
  clouds.push(cloud);
}
makeCloud(-16, 12, -8, 1.4);
makeCloud(14, 16, -14, 1.8);
makeCloud(6, 9, 16, 1.1);
makeCloud(-10, 18, 12, 1.3);

// ---------- Stars (visible at night) ----------
const starGeo = new THREE.BufferGeometry();
const starCount = 600;
const starPos = new Float32Array(starCount * 3);
for (let i = 0; i < starCount; i++) {
  // Random points on a large sphere, upper hemisphere bias
  const theta = Math.random() * Math.PI * 2;
  const phi = Math.acos(Math.random() * 0.9); // keep them mostly above horizon
  const r = 160;
  starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
  starPos[i * 3 + 1] = r * Math.cos(phi) + 10;
  starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
}
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
const starMat = new THREE.PointsMaterial({
  color: 0xffffff, size: 1.6, sizeAttenuation: false,
  transparent: true, opacity: 0, fog: false,
});
const stars = new THREE.Points(starGeo, starMat);
scene.add(stars);

// ---------- Day / Night toggle ----------
const DAY = {
  sky: new THREE.Color(0x87b7d8),
  hemiSky: new THREE.Color(0xbfe3ff),
  hemiGround: new THREE.Color(0x6b5a44),
  hemiIntensity: 0.55,
  sunColor: new THREE.Color(0xfff2d9),
  sunIntensity: 1.6,
  fillIntensity: 0.35,
  cloudOpacity: 0.92,
  starOpacity: 0,
  windowGlow: 0,
  cottageLight: 0,
};
const NIGHT = {
  sky: new THREE.Color(0x0a1030),
  hemiSky: new THREE.Color(0x2a3a66),
  hemiGround: new THREE.Color(0x141a2a),
  hemiIntensity: 0.18,
  sunColor: new THREE.Color(0x8fa8ff), // moonlight
  sunIntensity: 0.35,
  fillIntensity: 0.08,
  cloudOpacity: 0.35,
  starOpacity: 1,
  windowGlow: 1.6,
  cottageLight: 2.2,
};

let isNight = false;
let blend = 0; // 0 = day, 1 = night; eased toward target each frame

const button = document.createElement('button');
button.textContent = 'Day / Night';
button.style.cssText = [
  'position:fixed', 'top:16px', 'left:16px', 'z-index:10',
  'padding:10px 18px', 'font:600 14px system-ui,sans-serif',
  'color:#fff', 'background:rgba(20,30,50,0.75)',
  'border:1px solid rgba(255,255,255,0.35)', 'border-radius:8px',
  'cursor:pointer', 'backdrop-filter:blur(4px)',
].join(';');
button.addEventListener('click', () => { isNight = !isNight; });
document.body.appendChild(button);

const lerp = (a, b, t) => a + (b - a) * t;

function applyDayNight(t) {
  scene.background.lerpColors(DAY.sky, NIGHT.sky, t);
  scene.fog.color.copy(scene.background);
  hemi.color.lerpColors(DAY.hemiSky, NIGHT.hemiSky, t);
  hemi.groundColor.lerpColors(DAY.hemiGround, NIGHT.hemiGround, t);
  hemi.intensity = lerp(DAY.hemiIntensity, NIGHT.hemiIntensity, t);
  sun.color.lerpColors(DAY.sunColor, NIGHT.sunColor, t);
  sun.intensity = lerp(DAY.sunIntensity, NIGHT.sunIntensity, t);
  fill.intensity = lerp(DAY.fillIntensity, NIGHT.fillIntensity, t);
  cloudMat.opacity = lerp(DAY.cloudOpacity, NIGHT.cloudOpacity, t);
  starMat.opacity = lerp(DAY.starOpacity, NIGHT.starOpacity, t);
  windowMat.emissiveIntensity = lerp(DAY.windowGlow, NIGHT.windowGlow, t);
  cottageLight.intensity = lerp(DAY.cottageLight, NIGHT.cottageLight, t);
}

// ---------- Animation ----------
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  // Gentle island bob
  island.position.y = Math.sin(t * 0.6) * 0.25;
  island.rotation.y = Math.sin(t * 0.15) * 0.02;

  // Waterfall flow: scroll the streak texture downward + shimmer
  flowTex.offset.y = (flowTex.offset.y - dt * 0.9) % 1;
  waterMat.opacity = 0.78 + Math.sin(t * 3) * 0.07;
  foam.scale.y = 0.5 + Math.sin(t * 4) * 0.08;

  // Drifting clouds
  for (const c of clouds) {
    c.position.x += c.userData.speed * dt;
    if (c.position.x > 40) c.position.x = -40;
  }

  // Ease day/night blend
  const target = isNight ? 1 : 0;
  if (Math.abs(blend - target) > 0.001) {
    blend += (target - blend) * Math.min(dt * 2.5, 1);
    applyDayNight(blend);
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