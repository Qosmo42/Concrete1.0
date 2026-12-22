import * as THREE from 'three';
import { PLACES, PlaceDef, Furniture, placeOrigin, placeExit } from '../data/places';
import type { BuildingCollider } from './cityWorld';
import { buildNamedNpcMesh } from './cityWorld';
import type { NpcDefinition } from '../types/game';

export interface BuiltPlace {
  def: PlaceDef;
  group: THREE.Group;
  colliders: BuildingCollider[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; h: number };
  origin: { x: number; z: number };
  exit: { x: number; z: number };
  /** TV screen, if the room has one: draw headlines on it */
  tv: { ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture } | null;
  doorMarker: THREE.Group;
  /** decorative people (procedural bodies; the engine swaps in Astra's models) */
  people: { root: THREE.Group; look: string; keep: THREE.Object3D[] }[];
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const key = color + JSON.stringify(opts);
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...opts });
    matCache.set(key, m);
  }
  return m;
}

function box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  b.castShadow = true;
  b.receiveShadow = true;
  return b;
}

function skylineTexture(night = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, night ? '#1e1b4b' : '#7dd3fc');
  grad.addColorStop(1, night ? '#4c1d95' : '#e0f2fe');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 128);
  let x = 0;
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  while (x < 256) {
    const w = 18 + rnd() * 30;
    const h = 30 + rnd() * 80;
    g.fillStyle = rnd() > 0.5 ? '#94a3b8' : '#64748b';
    g.fillRect(x, 128 - h, w - 3, h);
    g.fillStyle = '#fef9c3';
    for (let wy = 128 - h + 6; wy < 124; wy += 9) for (let wx = x + 3; wx < x + w - 6; wx += 7) if (rnd() > 0.55) g.fillRect(wx, wy, 3, 4);
    x += w;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Furniture footprint (w × d), height h. */
const SIZES: Record<Furniture['kind'], [number, number, number]> = {
  bed: [2.2, 0.6, 3.0],
  sofa: [2.6, 0.9, 1.0],
  tv: [2.4, 0.55, 0.6],
  counter: [3.0, 1.0, 0.8],
  table: [1.4, 0.8, 1.0],
  chair: [0.55, 0.5, 0.55],
  shelf: [2.6, 1.9, 0.6],
  plant: [0.7, 0.5, 0.7],
  desk: [1.8, 0.8, 0.9],
  rug: [4.2, 0, 3.0],
  fridge: [0.9, 1.9, 0.8],
  lab_bench: [3.2, 0.95, 1.1],
  canister: [0.7, 1.4, 0.7],
  register: [0, 0, 0],
  booth: [2.4, 0.8, 1.8],
  locker: [0.8, 2.0, 0.6],
  cell: [3.0, 2.6, 2.6],
  laundry: [0.7, 0.45, 0.7],
  lamp: [0.4, 1.7, 0.4],
};

function buildFurniture(f: Furniture, trim: string, tvOut: { tv: BuiltPlace['tv'] }): THREE.Group {
  const g = new THREE.Group();
  const [w, h, d] = SIZES[f.kind];
  const c = f.color;
  switch (f.kind) {
    case 'bed':
      g.add(box(w, 0.35, d, mat('#6b4f35'), 0, 0.18, 0));
      g.add(box(w - 0.1, 0.22, d - 0.3, mat('#f1f5f9'), 0, 0.46, 0.1));
      g.add(box(w - 0.1, 0.12, d * 0.55, mat(c ?? '#2563eb'), 0, 0.6, 0.55));
      g.add(box(0.8, 0.16, 0.5, mat('#ffffff'), -0.5, 0.64, -1.15));
      g.add(box(0.8, 0.16, 0.5, mat('#ffffff'), 0.5, 0.64, -1.15));
      g.add(box(w, 1.1, 0.12, mat('#6b4f35'), 0, 0.55, -d / 2));
      break;
    case 'sofa':
      g.add(box(w, 0.45, d, mat(c ?? '#475569'), 0, 0.23, 0));
      g.add(box(w, 0.6, 0.25, mat(c ?? '#475569'), 0, 0.6, -d / 2 + 0.12));
      g.add(box(0.25, 0.35, d, mat(c ?? '#475569'), -w / 2 + 0.12, 0.6, 0));
      g.add(box(0.25, 0.35, d, mat(c ?? '#475569'), w / 2 - 0.12, 0.6, 0));
      break;
    case 'tv': {
      g.add(box(w, h, d, mat('#3f2d1f'), 0, h / 2, 0));
      const cnv = document.createElement('canvas');
      cnv.width = 512;
      cnv.height = 256;
      const ctx = cnv.getContext('2d')!;
      const tex = new THREE.CanvasTexture(cnv);
      tex.colorSpace = THREE.SRGBColorSpace;
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(2.0, 1.1),
        new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }),
      );
      screen.position.set(0, 1.25, 0.06);
      g.add(box(2.12, 1.22, 0.08, mat('#0f172a'), 0, 1.25, 0));
      g.add(screen);
      tvOut.tv = { ctx, tex };
      break;
    }
    case 'counter':
      g.add(box(w, h, d, mat(c ?? '#e7e5e4'), 0, h / 2, 0));
      g.add(box(w + 0.1, 0.06, d + 0.1, mat('#334155'), 0, h + 0.03, 0));
      break;
    case 'table':
      g.add(box(w, 0.08, d, mat('#8b5e34'), 0, h, 0));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.08, h, 0.08, mat('#5b3b20'), sx * (w / 2 - 0.1), h / 2, sz * (d / 2 - 0.1)));
      break;
    case 'chair':
      g.add(box(w, 0.08, d, mat('#8b5e34'), 0, h, 0));
      g.add(box(w, 0.55, 0.06, mat('#8b5e34'), 0, h + 0.3, -d / 2));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.06, h, 0.06, mat('#5b3b20'), sx * (w / 2 - 0.05), h / 2, sz * (d / 2 - 0.05)));
      break;
    case 'shelf': {
      g.add(box(w, h, d, mat(c ?? '#78716c'), 0, h / 2, 0));
      const colors = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#f8fafc'];
      for (let row = 0; row < 3; row++) {
        for (let i = 0; i < 6; i++) {
          g.add(box(0.3, 0.35, 0.3, mat(colors[(i + row) % colors.length]), -w / 2 + 0.3 + i * 0.4, 0.45 + row * 0.55, d / 2 + 0.02));
        }
      }
      break;
    }
    case 'plant': {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.5, 10), mat('#b45309'));
      pot.position.y = 0.25;
      const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), mat('#16a34a'));
      leaves.position.y = 1.0;
      leaves.castShadow = true;
      g.add(pot, leaves);
      break;
    }
    case 'desk':
      g.add(box(w, 0.08, d, mat(c ?? '#cbd5e1'), 0, h, 0));
      g.add(box(0.5, h, d, mat('#94a3b8'), -w / 2 + 0.25, h / 2, 0));
      g.add(box(0.6, 0.4, 0.06, mat('#0f172a'), 0.2, h + 0.25, -0.2));
      break;
    case 'rug': {
      const r = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(c ?? '#9f1239'));
      r.rotation.x = -Math.PI / 2;
      r.position.y = 0.015;
      r.receiveShadow = true;
      g.add(r);
      break;
    }
    case 'fridge':
      g.add(box(w, h, d, mat('#e2e8f0', { metalness: 0.3, roughness: 0.4 }), 0, h / 2, 0));
      g.add(box(0.05, 0.6, 0.05, mat('#64748b'), w / 2 - 0.15, 1.2, d / 2 + 0.03));
      break;
    case 'lab_bench':
      g.add(box(w, h, d, mat('#f1f5f9'), 0, h / 2, 0));
      g.add(box(w + 0.05, 0.06, d + 0.05, mat('#0f172a'), 0, h + 0.03, 0));
      for (let i = 0; i < 4; i++) {
        const flask = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.14, 0.32, 8),
          mat(['#22d3ee', '#a3e635', '#f472b6', '#facc15'][i], { emissive: ['#22d3ee', '#a3e635', '#f472b6', '#facc15'][i], emissiveIntensity: 0.6, transparent: true, opacity: 0.8 }),
        );
        flask.position.set(-w / 2 + 0.5 + i * 0.7, h + 0.2, 0);
        g.add(flask);
      }
      break;
    case 'canister': {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, h, 14),
        mat('#38bdf8', { emissive: '#0ea5e9', emissiveIntensity: 0.9, transparent: true, opacity: 0.85 }),
      );
      body.position.y = h / 2;
      g.add(body, box(0.72, 0.12, 0.72, mat('#334155'), 0, h + 0.06, 0), box(0.72, 0.12, 0.72, mat('#334155'), 0, 0.06, 0));
      break;
    }
    case 'register':
      g.add(box(0.5, 0.3, 0.4, mat('#1e293b'), 0, 1.15, 0));
      break;
    case 'booth':
      g.add(box(1.2, 0.08, 0.9, mat('#f8fafc'), 0, 0.78, 0));
      g.add(box(0.12, 0.78, 0.12, mat('#94a3b8'), 0, 0.39, 0));
      for (const s of [-1, 1]) {
        g.add(box(w * 0.55, 0.45, 0.5, mat(trim), 0, 0.23, s * 0.75));
        g.add(box(w * 0.55, 0.7, 0.15, mat(trim), 0, 0.7, s * 0.95));
      }
      break;
    case 'locker':
      g.add(box(w, h, d, mat('#64748b', { metalness: 0.5, roughness: 0.4 }), 0, h / 2, 0));
      g.add(box(0.03, h - 0.2, 0.02, mat('#334155'), 0, h / 2, d / 2 + 0.01));
      break;
    case 'cell':
      for (let i = 0; i <= 10; i++) g.add(box(0.06, h, 0.06, mat('#334155', { metalness: 0.7 }), -w / 2 + i * (w / 10), h / 2, d / 2));
      g.add(box(w, 0.1, 0.1, mat('#334155'), 0, h, d / 2));
      g.add(box(1.6, 0.4, 0.7, mat('#78716c'), 0.5, 0.2, -0.6));
      break;
    case 'laundry': {
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.3, h, 10), mat('#d6d3d1'));
      basket.position.y = h / 2;
      const clothes = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 0), mat('#60a5fa'));
      clothes.position.y = h;
      g.add(basket, clothes);
      break;
    }
    case 'lamp': {
      g.add(box(0.06, h, 0.06, mat('#1f2937'), 0, h / 2, 0));
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.35, 12, 1, true), mat('#fde68a', { emissive: '#fbbf24', emissiveIntensity: 0.7, side: THREE.DoubleSide }));
      shade.position.y = h;
      g.add(shade);
      break;
    }
  }
  g.position.set(f.x, 0, f.z);
  g.rotation.y = (f.rot ?? 0) * (Math.PI / 2);
  return g;
}

