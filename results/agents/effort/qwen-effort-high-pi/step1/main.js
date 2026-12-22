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

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 2, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 12;
controls.maxDistance = 90;
controls.maxPolarAngle = Math.PI * 0.55;
controls.update();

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

const waterMat = new THREE.MeshStandardMaterial({
  color: 0x6fc3ef, flatShading: true, roughness: 0.25, metalness: 0.05,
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

// ---------- Animation ----------
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const t = clock.getElapsedTime();

  // Gentle island bob
  island.position.y = Math.sin(t * 0.6) * 0.25;
  island.rotation.y = Math.sin(t * 0.15) * 0.02;

  // Waterfall shimmer
  waterMat.opacity = 0.78 + Math.sin(t * 3) * 0.07;
  foam.scale.y = 0.5 + Math.sin(t * 4) * 0.08;

  // Drifting clouds
  for (const c of clouds) {
    c.position.x += c.userData.speed * 0.016;
    if (c.position.x > 40) c.position.x = -40;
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