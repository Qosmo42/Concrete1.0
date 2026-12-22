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
scene.background = new THREE.Color(0x87b5d6);
scene.fog = new THREE.Fog(0x87b5d6, 45, 110);

const camera = new THREE.PerspectiveCamera(50, innerWidth/innerHeight, 0.1, 300);
camera.position.set(15, 7.5, 17);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -1.2, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.enablePan = false; // keep island centred
controls.minDistance = 12;  // outside island radius (6.3) + margin
controls.maxDistance = 35;  // island still fills frame at FOV 50
controls.minPolarAngle = Math.PI * 0.15; // don't go straight overhead
controls.maxPolarAngle = Math.PI * 0.7;  // see underside, but not from below
controls.update();
window.controls = controls;

// Soft lighting
const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x6a7a4a, 1.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d0, 2.2);
sun.position.set(12, 20, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left=-14; sun.shadow.camera.right=14;
sun.shadow.camera.top=14; sun.shadow.camera.bottom=-14;
sun.shadow.camera.near=1; sun.shadow.camera.far=60;
sun.shadow.bias = -0.0005;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xaaccee, 0.4);
fill.position.set(-10, 6, -12); scene.add(fill);

const island = new THREE.Group(); scene.add(island);
const TOP_Y = 0.3; // grass surface

function mat(color, opts={}) { return new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, flatShading: true, ...opts }); }
function mesh(geo, material, x=0,y=0,z=0, parent=island) {
  const m = new THREE.Mesh(geo, material); m.position.set(x,y,z);
  m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}

// --- Grassy top ---
const grass = mesh(new THREE.CylinderGeometry(6.3, 5.6, 0.6, 24, 1), mat(0x5da244), 0, 0, 0);
grass.geometry.computeVertexNormals();
// Dirt rim just below grass
mesh(new THREE.CylinderGeometry(5.6, 5.2, 0.5, 24, 1), mat(0x8a6a45), 0, -0.5, 0);

// --- Rocky underside tapering to a point (lathe, jittered) ---
{
  const pts = [];
  const profile = [[5.2, -0.7],[5.0,-1.5],[4.4,-2.8],[3.6,-4.2],[2.7,-5.6],[1.8,-7.0],[0.9,-8.2],[0.0,-9.2]];
  for (const [r,y] of profile) pts.push(new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, 20);
  // jitter vertices (except axis point) for low-poly rock
  const pos = geo.attributes.position;
  for (let i=0;i<pos.count;i++){
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    if (Math.hypot(x,z) < 0.01) continue;
    const n = Math.sin(x*12.9898 + y*78.233 + z*37.719) * 43758.5453;
    const j = (n - Math.floor(n) - 0.5) * 0.35;
    const s = 1 + j * 0.12;
    pos.setX(i, x*s); pos.setZ(i, z*s);
  }
  geo.computeVertexNormals();
  const rock = mesh(geo, mat(0x8d8578), 0, 0, 0);
  rock.castShadow = true; rock.receiveShadow = true;
  // a few protruding rocks
  for (const [x,y,z,s] of [[3.2,-2.2,1.5,0.7],[-3.5,-3.0,-1.0,0.9],[0.5,-4.5,3.0,0.6],[-1.5,-5.5,-2.5,0.7]]) {
    const r = mesh(new THREE.DodecahedronGeometry(s,0), mat(0x7d7568), x,y,z);
    r.castShadow = false; // save shadow-pass draw calls
    r.rotation.set(Math.random()*3, Math.random()*3, Math.random()*3);
  }
}

// --- Pine trees (3) ---
function pine(x, z, scale=1) {
  const g = new THREE.Group(); g.position.set(x, TOP_Y, z); g.scale.setScalar(scale); island.add(g);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18,0.28,1.2,7), mat(0x6b4a2f));
  trunk.position.y = 0.6; trunk.castShadow = true; g.add(trunk);
  const layers = [[1.5,1.6,1.3],[1.15,1.4,2.4],[0.75,1.3,3.4]];
  for (const [r,h,y] of layers) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(r,h,8), mat(0x2e6b34));
    c.position.y = y; c.castShadow = true; g.add(c);
  }
  return g;
}
pine(-3.2, -2.2, 1.15);
pine(3.8, -2.8, 0.95);
pine(-4.2, 2.6, 0.85);