const PEOPLE_LOOK: Record<string, Pick<NpcDefinition, 'outfitStyle' | 'primaryColor' | 'secondaryColor' | 'accentColor'>> = {
  clerk: { outfitStyle: 'bodega', primaryColor: '#0d9488', secondaryColor: '#f8fafc', accentColor: '#14b8a6' },
  patron: { outfitStyle: 'harbor', primaryColor: '#7c3aed', secondaryColor: '#1e293b', accentColor: '#c4b5fd' },
  officer: { outfitStyle: 'officer', primaryColor: '#1e3a8a', secondaryColor: '#0f172a', accentColor: '#38bdf8' },
  scientist: { outfitStyle: 'scientist', primaryColor: '#f8fafc', secondaryColor: '#334155', accentColor: '#10b981' },
};
const SKINS = ['#f3cfb6', '#c68b65', '#8d5524', '#e6b89c', '#5c3a21'];

export function buildPlace(def: PlaceDef): BuiltPlace {
  const origin = placeOrigin(def.id);
  const { w, d, h } = def.size;
  const group = new THREE.Group();
  group.position.set(origin.x, 0, origin.z);
  const colliders: BuildingCollider[] = [];
  const addCol = (lx: number, lz: number, cw: number, cd: number, ch: number) =>
    colliders.push({ minX: origin.x + lx - cw / 2, maxX: origin.x + lx + cw / 2, minZ: origin.z + lz - cd / 2, maxZ: origin.z + lz + cd / 2, height: ch });

  // floor, walls, ceiling
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(def.floor, { roughness: 0.6 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.01;
  floor.receiveShadow = true;
  group.add(floor);
  const wallMat = mat(def.wall, { roughness: 0.9 });
  const t = 0.3;
  group.add(box(w + t * 2, h, t, wallMat, 0, h / 2, -d / 2 - t / 2));
  group.add(box(w + t * 2, h, t, wallMat, 0, h / 2, d / 2 + t / 2));
  group.add(box(t, h, d, wallMat, -w / 2 - t / 2, h / 2, 0));
  group.add(box(t, h, d, wallMat, w / 2 + t / 2, h / 2, 0));
  const ceil = box(w + t * 2, 0.2, d + t * 2, mat('#f8fafc'), 0, h + 0.1, 0);
  ceil.castShadow = false;
  group.add(ceil);
  // skirting trim
  const trimMat = mat(def.trim);
  group.add(box(w, 0.18, 0.04, trimMat, 0, 0.09, -d / 2 + 0.02));
  group.add(box(0.04, 0.18, d, trimMat, -w / 2 + 0.02, 0.09, 0));
  group.add(box(0.04, 0.18, d, trimMat, w / 2 - 0.02, 0.09, 0));
  // wall colliders (tall: no hopping out)
  const big = h + 30;
  addCol(0, -d / 2 - 0.5, w + 2, 1, big);
  addCol(0, d / 2 + 0.5, w + 2, 1, big);
  addCol(-w / 2 - 0.5, 0, 1, d + 2, big);
  addCol(w / 2 + 0.5, 0, 1, d + 2, big);

  // street door on the +z wall
  const doorMat = mat(def.trim, { roughness: 0.5 });
  group.add(box(1.5, 2.3, 0.08, doorMat, 0, 1.15, d / 2 - 0.05));
  group.add(box(1.8, 0.15, 0.14, mat('#f8fafc'), 0, 2.38, d / 2 - 0.05));
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), mat('#facc15', { metalness: 0.8 }));
  knob.position.set(0.55, 1.1, d / 2 - 0.12);
  group.add(knob);
  const exitGlow = new THREE.Mesh(
    new THREE.RingGeometry(0.7, 0.9, 28),
    new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }),
  );
  exitGlow.rotation.x = -Math.PI / 2;
  exitGlow.position.set(0, 0.03, d / 2 - 1.1);
  group.add(exitGlow);

  // blue rings where you can do something (sleep, shop, eat…)
  for (const sv of def.services ?? []) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.72, 24),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(sv.x, 0.035, sv.z);
    group.add(ring);
  }

  // windows on the side walls
  const sky = skylineTexture();
  const winMat = new THREE.MeshBasicMaterial({ map: sky, toneMapped: false });
  for (let i = 0; i < def.windows; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const zPos = def.windows > 2 ? (i - 1) * 3 : -1;
    const win = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.5), winMat);
    win.position.set(side * (w / 2 - 0.01), 1.9, zPos);
    win.rotation.y = -side * (Math.PI / 2);
    group.add(win);
    const frame = box(0.06, 1.7, 2.4, mat('#f8fafc'), side * (w / 2 - 0.03), 1.9, zPos);
    frame.castShadow = false;
    group.add(frame);
  }

  // furniture
  const tvOut: { tv: BuiltPlace['tv'] } = { tv: null };
  for (const f of def.furniture) {
    const fg = buildFurniture(f, def.trim, tvOut);
    fg.name = `furniture:${f.kind}`;
    group.add(fg);
    const [fw, fh, fd] = SIZES[f.kind];
    if (fh <= 0 || f.kind === 'chair' || f.kind === 'lamp') continue;
    const odd = (f.rot ?? 0) % 2 === 1;
    addCol(f.x, f.z, (odd ? fd : fw) - 0.5, (odd ? fw : fd) - 0.5, f.kind === 'cell' ? 0.4 : fh);
  }

  // decorative people
  const people: BuiltPlace['people'] = [];
  (def.people ?? []).forEach((p, i) => {
    const look = PEOPLE_LOOK[p.look];
    const fake = {
      id: `${def.id}_p${i}`,
      name: '',
      role: '',
      district: def.district,
      position: { x: p.x, z: p.z },
      yaw: p.yaw,
      ...look,
      skinTone: SKINS[(i * 3 + def.id.length) % SKINS.length],
      hairColor: '#1f2937',
      idleLines: [],
    } as NpcDefinition;
    const m = buildNamedNpcMesh(fake);
    m.markerGroup.visible = false;
    group.add(m.root);
    people.push({ root: m.root, look: p.look, keep: [m.markerGroup] });
  });

  // lights: warm room light (no shadow, cheap) + fill
  const lamp = new THREE.PointLight(def.light, 60, Math.max(w, d) * 1.6, 1.4);
  lamp.position.set(0, h - 0.4, 0);
  group.add(lamp);
  const fixture = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 16), new THREE.MeshBasicMaterial({ color: '#fffbeb' }));
  fixture.position.set(0, h - 0.04, 0);
  group.add(fixture);

  // street-side door marker (added to the city by the engine)
  const doorMarker = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.75, 1.0, 32),
    new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.07;
  const frameL = box(0.18, 2.6, 0.18, mat(def.trim), -0.9, 1.3, -0.35);
  const frameR = box(0.18, 2.6, 0.18, mat(def.trim), 0.9, 1.3, -0.35);
  const lintel = box(2.0, 0.22, 0.2, mat(def.trim), 0, 2.65, -0.35);
  const panel = box(1.5, 2.4, 0.05, mat('#1e293b'), 0, 1.2, -0.42);
  doorMarker.add(ring, frameL, frameR, lintel, panel);
  doorMarker.position.set(def.door.x, 0, def.door.z);
  doorMarker.rotation.y = def.door.yaw;

  return {
    people,
    def,
    group,
    colliders,
    bounds: { minX: origin.x - w / 2 + 0.45, maxX: origin.x + w / 2 - 0.45, minZ: origin.z - d / 2 + 0.45, maxZ: origin.z + d / 2 - 0.45, h },
    origin,
    exit: placeExit(def),
    tv: tvOut.tv,
    doorMarker,
  };
}

