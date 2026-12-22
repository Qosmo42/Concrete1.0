// ─────────────────────────────────────────────────────────────
//  3D Fabrika sahnesi (Three.js)
//  Binalar, depo rafları, üretim hattı, forkliftler, sevkiyat.
//  Veriyi erp.js'den okur; görselleri update* fonksiyonlarıyla
//  ERP olaylarına göre günceller.
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { db, RACKS, BAYS, LEVELS, STATUS, CATEGORY, DEAD_DAYS, shipmentLeft, actions, inCurrentRoute, materialTotal } from './erp.js';

// ── Yerleşim sabitleri (metre) ───────────────────────────────
const HALL = { x0: -45, x1: 45, z0: -28, z1: 28 };
const LINE_Z = -15;
let MACHINE_X = []; // makine sayısına göre createWorld içinde hesaplanır
const CONV = { x0: -9.5, x1: 43.8 };
const RACK_Z = { A: -24, B: -18, C: -12, D: -6 };
const RACK_CX = -24;
const BAY_W = 2.7;
const RACK_L = BAYS * BAY_W;
const LEVEL_Y = (l) => 0.1 + (l - 1) * 1.5;
const DOCK_X = { 1: 20, 2: 30, 3: 40 };

export const VIEWS = {
  genel: { pos: [4, 78, 74], target: [0, 0, 0] },
  depo: { pos: [-12, 20, 10], target: [-26, 2, -15] },
  uretim: { pos: [20, 18, 6], target: [19, 1, -15] },
  kalite: { pos: [6, 14, 38], target: [1, 1, 16] },
  sevkiyat: { pos: [46, 20, 50], target: [30, 1, 22] },
};

// ── Malzeme yardımcıları ─────────────────────────────────────
const matCache = {};
function mat(color, rough = 0.6, metal = 0.1, extra = {}) {
  const key = color + rough + metal + JSON.stringify(extra);
  return (matCache[key] ||= new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }));
}
const glass = (color, opacity) =>
  new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.05, metalness: 0.2, depthWrite: false });

function box(w, h, d, material, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent?.add(m);
  return m;
}
function cyl(rt, rb, h, material, x = 0, y = 0, z = 0, parent, seg = 20) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent?.add(m);
  return m;
}
function label(html, cls, parent, x, y, z) {
  const div = document.createElement('div');
  div.className = cls;
  div.innerHTML = html;
  const o = new CSS2DObject(div);
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}

// Karton dokusu (kutulara gerçekçilik)
function cartonTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(0,0,0,0.12)';
  g.fillRect(56, 0, 16, 128); // bant
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 4;
  g.strokeRect(2, 2, 124, 124);
  g.strokeStyle = 'rgba(0,0,0,0.15)';
  g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, 64); g.lineTo(128, 64); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ═════════════════════════════════════════════════════════════