// --- Cottage with chimney ---
let windowMats = [];
{
  const g = new THREE.Group(); g.position.set(-1.2, TOP_Y, 2.8); g.rotation.y = 0.5; island.add(g);
  const walls = new THREE.Mesh(new THREE.BoxGeometry(2.6,1.6,2.0), mat(0xe8dcc0));
  walls.position.y=0.8; walls.castShadow=walls.receiveShadow=true; g.add(walls);
  // roof: triangular prism via extruded triangle
  const shape = new THREE.Shape();
  shape.moveTo(-1.7,0); shape.lineTo(1.7,0); shape.lineTo(0,1.2); shape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: 2.4, bevelEnabled: false });
  roofGeo.translate(0,0,-1.2);
  const roof = new THREE.Mesh(roofGeo, mat(0xa44436));
  roof.position.y=1.6; roof.castShadow=true; g.add(roof);
  // door & windows
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.55,1.0,0.08), mat(0x6b4a2f));
  door.position.set(0,0.5,1.02); g.add(door);
  for (const x of [-0.85, 0.85]) {
    const wm = mat(0xffe9a0, { emissive: 0xffc94d, emissiveIntensity: 0.6 });
    windowMats.push(wm);
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.5,0.5,0.08), wm);
    w.position.set(x, 1.0, 1.02); g.add(w);
  }
  const cottageLight = new THREE.PointLight(0xffc94d, 0, 8, 1.5);
  cottageLight.position.set(0, 1.2, 1.6); g.add(cottageLight);
  g.userData.cottageLight = cottageLight;
  // chimney
  const chim = new THREE.Mesh(new THREE.BoxGeometry(0.45,1.4,0.45), mat(0x9a8f85));
  chim.position.set(0.9, 2.3, -0.5); chim.castShadow=true; g.add(chim);
  // smoke
  const smokeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, roughness: 1 });
  for (let i=0;i<5;i++){
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.22+i*0.05, 8, 6), smokeMat.clone());
    s.position.set(0.9, 3.1+i*0.45, -0.5); s.userData.phase = i*0.2; g.add(s);
    g.userData['smoke'+i] = s;
  }
  g.userData.isCottage = true;
  island.userData.cottage = g;
}

// --- Waterfall off +X edge ---
let waterfallMat;
{
  // small pool on top at edge
  const pool = mesh(new THREE.CylinderGeometry(0.9,0.9,0.12,16), mat(0x4db8d8, { roughness: 0.3 }), 5.4, TOP_Y+0.02, 0);
  pool.castShadow = false;
  // animated striped texture
  const c = document.createElement('canvas'); c.width=64; c.height=128;
  const ctx = c.getContext('2d');
  ctx.fillStyle='#7fd4e8'; ctx.fillRect(0,0,64,128);
  ctx.fillStyle='rgba(255,255,255,0.85)';
  for (let y=0;y<128;y+=16) ctx.fillRect(8+(y/16%2)*24, y, 8, 16);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(1,3);
  waterfallMat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, opacity: 0.85, roughness: 0.2, side: THREE.DoubleSide });
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 8.5, 1, 8), waterfallMat);
  fall.position.set(6.15, -3.9, 0); fall.rotation.y = Math.PI/2; // facing outward (+X)
  // taper illusion: keep plane, add mist at bottom
  island.add(fall);
  const mist = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), new THREE.MeshStandardMaterial({ color:0xffffff, transparent:true, opacity:0.45 }));
  mist.scale.set(1.2,0.5,1.2); mist.position.set(6.3, -7.2, 0); island.add(mist);
  island.userData.mist = mist;
}