export function buildAllPlaces(): BuiltPlace[] {
  return PLACES.map(buildPlace);
}

let HEADLINES: string[][] = [
  ['NMN NEWS', 'Genesis Lab to unveil “miracle” cell tech today'],
  ['HARBORFRONT', 'Third Vektor cargo theft this week. Police baffled'],
  ['WEATHER', 'Sunny, 24°. Perfect for a walk to work'],
  ['BUSINESS', 'Voss Dynamics stock hits record high'],
  ['CITY', 'Old Brick Quarter rents up 12%. Residents worried'],
];

/** The TV news follows the story and your reputation. */
export function setHeadlines(list: string[][]) {
  if (list.length) HEADLINES = list;
}

export function drawTv(tv: NonNullable<BuiltPlace['tv']>, i: number) {
  const [tag, text] = HEADLINES[i % HEADLINES.length];
  const g = tv.ctx;
  g.fillStyle = '#0b1220';
  g.fillRect(0, 0, 512, 256);
  g.fillStyle = '#1d4ed8';
  g.fillRect(0, 0, 512, 52);
  g.fillStyle = '#ffffff';
  g.font = 'bold 30px sans-serif';
  g.fillText('NMN  LIVE', 18, 37);
  g.fillStyle = '#dc2626';
  g.fillRect(380, 12, 112, 30);
  g.fillStyle = '#fff';
  g.font = 'bold 20px sans-serif';
  g.fillText('● LIVE', 398, 34);
  g.fillStyle = '#facc15';
  g.font = 'bold 22px sans-serif';
  g.fillText(tag, 20, 110);
  g.fillStyle = '#f8fafc';
  g.font = 'bold 30px sans-serif';
  const words = text.split(' ');
  let line = '';
  let y = 150;
  for (const w of words) {
    if (g.measureText(line + w).width > 470) {
      g.fillText(line, 20, y);
      line = '';
      y += 38;
    }
    line += w + ' ';
  }
  g.fillText(line, 20, y);
  tv.tex.needsUpdate = true;
}