export function createWorld(container, { onSelect, onHover }) {
  // ── Renderer / sahne ───────────────────────────────────────
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.className = 'label-layer';
  container.appendChild(labelRenderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#eef0f3');
  scene.fog = new THREE.Fog('#eef0f3', 150, 320);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;

  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 700);
  camera.position.set(...VIEWS.genel.pos);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...VIEWS.genel.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI / 2.08;
  controls.minDistance = 4;
  controls.maxDistance = 200;

  scene.add(new THREE.HemisphereLight('#ffffff', '#9aa3ae', 1.5));
  const sun = new THREE.DirectionalLight('#fff4e0', 2.2);
  sun.position.set(35, 70, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 60, bottom: -60, near: 10, far: 200 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  let beltTex;
  let snapshot = null;
  let mode = 'stock';
  let criticalSet = new Set();
  const RED = new THREE.Color('#ef4444'), BLACK = new THREE.Color('#000000');
  const pickRoots = [];
  const register = (obj, pick) => {
    obj.userData.pick = pick;
    pickRoots.push(obj);
  };

  // ── Zemin ──────────────────────────────────────────────────
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), mat('#e3e6ea', 0.95, 0));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  scene.add(ground);

  const yard = new THREE.Mesh(new THREE.PlaneGeometry(44, 60), mat('#c3c8cf', 0.9, 0));
  yard.rotation.x = -Math.PI / 2;
  yard.position.set(28, -0.01, 58);
  yard.receiveShadow = true;
  scene.add(yard);
  for (const dx of [15, 25, 35, 45]) box(0.15, 0.01, 22, mat('#ffffff', 0.8), dx, 0, 40, scene).receiveShadow = true;

  const forkliftPaths = {
    F1: [[-28, LINE_Z], [-11.2, LINE_Z]],
    F2: [[41.5, -8.6], [41.5, -2], [30, -2], [30, 15.2]],
    F3: [[-38, 3], [-43, 2], [-34, 2], [-34, -9], [-21, -9]],
  };

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 56), new THREE.MeshStandardMaterial({ map: floorTexture(forkliftPaths), roughness: 0.75, metalness: 0.05 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const roof = buildBuilding(scene);

  // Bölge etiketleri
  const Z = db.config.bolumler || {};
  const zoneLabels = [
    ['depo', Z.depo || 'DEPO', -24, -27],
    ['depo', Z.kabul || 'MAL KABUL', -38, 9],
    ['uretim', Z.uretim || 'ÜRETİM HATTI', 18, -27],
    ['kalite', Z.kalite || 'KALİTE LAB', 1, 24.5],
    ['sevkiyat', Z.sevkiyat || 'SEVKİYAT', 30, 6],
  ].map(([view, text, x, z]) => {
    const o = label(`<span>${text}</span>`, 'zone-label', scene, x, 0.2, z);
    o.element.addEventListener('click', () => flyTo(view));
    return o;
  });

  // ── Depo ───────────────────────────────────────────────────
  const cellViz = {};
  const cartonTex = cartonTexture();
  buildRacks();

  function buildRacks() {
    const uprightGeo = new THREE.BoxGeometry(0.1, 6.3, 0.1);
    const beamGeo = new THREE.BoxGeometry(BAY_W, 0.12, 0.07);
    const braceGeo = new THREE.BoxGeometry(0.05, 0.05, 1.1);
    const palletGeo = new THREE.BoxGeometry(1.2, 0.14, 1.0);
    const nUp = RACKS.length * (BAYS + 1) * 2;
    const nBeam = RACKS.length * BAYS * (LEVELS + 1) * 2;
    const nBrace = RACKS.length * (BAYS + 1) * 6;
    const uprights = new THREE.InstancedMesh(uprightGeo, mat('#2f63b5', 0.5, 0.4), nUp);
    const beams = new THREE.InstancedMesh(beamGeo, mat('#ea7a23', 0.5, 0.3), nBeam);
    const braces = new THREE.InstancedMesh(braceGeo, mat('#2f63b5', 0.5, 0.4), nBrace);
    const palletMat = mat('#9b7651', 0.9, 0);
    [uprights, beams, braces].forEach((m) => { m.castShadow = m.receiveShadow = true; scene.add(m); });
    const M = new THREE.Matrix4();
    let iu = 0, ib = 0, ibr = 0, ip = 0;

    RACKS.forEach((r) => {
      const cz = RACK_Z[r];
      const x0 = RACK_CX - RACK_L / 2;
      for (let i = 0; i <= BAYS; i++) {
        const x = x0 + i * BAY_W;
        for (const dz of [-0.55, 0.55]) uprights.setMatrixAt(iu++, M.makeTranslation(x, 3.15, cz + dz));
        for (let k = 0; k < 6; k++) braces.setMatrixAt(ibr++, M.makeTranslation(x, 0.5 + k * 1.05, cz));
      }
      for (let b = 0; b < BAYS; b++) {
        for (let l = 1; l <= LEVELS + 1; l++) {
          for (const dz of [-0.55, 0.55]) beams.setMatrixAt(ib++, M.makeTranslation(x0 + (b + 0.5) * BAY_W, LEVEL_Y(l), cz + dz));
        }
      }
      label(`RAF ${r}`, 'rack-label', scene, x0 - 0.9, 6.7, cz);
    });

    Object.values(db.cells).forEach((c) => {
      const cz = RACK_Z[c.rack];
      const x = RACK_CX - RACK_L / 2 + (c.bay - 0.5) * BAY_W;
      const y = LEVEL_Y(c.level) + 0.06;
      const group = new THREE.Group();
      group.position.set(x, y, cz);
      scene.add(group);

      const hit = new THREE.Mesh(new THREE.BoxGeometry(BAY_W - 0.1, 1.4, 1.15), new THREE.MeshBasicMaterial());
      hit.position.y = 0.7;
      hit.visible = false;
      hit.userData.hit = true;
      group.add(hit);
      register(group, { type: 'cell', id: c.id });

      // Her gözde palet + yük; boş gözlerde gizli (sonradan malzeme yerleşebilir)
      const loads = [], pallets = [];
      const material = new THREE.MeshStandardMaterial({ color: '#4cb87a', map: cartonTex, roughness: 0.8, metalness: 0.05 });
      for (const dx of [-0.66, 0.66]) {
        const pal = new THREE.Mesh(palletGeo, palletMat);
        pal.position.set(dx, 0.07, 0);
        pal.castShadow = pal.receiveShadow = true;
        group.add(pal);
        pallets.push(pal);
        loads.push(box(1.1, 1, 0.95, material, dx, 0, 0, group));
      }
      cellViz[c.id] = { group, loads, pallets, material, hit };
      updateCell(c);
    });
    [uprights, beams, braces].forEach((m) => (m.instanceMatrix.needsUpdate = true));
  }

  function fillColor(f) {
    return f < 0.2 ? '#e05252' : f < 0.5 ? '#e8a33d' : '#4cb87a';
  }

  function updateCell(c) {
    if (snapshot) return; // zaman kaydırıcı açıkken canlı veri çizilmez
    drawCell(c, c.qty);
  }
  function drawCell(c, qty) {
    const v = cellViz[c.id];
    if (!v) return;
    v.pallets.forEach((p) => (p.visible = !!c.material));
    if (!c.material) { v.loads.forEach((l) => (l.visible = false)); return; }
    const f = Math.min(1, qty / c.cap);
    const h = Math.max(0.001, 1.1 * f);
    v.loads.forEach((l) => {
      l.visible = qty > 0.01;
      l.scale.y = h;
      l.position.y = 0.14 + h / 2;
    });
    const mt = db.materials[c.material];
    // Ölü stok gri, diğerleri doluluğa göre trafik ışığı
    const dead = mt.idleDays >= DEAD_DAYS && !['Mamul', 'Yedek Parça'].includes(mt.cat);
    v.material.color.set(dead ? '#9aa3ad' : mt.cat === 'Yedek Parça' ? (qty > 0 ? '#a78bfa' : '#e05252') : mode === 'stock' ? fillColor(f) : CATEGORY[mt.cat]);
  }

  // ── Üretim hattı ───────────────────────────────────────────
  const machineViz = {};
  buildConveyor();
  const mids = Object.keys(db.machines);
  MACHINE_X = mids.map((_, i) => (mids.length === 1 ? 18 : -4 + (45.5 * i) / (mids.length - 1)));
  Object.values(db.machines).forEach((m, i) => buildMachine(m, MACHINE_X[i]));

  function buildConveyor() {
    const L = CONV.x1 - CONV.x0;
    const cx = (CONV.x0 + CONV.x1) / 2;
    const c = document.createElement('canvas');
    c.width = 64; c.height = 16;
    const g = c.getContext('2d');
    g.fillStyle = '#2a313b'; g.fillRect(0, 0, 64, 16);
    g.fillStyle = '#3a434f'; g.fillRect(0, 0, 8, 16);
    beltTex = new THREE.CanvasTexture(c);
    beltTex.wrapS = THREE.RepeatWrapping;
    beltTex.repeat.set(L / 0.5, 1);
    box(L, 0.1, 0.9, new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.7 }), cx, 0.8, LINE_Z, scene);
    for (const dz of [-0.5, 0.5]) box(L, 0.14, 0.06, mat('#9aa5b1', 0.35, 0.7), cx, 0.88, LINE_Z + dz, scene);
    for (let x = CONV.x0 + 0.5; x < CONV.x1; x += 2.4) {
      for (const dz of [-0.42, 0.42]) box(0.08, 0.76, 0.08, mat('#5b6472', 0.5, 0.5), x, 0.38, LINE_Z + dz, scene);
    }
  }

  function stackLight(parent, x, y, z) {
    cyl(0.03, 0.03, 0.6, mat('#3b4250', 0.4, 0.6), x, y + 0.3, z, parent, 8);
    const lamps = {};
    ['fault', 'idle', 'running', 'maintenance'].forEach((s, i) => {
      const col = STATUS[s].color;
      const m = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.05, roughness: 0.3, transparent: true, opacity: 0.95 });
      lamps[s] = cyl(0.1, 0.1, 0.15, m, x, y + 0.65 + (3 - i) * 0.16, z, parent, 14);
    });
    return lamps;
  }

  function person(parent, x, z, vest = '#f97316') {
    const p = new THREE.Group();
    p.position.set(x, 0, z);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.75, 4, 10), mat(vest, 0.7));
    body.position.y = 0.95;
    body.castShadow = true;
    const legs = box(0.34, 0.6, 0.22, mat('#1e293b', 0.8), 0, 0.3, 0, p);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), mat('#d9a77f', 0.7));
    head.position.y = 1.55;
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#f8fafc', 0.4));
    helmet.position.y = 1.6;
    p.add(body, head, helmet, legs);
    parent.add(p);
    return p;
  }

  // Makine modelleri (tip → 3D görünüm). Yeni sektör = yeni tip eklemek, gerisi veri.
  function buildModel(g, type) {
    const white = mat('#dfe4ea', 0.45, 0.2);
    const dark = mat('#2b313b', 0.6, 0.3);
    const steel = mat('#9aa5b1', 0.35, 0.7);
    const parts = {};
    let height = 2.6;
    let light;
    switch (type) {
      case 'laser': {
        box(4.4, 0.9, 2.6, white, 0, 0.45, 0, g);
        box(4.0, 0.05, 2.2, steel, 0, 0.92, 0, g);
        box(4.4, 1.3, 2.6, glass('#ff7a1a', 0.22), 0, 1.55, 0, g).castShadow = false;
        for (const [px, pz] of [[-2.15, -1.25], [2.15, -1.25], [-2.15, 1.25], [2.15, 1.25]]) box(0.1, 1.3, 0.1, dark, px, 1.55, pz, g);
        box(4.4, 0.12, 2.6, dark, 0, 2.25, 0, g);
        parts.gantry = new THREE.Group();
        parts.gantry.position.y = 1.55;
        box(0.3, 0.3, 2.4, mat('#e2e8f0', 0.4, 0.3), 0, 0, 0, parts.gantry);
        parts.head = box(0.22, 0.45, 0.22, dark, 0, -0.2, 0, parts.gantry);
        parts.spark = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffb36b' }));
        parts.spark.position.y = -0.48;
        parts.head.add(parts.spark);
        g.add(parts.gantry);
        box(0.8, 1.9, 0.6, mat('#374151', 0.5, 0.3), 1.6, 0.95, -1.75, g);
        box(0.5, 0.3, 0.02, mat('#38bdf8', 0.3, 0, { emissive: '#38bdf8', emissiveIntensity: 0.8 }), 1.6, 1.45, -1.44, g);
        light = stackLight(g, 2.1, 2.3, -1.2);
        height = 3.2;
        break;
      }
      case 'press': {
        const blue = mat('#2d5da1', 0.45, 0.35);
        box(4.2, 0.75, 0.7, blue, 0, 0.375, -0.6, g);
        for (const sx of [-2.05, 2.05]) box(0.45, 3.3, 1.6, blue, sx, 1.65, -0.4, g);
        box(4.6, 0.7, 1.3, blue, 0, 3.25, -0.4, g);
        parts.ram = box(3.9, 0.75, 0.5, mat('#e2b100', 0.45, 0.3), 0, 2.4, -0.1, g);
        for (const sx of [-1.3, 1.3]) cyl(0.18, 0.18, 0.7, steel, sx, 3.95, -0.4, g);
        for (const sx of [-2.1, 2.1]) box(0.06, 1.6, 0.06, mat('#facc15', 0.5), sx, 1.6, 0.7, g);
        const pendant = new THREE.Group();
        pendant.position.set(2.6, 0, 1.0);
        box(0.06, 1.3, 0.06, dark, 0, 0.65, 0, pendant);
        box(0.5, 0.4, 0.12, dark, 0, 1.45, 0, pendant);
        box(0.36, 0.25, 0.01, mat('#38bdf8', 0.3, 0, { emissive: '#38bdf8', emissiveIntensity: 0.8 }), 0, 1.47, 0.07, pendant);
        g.add(pendant);
        light = stackLight(g, 2.3, 3.6, -0.9);
        height = 4.4;
        break;
      }
      case 'cnc': {
        box(3.4, 0.9, 2.2, white, 0, 0.45, 0, g);
        box(3.4, 0.5, 2.2, white, 0, 2.15, 0, g);
        box(3.42, 0.22, 2.22, mat('#1e3a8a', 0.4, 0.3), 0, 2.31, 0, g);
        for (const sx of [-1.25, 1.25]) box(0.9, 1.0, 2.2, white, sx, 1.4, 0, g);
        box(1.6, 1.0, 0.1, dark, 0, 1.4, -1.05, g);
        box(1.6, 1.0, 0.04, glass('#93c5fd', 0.18), 0, 1.4, 1.09, g).castShadow = false;
        parts.chuck = new THREE.Group();
        parts.chuck.position.set(-0.5, 1.45, 0);
        const ch = cyl(0.32, 0.32, 0.3, steel, 0, 0, 0, parts.chuck, 6);
        ch.rotation.z = Math.PI / 2;
        g.add(parts.chuck);
        const spindle = cyl(0.08, 0.08, 0.9, mat('#cbd5e1', 0.2, 0.9), 0.1, 1.45, 0, g);
        spindle.rotation.z = Math.PI / 2;
        const panel = box(0.6, 0.9, 0.15, dark, 1.95, 1.5, 0.9, g);
        panel.rotation.y = -0.4;
        box(0.45, 0.32, 0.01, mat('#38bdf8', 0.3, 0, { emissive: '#38bdf8', emissiveIntensity: 0.8 }), 0, 0.15, 0.08, panel);
        box(0.8, 0.6, 1.2, mat('#475569', 0.6, 0.3), -2.1, 0.3, -0.3, g);
        light = stackLight(g, 1.4, 2.42, -0.9);
        height = 3.3;
        break;
      }
      case 'robot': {
        const orange = mat('#f07c1e', 0.4, 0.3);
        const fenceMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
        const post = mat('#facc15', 0.5, 0.2);
        for (const [px, pz, w, d] of [[0, -2.3, 4.8, 0.03], [-2.4, -0.9, 0.03, 2.8], [2.4, -0.9, 0.03, 2.8]]) {
          box(w, 2, d, fenceMat, px, 1, pz, g).castShadow = false;
        }
        for (const [px, pz] of [[-2.4, -2.3], [2.4, -2.3], [-2.4, 0.5], [2.4, 0.5]]) box(0.08, 2.1, 0.08, post, px, 1.05, pz, g);
        cyl(0.5, 0.55, 0.45, dark, 0, 0.225, -1.4, g);
        parts.turret = new THREE.Group();
        parts.turret.position.set(0, 0.45, -1.4);
        g.add(parts.turret);
        cyl(0.4, 0.45, 0.35, orange, 0, 0.18, 0, parts.turret);
        parts.shoulder = new THREE.Group();
        parts.shoulder.position.y = 0.5;
        parts.turret.add(parts.shoulder);
        box(0.36, 1.3, 0.36, orange, 0, 0.65, 0, parts.shoulder);
        parts.elbow = new THREE.Group();
        parts.elbow.position.y = 1.3;
        parts.shoulder.add(parts.elbow);
        cyl(0.22, 0.22, 0.45, dark, 0, 0, 0, parts.elbow).rotation.z = Math.PI / 2;
        box(0.28, 0.28, 1.25, orange, 0, 0, 0.6, parts.elbow);
        const torch = cyl(0.05, 0.08, 0.45, mat('#334155', 0.4, 0.6), 0, -0.2, 1.25, parts.elbow, 10);
        torch.rotation.x = 0.4;
        parts.spark = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: '#bfe9ff' }));
        parts.spark.position.set(0, -0.45, 1.35);
        parts.elbow.add(parts.spark);
        box(0.9, 1.5, 0.6, mat('#374151', 0.5, 0.3), 1.6, 0.75, -1.8, g);
        light = stackLight(g, 2.4, 2.1, -2.3);
        height = 3.4;
        break;
      }
      case 'paint': {
        const wall = mat('#cfd6df', 0.55, 0.15);
        box(4.6, 3.2, 0.15, wall, 0, 1.6, -1.6, g);
        for (const sx of [-2.3, 2.3]) {
          box(0.15, 3.2, 1.2, wall, sx, 1.6, -1.0, g);
          box(0.15, 2.0, 1.4, wall, sx, 2.2, 0.85, g);
        }
        box(4.75, 0.15, 3.3, wall, 0, 3.25, 0, g);
        box(4.6, 3.0, 0.04, glass('#bae6fd', 0.15), 0, 1.6, 1.6, g).castShadow = false;
        parts.mist = new THREE.Mesh(new THREE.BoxGeometry(4.3, 2.9, 3.0), new THREE.MeshBasicMaterial({ color: '#7c8db0', transparent: true, opacity: 0.0, depthWrite: false }));
        parts.mist.position.y = 1.6;
        g.add(parts.mist);
        cyl(0.4, 0.4, 2.0, steel, -1.3, 4.3, -0.6, g);
        box(2.2, 0.6, 0.6, steel, -0.4, 5.1, -0.6, g);
        box(1.2, 2.2, 0.9, mat('#64748b', 0.5, 0.3), 1.5, 1.1, -2.3, g);
        light = stackLight(g, 2.3, 3.35, 1.5);
        height = 5.6;
        break;
      }
      case 'assembly': {
        const wood = mat('#8b6b4a', 0.8, 0);
        for (const sz of [-1.3, 1.3]) {
          box(3.6, 0.08, 1.0, wood, 0, 0.9, sz, g);
          for (const [lx, lz] of [[-1.7, -0.4], [1.7, -0.4], [-1.7, 0.4], [1.7, 0.4]]) box(0.06, 0.88, 0.06, dark, lx, 0.45, sz + lz, g);
          ['#ef4444', '#3b82f6', '#22c55e'].forEach((col, i) => box(0.35, 0.18, 0.3, mat(col, 0.6), -1.2 + i * 0.45, 1.03, sz + (sz > 0 ? 0.25 : -0.25), g));
          const mon = box(0.6, 0.38, 0.04, dark, 1.2, 1.35, sz + (sz > 0 ? 0.35 : -0.35), g);
          box(0.54, 0.32, 0.01, mat('#22d3ee', 0.3, 0, { emissive: '#22d3ee', emissiveIntensity: 0.6 }), 0, 0, sz > 0 ? -0.03 : 0.03, mon);
        }
        parts.workers = [person(g, -0.4, 2.3, '#f97316'), person(g, 0.6, -2.3, '#eab308')];
        parts.workers[0].rotation.y = Math.PI;
        box(3.6, 1.8, 0.08, mat('#64748b', 0.7, 0.2), 0, 1.6, -3.1, g);
        light = stackLight(g, 1.9, 1.8, -1.9);
        height = 3;
        break;
      }
      case 'pack': {
        const teal = mat('#0f766e', 0.45, 0.25);
        box(3.4, 0.9, 2.2, white, 0, 0.45, 0, g);
        box(3.4, 1.2, 2.2, glass('#99f6e4', 0.18), 0, 1.5, 0, g).castShadow = false;
        box(3.5, 0.3, 2.3, teal, 0, 2.25, 0, g);
        parts.turntable = new THREE.Group();
        parts.turntable.position.set(0, 0, 3);
        g.add(parts.turntable);
        cyl(1.15, 1.15, 0.15, dark, 0, 0.075, 0, parts.turntable, 32);
        box(1.2, 0.14, 1.0, mat('#9b7651', 0.9), 0, 0.22, 0, parts.turntable);
        box(1.1, 1.0, 0.95, new THREE.MeshStandardMaterial({ color: '#c49a6c', map: cartonTex, roughness: 0.8 }), 0, 0.8, 0, parts.turntable);
        box(0.25, 2.4, 0.25, teal, 1.6, 1.2, 3, g);
        parts.film = cyl(0.12, 0.12, 0.5, mat('#e2e8f0', 0.2, 0), 1.35, 0.6, 3, g, 12);
        light = stackLight(g, 1.5, 2.4, -0.9);
        height = 3.2;
        break;
      }
      case 'tank': {
        const ss = mat('#d6dce3', 0.25, 0.85);
        cyl(1.4, 1.4, 2.6, ss, 0, 1.6, -0.6, g, 32);
        const top = new THREE.Mesh(new THREE.SphereGeometry(1.4, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), ss);
        top.position.set(0, 2.9, -0.6);
        top.castShadow = true;
        g.add(top);
        for (const [lx, lz] of [[-1, -1.6], [1, -1.6], [-1, 0.4], [1, 0.4]]) box(0.12, 0.5, 0.12, steel, lx, 0.25, lz, g);
        parts.mixer = new THREE.Group();
        parts.mixer.position.set(0, 4.3, -0.6);
        cyl(0.35, 0.35, 0.6, dark, 0, 0, 0, parts.mixer, 16);
        box(0.9, 0.08, 0.08, steel, 0, 0.35, 0, parts.mixer);
        g.add(parts.mixer);
        cyl(0.12, 0.12, 3, steel, 1.6, 1.5, -0.6, g, 10);
        light = stackLight(g, 1.6, 3.0, 0.6);
        height = 4.8;
        break;
      }
      case 'tunnel': {
        const ss = mat('#cfd6de', 0.3, 0.7);
        box(4.6, 1.6, 2.0, ss, 0, 1.4, 0, g);
        box(4.6, 0.6, 0.06, glass('#fde68a', 0.3), 0, 1.4, 1.03, g).castShadow = false;
        for (const x of [-1.6, 0, 1.6]) cyl(0.18, 0.18, 1.0, steel, x, 2.7, -0.3, g, 12);
        for (const [lx, lz] of [[-2.1, -0.8], [2.1, -0.8], [-2.1, 0.8], [2.1, 0.8]]) box(0.1, 0.6, 0.1, steel, lx, 0.3, lz, g);
        parts.steam = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
        parts.steam.position.set(0, 3.3, -0.3);
        g.add(parts.steam);
        light = stackLight(g, 2.2, 2.2, -0.9);
        height = 3.6;
        break;
      }
      case 'carousel': {
        const ss = mat('#dfe4ea', 0.3, 0.6);
        box(2.6, 0.9, 2.6, ss, 0, 0.45, 0, g);
        parts.carousel = new THREE.Group();
        parts.carousel.position.set(0, 0.95, 0);
        cyl(1.1, 1.1, 0.12, steel, 0, 0, 0, parts.carousel, 32);
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          cyl(0.12, 0.12, 0.35, glass('#fca5a5', 0.6), Math.cos(a) * 0.9, 0.22, Math.sin(a) * 0.9, parts.carousel, 10);
        }
        g.add(parts.carousel);
        cyl(0.15, 0.15, 1.6, steel, 0, 1.9, 0, g, 12);
        box(1.6, 0.5, 1.6, ss, 0, 2.8, 0, g);
        box(2.6, 1.2, 2.6, glass('#bae6fd', 0.12), 0, 1.6, 0, g).castShadow = false;
        light = stackLight(g, 1.3, 3.0, -1.3);
        height = 3.6;
        break;
      }
      default: {
        box(3, 1.8, 2, mat('#cbd5e1', 0.5, 0.3), 0, 0.9, 0, g);
        light = stackLight(g, 1.3, 1.8, -0.9);
        height = 2.6;
      }
    }
    return { parts, light, height };
  }

  function buildMachine(m, x) {
    const g = new THREE.Group();
    g.position.set(x, 0, LINE_Z);
    scene.add(g);
    // Zemin durum halkası
    const ringMat = new THREE.MeshBasicMaterial({ color: STATUS[m.status].color, transparent: true, opacity: 0.75, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.75, 3.0, 64), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    g.add(ring);

    // Durum ışık sütunu ("Makine Durumu" modu)
    const beamMat = new THREE.MeshBasicMaterial({ color: STATUS[m.status].color, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 14, 40, 1, true), beamMat);
    beam.position.y = 7;
    beam.visible = false;
    beam.userData.noBox = true;
    g.add(beam);

    const { parts, light, height } = buildModel(g, m.type);

    const lbl = label('', 'm-label', g, 0, height + 0.6, 0);
    lbl.element.addEventListener('click', (e) => {
      e.stopPropagation();
      select({ type: 'machine', id: m.id }, true);
    });
    register(g, { type: 'machine', id: m.id });
    machineViz[m.id] = { group: g, parts, light, ringMat, beam, beamMat, lbl, act: m.status === 'running' ? 1 : 0, height };
    updateMachine(m);
  }

  function updateMachine(m, pred = {}) {
    const v = machineViz[m.id];
    if (!v || snapshot) return;
    const risky = m.status === 'running' && pred.risk >= 0.5;
    const col = risky ? '#7b68ee' : STATUS[m.status].color;
    v.risky = risky;
    v.ringMat.color.set(col);
    v.beamMat.color.set(col);
    Object.entries(v.light).forEach(([s, lamp]) => (lamp.material.emissiveIntensity = s === m.status ? 3 : 0.04));
    // Sade görünüm: yalnızca ilgilenilmesi gereken makinelerin etiketi görünür
    v.lbl.visible = m.status !== 'running' || risky;
    const msg = m.status === 'fault' ? `Arıza: ${m.stopReason}` : m.status === 'idle' ? (m.stopReason || 'Duruyor') : m.status === 'maintenance' ? `Bakımda · ${m.maintenanceLeft} dk` : risky ? (pred.note || 'Sensör uyarısı') : '';
    v.lbl.element.innerHTML = `<i style="background:${col}"></i><b>${m.name}</b><em>${msg}</em>`;
    v.lbl.element.classList.toggle('fault', m.status === 'fault');
    v.lbl.element.classList.toggle('risk', risky);
  }

  // ── Ürünler (konveyör üzerinde) ────────────────────────────
  const products = [];
  const PC = db.config.urun_renkleri || {};
  const prodMats = {
    raw: mat(PC.ham || '#aab4c0', 0.35, 0.75),
    painted: mat(PC.ara || '#3a4148', 0.5, 0.3),
    boxed: new THREE.MeshStandardMaterial({ color: '#c49a6c', map: cartonTex, roughness: 0.8 }),
  };
  const prodGeo = new THREE.BoxGeometry(0.7, 0.32, 0.55);
  let spawnTimer = 0;
  for (let x = CONV.x1 - 1.5; x > CONV.x0 + 0.5; x -= 2.9) {
    const mesh = new THREE.Mesh(prodGeo, prodMats.raw);
    mesh.castShadow = true;
    scene.add(mesh);
    products.push({ x, mesh });
  }

  function updateProducts(dt) {
    const speed = 1.3;
    const ms = Object.values(db.machines);
    if (db.line.setupLeft > 0) return; // ürün değişim ayarında hat akmaz
    const blocking = (m) => m.status !== 'running' && inCurrentRoute(m.id);
    const m1 = { status: blocking(ms[0]) ? 'idle' : 'running' };
    spawnTimer -= dt;
    if (m1.status === 'running' && spawnTimer <= 0 && !products.some((p) => p.x < CONV.x0 + 1.4)) {
      const mesh = new THREE.Mesh(prodGeo, prodMats.raw);
      mesh.castShadow = true;
      scene.add(mesh);
      products.push({ x: CONV.x0 + 0.3, mesh });
      spawnTimer = 2.2;
    }
    products.sort((a, b) => b.x - a.x);
    let aheadX = Infinity;
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      let nx = p.x + speed * dt;
      ms.forEach((m, idx) => {
        if (!blocking(m)) return;
        const entry = MACHINE_X[idx] - 2.3, exit = MACHINE_X[idx] + 2.3;
        if (p.x < exit && nx > entry) nx = p.x <= entry ? Math.min(nx, entry) : p.x;
      });
      nx = Math.min(nx, aheadX - 1.0);
      p.x = Math.max(p.x, nx);
      aheadX = p.x;
      const n = MACHINE_X.length;
      const stage = p.x > MACHINE_X[n - 1] ? 'boxed' : p.x > MACHINE_X[Math.max(0, n - 3)] + 1.5 ? 'painted' : 'raw';
      p.mesh.material = prodMats[stage];
      const s = stage === 'boxed' ? 1.25 : 1;
      p.mesh.scale.set(s, stage === 'boxed' ? 1.8 : 1, s);
      p.mesh.position.set(p.x, 0.85 + 0.16 * p.mesh.scale.y, LINE_Z);
    }
    for (let i = products.length - 1; i >= 0; i--) {
      if (products[i].x > CONV.x1 - 0.4) {
        scene.remove(products[i].mesh);
        products.splice(i, 1);
      }
    }
  }

  // ── Forkliftler ────────────────────────────────────────────
  function forkliftModel(color = '#f2b705') {
    const f = new THREE.Group();
    const yellow = mat(color, 0.45, 0.2);
    const dark = mat('#1f2937', 0.6, 0.3);
    box(1.15, 0.7, 1.9, yellow, 0, 0.6, -0.1, f);
    box(1.1, 0.6, 0.5, dark, 0, 0.75, -0.95, f);
    for (const [x, z] of [[-0.5, 0.55], [0.5, 0.55], [-0.5, -0.7], [0.5, -0.7]]) {
      const wh = cyl(0.27, 0.27, 0.22, dark, x, 0.27, z, f, 14);
      wh.rotation.z = Math.PI / 2;
    }
    for (const [x, z] of [[-0.5, 0.45], [0.5, 0.45], [-0.5, -0.65], [0.5, -0.65]]) box(0.06, 1.2, 0.06, dark, x, 1.55, z, f);
    box(1.15, 0.06, 1.2, dark, 0, 2.15, -0.1, f);
    box(0.4, 0.1, 0.4, dark, 0, 1.05, -0.4, f);
    for (const x of [-0.42, 0.42]) box(0.08, 2.3, 0.1, dark, x, 1.15, 0.95, f);
    const forks = new THREE.Group();
    forks.position.set(0, 0.15, 1.0);
    for (const x of [-0.3, 0.3]) box(0.12, 0.05, 1.1, mat('#475569', 0.4, 0.7), x, 0, 0.55, forks);
    const load = new THREE.Group();
    box(1.2, 0.14, 1.0, mat('#9b7651', 0.9), 0, 0.1, 0.55, load);
    box(1.1, 0.8, 0.95, new THREE.MeshStandardMaterial({ color: '#c49a6c', map: cartonTex, roughness: 0.8 }), 0, 0.57, 0.55, load);
    forks.add(load);
    f.add(forks);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: '#fb923c' }));
    beacon.position.set(0, 2.25, -0.4);
    f.add(beacon);
    f.userData = { forks, load, beacon };
    return f;
  }

  class Agent {
    constructor(model, start) {
      this.obj = model;
      this.obj.position.set(start[0], 0, start[1]);
      this.queue = [];
      this.speed = 3.2;
      this.wait = 0;
      scene.add(model);
    }
    // adım: { to:[x,z] } | { wait:s } | { fn:()=>{} }
    push(...steps) { this.queue.push(...steps); }
    update(dt) {
      if (!this.queue.length) { this.idle?.(); return; }
      const s = this.queue[0];
      if (s.fn) { s.fn(); this.queue.shift(); return; }
      if (s.wait !== undefined) {
        s.wait -= dt;
        if (s.wait <= 0) this.queue.shift();
        return;
      }
      const p = this.obj.position;
      const dx = s.to[0] - p.x, dz = s.to[1] - p.z;
      const d = Math.hypot(dx, dz);
      const step = this.speed * dt;
      if (d <= step) {
        p.x = s.to[0]; p.z = s.to[1];
        this.queue.shift();
      } else {
        p.x += (dx / d) * step;
        p.z += (dz / d) * step;
        const target = Math.atan2(dx, dz) + (s.reverse ? Math.PI : 0);
        let diff = target - this.obj.rotation.y;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        this.obj.rotation.y += diff * Math.min(1, dt * 6);
      }
    }
  }

  const fork = (name, color) => {
    // Forkliftler yalnızca canlılık için: tıklanmaz, adı/verisi yok
    const model = forkliftModel(color);
    model.name = name;
    return model;
  };
  const setLoad = (a, v) => () => { a.obj.userData.load.visible = v; };
  const lift = (a, h) => () => { a.obj.userData.forks.position.y = h; };

  const F1 = new Agent(fork('FL-01'), forkliftPaths.F1[0]);
  F1.idle = () => F1.push(
    { fn: lift(F1, 0.15) }, { fn: setLoad(F1, true) },
    { to: forkliftPaths.F1[1] }, { wait: 1.2 }, { fn: setLoad(F1, false) },
    { to: forkliftPaths.F1[0], reverse: false }, { fn: lift(F1, 1.7) }, { wait: 1.5 },
  );
  const F2 = new Agent(fork('FL-02'), forkliftPaths.F2[0]);
  F2.idle = () => {
    const p = forkliftPaths.F2;
    F2.push({ fn: setLoad(F2, true) }, { to: p[1] }, { to: p[2] }, { to: p[3] }, { wait: 1.2 }, { fn: setLoad(F2, false) },
      { to: p[2] }, { to: p[1] }, { to: p[0] }, { wait: 2 });
  };
  const F3 = new Agent(fork('FL-03', '#38bdf8'), forkliftPaths.F3[0]);
  F3.obj.userData.load.visible = false;
  F3.obj.rotation.y = -Math.PI / 2;
  const agents = [F1, F2, F3];

  // Tedarikçi aracı (satın alma teslimatı sırasında görünür)
  const supplierTruck = truckModel('#7c3aed');
  supplierTruck.rotation.y = -Math.PI / 2;
  supplierTruck.position.set(-45.6, 0, 2);
  supplierTruck.visible = false;
  scene.add(supplierTruck);
  let poQueue = 0;

  function purchaseDelivery(po) {
    poQueue++;
    supplierTruck.visible = true;
    const p = forkliftPaths.F3;
    F3.push(
      { to: p[1] }, { wait: 1 }, { fn: setLoad(F3, true) },
      { to: p[2] }, { to: p[3] }, { to: p[4] }, { fn: lift(F3, 1.7) }, { wait: 1.2 },
      { fn: () => { setLoad(F3, false)(); lift(F3, 0.15)(); actions.receive(po.id); } },
      { to: p[3] }, { to: p[2] }, { to: p[0] },
      { fn: () => { if (--poQueue <= 0) supplierTruck.visible = false; } },
    );
  }

  // ── Çalışanlar ─────────────────────────────────────────────
  const walkers = [
    [[-8, 3], [12, 3]],
    [[12, -6], [12, 6], [24, 6]],
    [[-31, -21], [-17, -21]],
  ].map((path, i) => {
    const a = new Agent(person(new THREE.Group(), 0, 0, ['#22c55e', '#f97316', '#eab308'][i]).parent, path[0]);
    a.speed = 1.2;
    a.idle = () => {
      path.slice(1).forEach((pt) => a.push({ to: pt }));
      a.push({ wait: 2 });
      [...path].reverse().slice(1).forEach((pt) => a.push({ to: pt }));
      a.push({ wait: 2 });
    };
    return a;
  });

  // ── Sevkiyat rampaları ─────────────────────────────────────
  function truckModel(cabColor) {
    const t = new THREE.Group();
    const dark = mat('#111827', 0.7, 0.3);
    box(2.5, 2.8, 10, mat('#e5e7eb', 0.5, 0.2), 0, 2.45, 5.1, t);
    box(2.52, 0.35, 10, mat(cabColor, 0.5, 0.2), 0, 1.4, 5.1, t);
    box(2.2, 0.35, 12.2, dark, 0, 0.85, 6.3, t);
    box(2.5, 2.5, 2.3, mat(cabColor, 0.4, 0.3), 0, 2.1, 11.5, t);
    box(2.3, 0.9, 0.05, glass('#0f172a', 0.85), 0, 2.7, 12.66, t);
    for (const z of [1.4, 2.6, 11]) {
      for (const x of [-1.05, 1.05]) {
        const w = cyl(0.5, 0.5, 0.35, dark, x, 0.5, z, t, 16);
        w.rotation.z = Math.PI / 2;
      }
    }
    return t;
  }

  const dockViz = {};
  [1, 2, 3].forEach((d) => {
    const x = DOCK_X[d];
    const truck = truckModel(['#b91c1c', '#1d4ed8', '#15803d'][d - 1]);
    truck.position.set(x, 0, 28.4);
    scene.add(truck);
    register(truck, { type: 'dock', id: d });
    const lampMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 2 });
    box(0.25, 0.25, 0.1, lampMat, x + 2.4, 3.1, 27.6, scene);
    const staging = new THREE.Group();
    staging.position.set(x, 0, 18);
    scene.add(staging);
    register(staging, { type: 'dock', id: d });
    const stack = [];
    for (let i = 0; i < 14; i++) {
      const p = new THREE.Group();
      p.position.set(i % 2 ? 0.75 : -0.75, 0, Math.floor(i / 2) * 1.15);
      box(1.2, 0.14, 1.0, mat('#9b7651', 0.9), 0, 0.07, 0, p);
      box(1.1, 0.95, 0.95, new THREE.MeshStandardMaterial({ color: '#2bb3a3', map: cartonTex, roughness: 0.8 }), 0, 0.62, 0, p);
      staging.add(p);
      stack.push(p);
    }
    const lbl = label('', 'dock-label', scene, x, 5.2, 27.5);
    lbl.element.addEventListener('click', () => select({ type: 'dock', id: d }, true));
    dockViz[d] = { truck, lampMat, stack, lbl, state: 'docked', z: 0, vel: 0 };
    updateShipment(db.shipments[d]);
  });

  function updateShipment(s) {
    const v = dockViz[s.dock];
    if (!v) return;
    const remaining = s.status === 'loading' ? Math.round((1 - s.progress) * s.qty) : 0;
    v.stack.forEach((p, i) => (p.visible = i < remaining));
    const col = s.status === 'ready' ? '#22c55e' : s.status === 'loading' ? '#f59e0b' : '#64748b';
    v.lampMat.color.set(col);
    v.lampMat.emissive.set(col);
    const txt = { loading: `%${Math.round(s.progress * 100)} yüklendi`, ready: 'Sevke hazır', departed: 'Yola çıktı', empty: 'Boş' }[s.status];
    v.lbl.element.innerHTML = `<b>Rampa ${s.dock}</b><em>${txt}</em>`;
    v.lbl.element.classList.toggle('ready', s.status === 'ready');
    v.lbl.visible = s.status === 'ready';
    if (s.status === 'departed' && v.state === 'docked') { v.state = 'leaving'; v.vel = 0; }
  }

  function newTruckArrives(s) {
    const v = dockViz[s.dock];
    v.truck.children.filter((c) => c.material && c.position.y > 1.3 && c.position.y < 1.5).forEach((c) => (c.material = mat(['#b91c1c', '#1d4ed8', '#15803d', '#7c2d12', '#334155'][Math.floor(Math.random() * 5)], 0.5, 0.2)));
    v.state = 'arriving';
    v.z = 45;
    v.truck.visible = true;
  }

  function updateTrucks(dt) {
    Object.entries(dockViz).forEach(([d, v]) => {
      if (v.state === 'leaving') {
        v.vel = Math.min(9, v.vel + dt * 2.5);
        v.z += v.vel * dt;
        if (v.z > 45) {
          v.state = 'gone';
          v.truck.visible = false;
          shipmentLeft(Number(d));
        }
      } else if (v.state === 'arriving') {
        v.z = Math.max(0, v.z - Math.max(1.2, v.z * 0.9) * dt);
        if (v.z === 0) v.state = 'docked';
      }
      v.truck.position.z = 28.4 + v.z;
    });
  }

  // ── Kalite laboratuvarı ────────────────────────────────────
  const lab = new THREE.Group();
  scene.add(lab);
  (() => {
    const gl = glass('#7dd3fc', 0.13);
    const frame = mat('#94a3b8', 0.4, 0.6);
    const x0 = -6, x1 = 8, z0 = 10, z1 = 24, h = 3;
    box(x1 - x0, h, 0.05, gl, (x0 + x1) / 2, h / 2, z0, lab).castShadow = false;
    box(x1 - x0, h, 0.05, gl, (x0 + x1) / 2, h / 2, z1, lab).castShadow = false;
    box(0.05, h, z1 - z0, gl, x0, h / 2, (z0 + z1) / 2, lab).castShadow = false;
    box(0.05, h, z1 - z0, gl, x1, h / 2, (z0 + z1) / 2, lab).castShadow = false;
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [1, z0], [1, z1]]) box(0.12, h, 0.12, frame, x, h / 2, z, lab);
    box(x1 - x0, 0.1, 0.1, frame, (x0 + x1) / 2, h, z0, lab);
    box(x1 - x0, 0.1, 0.1, frame, (x0 + x1) / 2, h, z1, lab);
    // CMM ölçüm makinesi
    box(2.4, 0.9, 1.6, mat('#334155', 0.3, 0.2), -2.5, 0.45, 14, lab);
    for (const x of [-3.5, -1.5]) box(0.12, 1.2, 0.12, mat('#e2e8f0', 0.4, 0.3), x, 1.5, 14, lab);
    box(2.2, 0.18, 0.2, mat('#e2e8f0', 0.4, 0.3), -2.5, 2.1, 14, lab);
    // masalar
    for (let i = 0; i < 3; i++) {
      const x = 2 + i * 2;
      box(1.6, 0.06, 0.8, mat('#e5e7eb', 0.5), x, 0.76, 21.5, lab);
      box(0.06, 0.76, 0.7, mat('#64748b'), x - 0.75, 0.38, 21.5, lab);
      box(0.06, 0.76, 0.7, mat('#64748b'), x + 0.75, 0.38, 21.5, lab);
      const scr = box(0.7, 0.42, 0.04, mat('#0f172a'), x, 1.1, 21.8, lab);
      box(0.64, 0.36, 0.01, mat('#22d3ee', 0.3, 0, { emissive: '#0ea5e9', emissiveIntensity: 0.9 }), 0, 0, -0.03, scr);
    }
    person(lab, 3, 20.6, '#0ea5e9').rotation.y = 0;
  })();
  const labHit = new THREE.Mesh(new THREE.BoxGeometry(14, 3, 14), new THREE.MeshBasicMaterial());
  labHit.position.set(1, 1.5, 17);
  labHit.visible = false;
  labHit.userData.hit = true;
  const labPick = new THREE.Group();
  labPick.add(labHit);
  scene.add(labPick);
  register(labPick, { type: 'lab', id: 'QC' });

  // ── Arama işaretçileri ─────────────────────────────────────
  // ── Depo uyarı etiketleri: biten / siparişi geciken malzemenin rafı üstünde ──
  const alertGroup = new THREE.Group();
  scene.add(alertGroup);
  const alertLabels = {};
  function setAlerts(list = []) {
    const keys = new Set();
    list.forEach((a) => {
      const v = cellViz[a.id];
      if (!v) return;
      let l = alertLabels[a.id];
      if (!l) {
        const wp = v.group.position;
        l = label('', 'alert-tag', alertGroup, wp.x, wp.y + 2.1, wp.z + 0.8);
        l.element.addEventListener('click', (e) => { e.stopPropagation(); l.onClick?.(); });
        alertLabels[a.id] = l;
      }
      keys.add(a.id);
      l.visible = true;
      l.onClick = a.onClick;
      const cls = `alert-tag ${a.level}`;
      if (l.element.className !== cls) l.element.className = cls;
      if (l.element.innerHTML !== a.html) l.element.innerHTML = a.html;
    });
    Object.entries(alertLabels).forEach(([k, l]) => { if (!keys.has(k)) l.visible = false; });
  }

  const markers = new THREE.Group();
  scene.add(markers);
  const markerGeo = new THREE.ConeGeometry(0.35, 0.8, 16);
  markerGeo.rotateX(Math.PI);
  const markerMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
  function highlightCells(ids) {
    markers.clear();
    ids.forEach((id) => {
      const v = cellViz[id];
      const m = new THREE.Mesh(markerGeo, markerMat);
      const wp = v.group.position;
      m.position.set(wp.x, 7.2, wp.z);
      m.userData.baseY = 7.2;
      markers.add(m);
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 7.2 - wp.y - 1.2), markerMat);
      line.position.set(wp.x, (7.2 + wp.y + 1.2) / 2, wp.z + 0.62);
      markers.add(line);
    });
  }

  // ── Seçim / hover ──────────────────────────────────────────
  const hoverBox = new THREE.Box3Helper(new THREE.Box3(), '#ffffff');
  hoverBox.material.transparent = true;
  hoverBox.material.opacity = 0.45;
  hoverBox.visible = false;
  const selBox = new THREE.Box3Helper(new THREE.Box3(), '#38bdf8');
  selBox.visible = false;
  scene.add(hoverBox, selBox);
  let selected = null;

  function objectFor(pick) {
    if (!pick) return null;
    if (pick.type === 'machine') return machineViz[pick.id].group;
    if (pick.type === 'cell') return cellViz[pick.id].hit;
    if (pick.type === 'dock') return dockViz[pick.id].truck.visible ? dockViz[pick.id].truck : null;
    if (pick.type === 'lab') return labHit;
    return pickRoots.find((r) => r.userData.pick.type === pick.type && r.userData.pick.id === pick.id);
  }
  const tmpBox = new THREE.Box3();
  function boxOf(obj) {
    const b = new THREE.Box3();
    obj.updateWorldMatrix(true, true);
    const add = (o) => {
      if (!o.isMesh || o.userData.noBox) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      b.union(tmpBox.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
    };
    if (!obj.visible) add(obj);
    else obj.traverseVisible(add);
    return b;
  }

  function select(pick, fly = false) {
    selected = pick;
    const obj = objectFor(pick);
    selBox.visible = !!obj;
    if (obj) {
      selBox.box.copy(boxOf(obj)).expandByScalar(0.08);
      if (fly) focusBox(selBox.box);
    }
    onSelect?.(pick);
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  function pickAt(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    pointer.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pickRoots, true);
    for (const h of hits) {
      let o = h.object;
      let ok = o.visible || o.userData.hit;
      while (o && !o.userData.pick) {
        o = o.parent;
        if (o && !o.visible) ok = false;
      }
      if (o && ok && o.visible) return o.userData.pick;
    }
    return null;
  }

  let hoverPick = null;
  let downAt = null;
  renderer.domElement.addEventListener('pointermove', (ev) => {
    const p = pickAt(ev);
    if (JSON.stringify(p) !== JSON.stringify(hoverPick)) {
      hoverPick = p;
      const obj = objectFor(p);
      hoverBox.visible = !!obj;
      if (obj) hoverBox.box.copy(boxOf(obj)).expandByScalar(0.05);
      renderer.domElement.style.cursor = p ? 'pointer' : 'grab';
      onHover?.(p, ev);
    } else if (p) onHover?.(p, ev);
  });
  renderer.domElement.addEventListener('pointerdown', (ev) => (downAt = [ev.clientX, ev.clientY]));
  renderer.domElement.addEventListener('pointerup', (ev) => {
    if (!downAt || Math.hypot(ev.clientX - downAt[0], ev.clientY - downAt[1]) > 5) return;
    const p = pickAt(ev);
    select(p, !!p); // tıklanan makineye / rafa / rampaya kamera yaklaşır
  });
  renderer.domElement.addEventListener('dblclick', (ev) => {
    const p = pickAt(ev);
    if (p) select(p, true);
  });

  // ── Kamera uçuşu ───────────────────────────────────────────
  let fly = null;
  function flyTo(view) {
    let v = typeof view === 'string' ? VIEWS[view] : view;
    if (typeof view === 'string') {
      // Dar ekranlarda kamerayı geri çek
      const k = Math.max(1, 1.2 / camera.aspect);
      const t = new THREE.Vector3(...v.target);
      v = { target: v.target, pos: new THREE.Vector3(...v.pos).sub(t).multiplyScalar(k).add(t).toArray() };
    }
    fly = {
      p0: camera.position.clone(), t0: controls.target.clone(),
      p1: new THREE.Vector3(...v.pos), t1: new THREE.Vector3(...v.target),
      start: performance.now(), dur: 1300,
    };
  }
  function focusBox(b) {
    const c = b.getCenter(new THREE.Vector3());
    const size = b.getSize(new THREE.Vector3()).length();
    const dir = camera.position.clone().sub(controls.target).normalize();
    if (dir.y < 0.35) { dir.y = 0.35; dir.normalize(); }
    const dist = Math.max(7, size * 2.2);
    flyTo({ pos: c.clone().addScaledVector(dir, dist).toArray(), target: c.toArray() });
  }
  controls.addEventListener('start', () => (fly = null));

  // ── Görünüm modları ────────────────────────────────────────
  function setMode(m) {
    mode = m;
    Object.values(db.cells).forEach(updateCell);
    Object.values(machineViz).forEach((v) => (v.beam.visible = m === 'status'));
  }
  const setCritical = (codes) => (criticalSet = new Set(codes));

  function setLabels(on) {
    labelRenderer.domElement.style.display = on ? '' : 'none';
  }

  // ── Döngü ──────────────────────────────────────────────────
  const clock = new THREE.Clock();
  let inset = 0, insetTarget = 0;
  const applyInset = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (inset < 1) camera.clearViewOffset();
    else camera.setViewOffset(w + inset, h, inset, 0, w, h);
  };
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h);
    labelRenderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    applyInset();
  }
  new ResizeObserver(resize).observe(container);
  resize();
  flyTo('genel');
  fly.dur = 1;

  function animate() {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    if (fly) {
      const k = Math.min(1, (performance.now() - fly.start) / fly.dur);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      camera.position.lerpVectors(fly.p0, fly.p1, e);
      controls.target.lerpVectors(fly.t0, fly.t1, e);
      if (k >= 1) fly = null;
    }
    controls.update();
    if (Math.abs(insetTarget - inset) > 0.5) {
      inset += (insetTarget - inset) * Math.min(1, dt * 6);
      applyInset();
    }
    roof.visible = false; // çatı makasları sahneyi kapatıyordu; sadece duvar ve kolonlar kalır
    const far = camera.position.distanceTo(controls.target) > 55;
    if (far !== labelRenderer.domElement.classList.contains('compact')) labelRenderer.domElement.classList.toggle('compact', far);

    beltTex.offset.x -= dt * 2.6; // 1.3 m/s, 0.5 m desen

    Object.values(db.machines).forEach((m) => {
      const v = machineViz[m.id];
      const run = m.status === 'running';
      v.act += ((run ? 1 : 0) - v.act) * Math.min(1, dt * 3);
      const a = v.act, P = v.parts;
      v.phase = (v.phase || 0) + dt * a;
      const ph = v.phase;
      if (m.status === 'fault') {
        const on = Math.sin(t * 10) > 0;
        v.light.fault.material.emissiveIntensity = on ? 4 : 0.1;
        v.ringMat.opacity = on ? 0.95 : 0.25;
        v.beamMat.opacity = on ? 0.3 : 0.08;
      } else if (v.risky) {
        v.ringMat.opacity = 0.5 + Math.sin(t * 4) * 0.35;
      } else {
        v.ringMat.opacity = 0.75;
        v.beamMat.opacity = 0.16;
      }
      switch (m.type) {
        case 'laser':
          P.gantry.position.x = Math.sin(ph * 1.1) * 1.6;
          P.head.position.z = Math.sin(ph * 2.7) * 0.9;
          P.spark.visible = a > 0.5 && Math.random() > 0.2;
          break;
        case 'press':
          P.ram.position.y = 2.4 - 0.75 * Math.pow(Math.max(0, Math.sin(ph * 1.6)), 6);
          break;
        case 'cnc':
          P.chuck.rotation.x += dt * 18 * a;
          break;
        case 'robot':
          P.turret.rotation.y = Math.sin(ph * 0.9) * 0.7;
          P.shoulder.rotation.x = 0.25 + Math.sin(ph * 1.3) * 0.2;
          P.elbow.rotation.x = 0.55 + Math.sin(ph * 1.7 + 1) * 0.25;
          P.spark.visible = a > 0.5 && Math.random() > 0.35;
          P.spark.scale.setScalar(0.6 + Math.random() * 0.9);
          break;
        case 'paint':
          P.mist.material.opacity = a * (0.12 + Math.sin(t * 2) * 0.05);
          break;
        case 'assembly':
          P.workers.forEach((w, i) => (w.rotation.z = Math.sin(t * 2 + i) * 0.05 * (0.3 + a)));
          break;
        case 'tank':
          P.mixer.rotation.y += dt * 3 * a;
          break;
        case 'tunnel':
          P.steam.material.opacity = a * (0.15 + Math.sin(t * 3) * 0.1);
          P.steam.position.y = 3.3 + ((t * 0.6) % 1) * 0.8;
          break;
        case 'carousel':
          P.carousel.rotation.y += dt * 2.2 * a;
          break;
        case 'pack':
          P.turntable.rotation.y += dt * 1.6 * a;
          P.film.position.y = 0.6 + (Math.sin(ph * 0.8) * 0.5 + 0.5) * 1.1;
          break;
      }
    });

    // Kritik stok gözleri nabız atar
    const pulse = 0.25 + Math.sin(t * 4) * 0.25;
    Object.values(db.cells).forEach((c) => {
      const v = cellViz[c.id];
      if (!c.material) return;
      const crit = criticalSet.has(c.material);
      v.material.emissive.copy(crit ? RED : BLACK);
      v.material.emissiveIntensity = crit ? pulse : 0;
    });

    markers.children.forEach((m) => {
      if (m.userData.baseY) m.position.y = m.userData.baseY + Math.sin(t * 4) * 0.25;
    });

    updateProducts(dt);
    agents.forEach((a) => a.update(dt));
    walkers.forEach((w) => {
      w.update(dt);
      w.obj.position.y = Math.abs(Math.sin(t * 8)) * 0.04;
    });
    agents.forEach((a) => (a.obj.userData.beacon.visible = Math.sin(t * 8) > 0));
    updateTrucks(dt);

    if (selected?.type === 'dock') {
      const obj = objectFor(selected);
      if (obj) selBox.box.copy(boxOf(obj)).expandByScalar(0.08);
    }

    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
    if (++declutterTick % 3 === 0) declutter();
    requestAnimationFrame(animate);
  }

  // ── Etiketler üst üste binmesin ────────────────────────────
  // Önemli etiket (uyarı, makine durumu) yerinde kalır; çakışan daha az önemli etiket yukarı kaydırılır,
  // yer yoksa gizlenir. Kamera her hareket ettiğinde yeniden hesaplanır.
  let declutterTick = 0;
  const PRIO = [['alert-tag', 0], ['neck-label', 1], ['m-label', 1], ['dock-label', 2], ['flow-tag', 3], ['zone-label', 4], ['rack-label', 5]];
  const prioOf = (el) => (PRIO.find(([c]) => el.classList.contains(c)) ?? [null, 6])[1];
  function declutter() {
    const els = [...labelRenderer.domElement.children].filter((e) => e.style.display !== 'none' && e.textContent.trim());
    els.forEach((e) => { e.style.marginTop = ''; e.style.visibility = ''; });
    const items = els.map((e) => ({ e, r: e.getBoundingClientRect(), p: prioOf(e) })).filter((x) => x.r.width > 0)
      .sort((a, b) => a.p - b.p || b.r.top - a.r.top);
    const placed = [];
    const hit = (a, b) => a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
    items.forEach((it) => {
      let r = { left: it.r.left, right: it.r.right, top: it.r.top, bottom: it.r.bottom };
      let dy = 0;
      for (let k = 0; k < 4; k++) {
        const o = placed.find((q) => hit(r, q));
        if (!o) break;
        const up = r.bottom - o.top + 3;
        dy -= up; r = { ...r, top: r.top - up, bottom: r.bottom - up };
      }
      if (placed.some((q) => hit(r, q))) { it.e.style.visibility = 'hidden'; return; }
      if (dy) it.e.style.marginTop = `${dy}px`;
      placed.push(r);
    });
  }
  animate();

  // ── Yatırım: hayalet makine ────────────────────────────────
  const ghostMat = new THREE.MeshStandardMaterial({ color: '#7b68ee', transparent: true, opacity: 0.38, depthWrite: false, emissive: '#7b68ee', emissiveIntensity: 0.5 });
  let ghost = null;
  function clearGhost() {
    if (!ghost) return;
    ghost.traverse((o) => o.element?.remove());
    scene.remove(ghost);
    ghost = null;
  }
  function showGhost(cand, html) {
    clearGhost();
    const idx = Object.keys(db.machines).indexOf(cand.istasyon);
    const x = MACHINE_X[idx] ?? 18;
    ghost = new THREE.Group();
    ghost.position.set(x, 0, LINE_Z + 6.8);
    scene.add(ghost);
    buildModel(ghost, cand.tip);
    ghost.traverse((o) => { if (o.isMesh) { o.material = ghostMat; o.castShadow = false; } });
    const pad = new THREE.Mesh(new THREE.RingGeometry(2.6, 2.9, 48), new THREE.MeshBasicMaterial({ color: '#7b68ee', transparent: true, opacity: 0.8 }));
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.03;
    ghost.add(pad);
    // istasyona bağlantı
    const link = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 3.4), new THREE.MeshBasicMaterial({ color: '#7b68ee' }));
    link.position.set(0, 0.03, -3.7);
    ghost.add(link);
    label(html, 'm-label ghost', ghost, 0, 4.6, 0);
    flyTo({ pos: [x + 10, 13, LINE_Z + 22], target: [x, 1, LINE_Z + 3] });
  }

  // ── Darboğaz rozetleri ─────────────────────────────────────
  const neckLabels = {};
  function setBottlenecks(map = {}) {
    Object.entries(machineViz).forEach(([id, v]) => {
      if (!neckLabels[id]) neckLabels[id] = label('', 'neck-label', v.group, 0, v.height + 1.7, 0);
      neckLabels[id].visible = !!map[id];
      neckLabels[id].element.innerHTML = map[id] || '';
    });
  }

  // ── Ürün akışı: istasyondaki ürünün seri no etiketi ────────
  const flowLabels = {};
  // map: { makineId: { html, tracked } } · onClick(serial) etikete tıklanınca
  function setFlowTags(map = {}, onClick) {
    Object.entries(machineViz).forEach(([id, v]) => {
      if (!flowLabels[id]) {
        flowLabels[id] = label('', 'flow-tag', v.group, 0, v.height + 2.9, 0);
        flowLabels[id].element.addEventListener('click', (e) => {
          e.stopPropagation();
          const s = flowLabels[id].element.dataset.serial;
          if (s) flowLabels[id].onClick?.(s);
        });
      }
      const f = map[id];
      const l = flowLabels[id];
      l.visible = !!f;
      l.onClick = onClick;
      l.element.dataset.serial = f?.serial || '';
      l.element.classList.toggle('tracked', !!f?.tracked);
      l.element.classList.toggle('wait', !!f?.wait);
      if (l.element.innerHTML !== (f?.html || '')) l.element.innerHTML = f?.html || '';
    });
  }

  // ── Zaman kaydırıcı: geçmiş/gelecek gün görünümü ───────────
  function showSnapshot(day) {
    snapshot = day;
    Object.values(db.cells).forEach((c) => {
      if (!c.material) return drawCell(c, 0);
      const now = materialTotal(c.material);
      const then = Math.max(0, day.stock[c.material] ?? now);
      const qty = now > 0 ? (c.qty * then) / now : then / db.materials[c.material].cellIds.length;
      drawCell(c, Math.min(c.cap, qty));
    });
    Object.values(db.machines).forEach((m) => {
      const v = machineViz[m.id];
      const st = day.machines[m.id];
      if (!v || !st) return;
      v.ringMat.color.set(st.color);
      v.lbl.visible = st.color !== '#22c55e'; // sade görünüm: yalnızca sorunlu günler etiketlenir
      v.lbl.element.innerHTML = `<i style="background:${st.color}"></i><b>${m.name}</b><em>${st.text}</em>`;
      v.lbl.element.classList.remove('fault', 'risk');
    });
  }
  function clearSnapshot() {
    if (!snapshot) return;
    snapshot = null;
    Object.values(db.cells).forEach(updateCell);
    Object.values(db.machines).forEach((m) => updateMachine(m));
  }

  return {
    showGhost, clearGhost, setBottlenecks, setFlowTags, showSnapshot,
    focusMachine: (id) => { const g = machineViz[id]?.group; if (g) flyTo({ pos: [g.position.x + 9, 14, LINE_Z + 20], target: [g.position.x, 1, LINE_Z + 2] }); }, clearSnapshot,
    setRightInset: (px) => (insetTarget = px),
    flyTo, select, setMode, setLabels, setCritical, highlightCells, setAlerts,
    clearHighlight: () => markers.clear(),
    updateMachine, updateCell, updateShipment, newTruckArrives, purchaseDelivery,
    zoneLabels,
    // Bir 3D nesnenin ekrandaki yeri (tanıtım videosu imleci, testler)
    screenOf: (pick) => {
      const o = objectFor(pick);
      if (!o) return null;
      const c = boxOf(o).getCenter(new THREE.Vector3()).project(camera);
      const r = renderer.domElement.getBoundingClientRect();
      return { x: r.left + ((c.x + 1) / 2) * r.width, y: r.top + ((1 - c.y) / 2) * r.height };
    },
  };
}