// --- Clouds ---
const clouds = [];
function cloud(x,y,z,scale=1){
  const g = new THREE.Group(); g.position.set(x,y,z); g.scale.setScalar(scale); scene.add(g);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, transparent: true, opacity: 0.95 });
  for (const [dx,dy,dz,r] of [[0,0,0,1.4],[-1.3,-0.1,0.2,1.0],[1.3,-0.1,-0.2,1.1],[0.4,0.5,-0.3,0.9],[-0.5,0.4,0.3,0.8]]) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), m);
    s.position.set(dx,dy,dz); s.castShadow = false; g.add(s);
  }
  clouds.push(g); return g;
}
cloud(-14, 4, -8, 1.4); cloud(13, 6, -12, 1.2); cloud(-10, 7, 10, 1.0);
cloud(16, 3, 8, 0.9); cloud(0, 9, -18, 1.6);

// Decorative grass tufts / flowers (small, non-essential)
for (let i=0;i<8;i++){
  const a = Math.random()*Math.PI*2, r = 1.5 + Math.random()*4.2;
  const x = Math.cos(a)*r, z = Math.sin(a)*r;
  if (Math.hypot(x+1.2, z-2.8) < 2.2 || Math.hypot(x-5.4, z) < 1.4) continue;
  const tuft = mesh(new THREE.ConeGeometry(0.12, 0.5, 5), mat(Math.random()<0.2?0xe86a8a:0x4a8f3a), x, TOP_Y+0.25, z);
  tuft.castShadow = false;
}

// --- Stars (visible at night) ---
let starMat;
{
  const N = 700, positions = new Float32Array(N*3);
  for (let i=0;i<N;i++){
    const v = new THREE.Vector3().randomDirection();
    if (v.y < -0.15) v.y = Math.abs(v.y) + 0.1;
    v.normalize().multiplyScalar(85 + Math.random()*15);
    positions.set([v.x, v.y, v.z], i*3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  scene.add(new THREE.Points(geo, starMat));
}

// --- Day / Night toggle (smoothly interpolated) ---
let isNight = false, nightMix = 0; // 0 = day, 1 = night
const daySky = new THREE.Color(0x87b5d6), nightSky = new THREE.Color(0x0b1026);
const daySun = new THREE.Color(0xfff2d0), nightSun = new THREE.Color(0x9db8ff);
document.getElementById('dayNightBtn').addEventListener('click', () => { isNight = !isNight; });

const clock = new THREE.Clock();
function animate(){
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  // Waterfall flows downward
  if (waterfallMat.map) waterfallMat.map.offset.y = -t * 1.2;
  // Clouds drift slowly (+X, wrap around)
  for (const c of clouds) { c.position.x += dt * 0.8; if (c.position.x > 32) c.position.x = -32; }
  // Day/night blend
  nightMix += ((isNight ? 1 : 0) - nightMix) * Math.min(1, dt * 2.5);
  if (Math.abs((isNight ? 1 : 0) - nightMix) < 0.001) nightMix = isNight ? 1 : 0;
  scene.background.lerpColors(daySky, nightSky, nightMix);
  scene.fog.color.copy(scene.background);
  hemi.intensity = THREE.MathUtils.lerp(1.1, 0.25, nightMix);
  sun.intensity = THREE.MathUtils.lerp(2.2, 0.55, nightMix);
  sun.color.lerpColors(daySun, nightSun, nightMix);
  fill.intensity = THREE.MathUtils.lerp(0.4, 0.15, nightMix);
  starMat.opacity = nightMix;
  for (const wm of windowMats) wm.emissiveIntensity = THREE.MathUtils.lerp(0.6, 2.6, nightMix);
  const cottage = island.userData.cottage;
  if (cottage?.userData.cottageLight) cottage.userData.cottageLight.intensity = nightMix * 2.2;
  if (cottage) for (let i=0;i<5;i++){
    const s = cottage.userData['smoke'+i]; if (!s) continue;
    const p = ((t*0.25 + s.userData.phase) % 1);
    s.position.y = 3.1 + p*1.6; s.position.x = 0.9 + p*0.6;
    s.material.opacity = 0.7*(1-p); s.scale.setScalar(1+p*1.2);
  }
  if (island.userData.mist) island.userData.mist.material.opacity = 0.35 + Math.sin(t*3)*0.1;
  island.position.y = Math.sin(t*0.5)*0.15; // gentle float
  controls.update();
  renderer.render(scene, camera);
}
animate();

addEventListener('resize', () => {
  camera.aspect = innerWidth/innerHeight; camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
});