// ─────────────────────────────────────────────────────────────
function floorTexture(paths) {
  const W = 2048, H = Math.round((2048 * 56) / 90);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const sx = W / 90, sz = H / 56;
  const X = (x) => (x + 45) * sx, Z = (z) => (z + 28) * sz;
  g.fillStyle = '#b9bec6';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 14000; i++) {
    g.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.035})`;
    g.fillRect(Math.random() * W, Math.random() * H, 3, 3);
  }
  g.strokeStyle = 'rgba(0,0,0,0.22)';
  g.lineWidth = 1.5;
  for (let x = -45; x <= 45; x += 6) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), H); g.stroke(); }
  for (let z = -28; z <= 28; z += 6) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(W, Z(z)); g.stroke(); }

  const zone = (x0, z0, x1, z1, fill) => {
    g.fillStyle = fill;
    g.fillRect(X(x0), Z(z0), (x1 - x0) * sx, (z1 - z0) * sz);
    g.strokeStyle = '#facc15';
    g.lineWidth = 0.14 * sx;
    g.strokeRect(X(x0), Z(z0), (x1 - x0) * sx, (z1 - z0) * sz);
  };
  zone(-44, -27, -13, -2, 'rgba(59,130,246,0.10)');
  zone(-44, 0, -28, 10, 'rgba(168,85,247,0.10)');
  zone(-10, -27, 44, -5, 'rgba(34,197,94,0.07)');
  zone(-6, 10, 8, 24, 'rgba(14,165,233,0.12)');
  zone(14, 6, 44, 27, 'rgba(249,115,22,0.08)');

  // Forklift güzergâhları
  g.strokeStyle = 'rgba(251,146,60,0.7)';
  g.lineWidth = 0.12 * sx;
  g.setLineDash([0.8 * sx, 0.6 * sx]);
  Object.values(paths).forEach((p) => {
    g.beginPath();
    p.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))));
    g.stroke();
  });
  g.setLineDash([]);

  // Yaya yolu
  g.fillStyle = 'rgba(34,197,94,0.25)';
  g.fillRect(X(-12), Z(2.4), 26 * sx, 1.2 * sz);
  // Rampa önleri tarama
  for (const dx of [20, 30, 40]) {
    g.save();
    g.beginPath();
    g.rect(X(dx - 2), Z(26), 4 * sx, 1.9 * sz);
    g.clip();
    for (let i = -10; i < 20; i++) {
      g.fillStyle = i % 2 ? '#facc15' : '#111827';
      g.beginPath();
      const bx = X(dx - 2) + i * 0.5 * sx;
      g.moveTo(bx, Z(26)); g.lineTo(bx + 0.5 * sx, Z(26)); g.lineTo(bx + 0.5 * sx - 1.9 * sz, Z(27.9)); g.lineTo(bx - 1.9 * sz, Z(27.9));
      g.fill();
    }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function buildBuilding(scene) {
  const solid = mat('#d4d8de', 0.8, 0.1);
  const glassM = glass('#9cc3ff', 0.08);
  const steel = mat('#c3cad3', 0.6, 0.3);
  const H = 7;
  const roof = new THREE.Group();
  scene.add(roof);
  const seg = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const g = new THREE.Group();
    g.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    g.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    box(len, 1.2, 0.3, solid, 0, 0.6, 0, g);
    box(len, H - 1.4, 0.06, glassM, 0, 1.2 + (H - 1.4) / 2, 0, g).castShadow = false;
    box(len, 0.25, 0.35, steel, 0, H - 0.1, 0, g);
    scene.add(g);
  };
  const withGaps = (fixed, from, to, gaps, axis) => {
    let cur = from;
    [...gaps, [to, to]].forEach(([a, b]) => {
      if (a > cur) axis === 'x' ? seg(cur, fixed, a, fixed) : seg(fixed, cur, fixed, a);
      cur = b;
    });
  };
  withGaps(HALL.z0, HALL.x0, HALL.x1, [], 'x');
  withGaps(HALL.z1, HALL.x0, HALL.x1, [[18, 22], [28, 32], [38, 42]], 'x');
  withGaps(HALL.x0, HALL.z0, HALL.z1, [[-0.5, 4.5]], 'z');
  withGaps(HALL.x1, HALL.z0, HALL.z1, [], 'z');

  // Kolonlar ve çatı makasları
  for (let x = HALL.x0; x <= HALL.x1; x += 10) {
    for (const z of [HALL.z0, HALL.z1]) box(0.5, H, 0.5, steel, x, H / 2, z, scene);
    box(0.25, 0.7, 56, mat('#5b6575', 0.5, 0.5), x, H + 0.25, 0, roof).castShadow = false;
  }
  for (let z = HALL.z0 + 8; z < HALL.z1; z += 8) {
    for (const x of [HALL.x0, HALL.x1]) box(0.5, H, 0.5, steel, x, H / 2, z, scene);
  }
  for (const z of [-14, 0, 14]) box(90, 0.3, 0.2, mat('#5b6575', 0.5, 0.5), 0, H + 0.5, z, roof).castShadow = false;
  // Tavan aydınlatmaları
  const lampM = mat('#ffffff', 0.2, 0, { emissive: '#fff7e0', emissiveIntensity: 1.4 });
  for (let x = -40; x <= 40; x += 10) {
    for (const z of [-21, -7, 7, 21]) {
      const l = box(1.6, 0.08, 0.3, lampM, x + 5, H - 0.2, z, roof);
      l.castShadow = false;
    }
  }
  // Kapı kepenkleri (açık)
  for (const x of [20, 30, 40]) box(4, 0.6, 0.6, mat('#9ca3af', 0.5, 0.5), x, H - 1.5, HALL.z1, scene);
  box(0.6, 0.6, 5, mat('#9ca3af', 0.5, 0.5), HALL.x0, H - 1.5, 2, scene);
  return roof;
}
