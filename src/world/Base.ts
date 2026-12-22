import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, type DataTexture, type IUniform } from 'three';
import { Rng } from '../core/random';
import { HullBuilder, ngon } from '../gfx/HullBuilder';
import { createHullMaterial } from '../gfx/materials';
import { M } from '../gfx/palette';
import { createDeckDecals } from '../gfx/textures';
import { DECK_Y, GUN_DECK_Y } from '../sim/balance';

const TERRACE_Y = 57;

/** The installation: gun emplacement, rooftop equipment and the terrace below. */
export class Base {
  readonly group = new Group();
  readonly triangles: number;
  private radar: Mesh;

  constructor(detail: DataTexture, glow: IUniform<number>) {
    const mat = createHullMaterial({ detail, scale: 0.24, normalStrength: 0.2, glowScale: glow });
    const b = new HullBuilder();
    deck(b);
    emplacement(b);
    rooftopEquipment(b);
    terrace(b);
    const stat = new Mesh(b.build(), mat);
    stat.castShadow = stat.receiveShadow = true;
    stat.matrixAutoUpdate = false;

    const r = new HullBuilder();
    radarHead(r);
    this.radar = new Mesh(r.build(), mat);
    this.radar.position.set(-15, DECK_Y + 4.3, -17);
    this.radar.castShadow = this.radar.receiveShadow = true;
    this.triangles = b.triangles + r.triangles;
    this.group.add(stat, this.radar, this.markings());
  }

  update(dt: number): void { this.radar.rotation.y += dt * 0.7; }

  private markings(): Mesh {
    const m = new Mesh(
      new PlaneGeometry(15, 15).rotateX(-Math.PI / 2),
      new MeshStandardMaterial({ map: createDeckDecals(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.7 }),
    );
    m.position.set(2, TERRACE_Y + 0.14, -44);
    m.receiveShadow = true;
    return m;
  }
}

function deck(b: HullBuilder): void {
  const r = new Rng(12);
  for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) {
    const tone = r.next();
    b.use(tone < 0.12 ? M.armourDark : tone < 0.55 ? M.concrete : M.concreteDark);
    b.at([-18 + i * 4, DECK_Y - 0.25, -22 + j * 4], () => {
      b.box(3.95, 0.5, 3.95, 0.05);
      if (tone < 0.12) for (let k = 0; k < 7; k++) b.use(M.steel).at([0, 0.27, -1.5 + k * 0.5], () => b.box(3.4, 0.06, 0.12, 0.02)); // grating
    });
  }
  b.use(M.concreteDark).at([0, DECK_Y - 3.4, -2], () => b.box(40.6, 5.8, 40.6, 0.3));
  // Perimeter kerb, railing and edge lights
  const edge = (x0: number, z0: number, x1: number, z1: number): void => {
    b.use(M.armour).beam([x0, DECK_Y + 0.2, z0], [x1, DECK_Y + 0.2, z1], 0.55, 0.5, 0.08);
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 2.5);
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
      b.use(M.gunmetal).beam([x, DECK_Y + 0.4, z], [x, DECK_Y + 1.15, z], 0.07, 0.07, 0.01);
      if (i % 3 === 1) b.use(M.amberGlow).at([x, DECK_Y + 0.5, z], () => b.box(0.34, 0.09, 0.34, 0.02));
    }
    for (const y of [0.8, 1.15]) b.use(M.steel).beam([x0, DECK_Y + y, z0], [x1, DECK_Y + y, z1], 0.055, 0.055, 0.01);
  };
  edge(-19.8, -23.8, 19.8, -23.8);
  edge(-19.8, -23.8, -19.8, 17.8);
  edge(19.8, -23.8, 19.8, 17.8);
}

function emplacement(b: HullBuilder): void {
  // Armoured plinth lifting the gun clear of the rooftop
  const top = GUN_DECK_Y, h = top - DECK_Y;
  b.at([0, DECK_Y + h / 2 - 0.1, 0], () => {
    b.use(M.concreteDark).prism(ngon(12, 4.6, Math.PI / 12), h - 0.2, 0.2);
    b.use(M.armourDark).at([0, 0, h / 2 - 0.05], () => b.prism(ngon(12, 4.35, Math.PI / 12), 0.35, 0.08));
  }, [-Math.PI / 2, 0, 0]);
  for (let i = 0; i < 12; i++) b.at([0, DECK_Y, 0], () => b.at([0, h / 2, -4.5], () => {
    b.use(M.armour).box(1.5, h * 0.8, 0.22, 0.06);
    b.use(M.gunmetal).at([0, -h * 0.3, -0.2], () => b.box(1.7, 0.4, 0.5, 0.08));
    if (i % 2) b.use(M.amberGlow).at([0, h * 0.28, -0.13], () => b.box(0.7, 0.07, 0.04, 0.01));
  }), [0, (i / 12) * Math.PI * 2, 0]);
  // Faceted parapet: alternating tall plates and lower firing slots
  const n = 13, R = 3.6;
  for (let i = 0; i < n; i++) {
    const a = ((i - (n - 1) / 2) / (n - 1)) * 4.1, tall = i % 2 ? 1.28 : 1.08;
    b.at([Math.sin(a) * R, top, -Math.cos(a) * R], () => {
      b.use(i % 2 ? M.olive : M.armour).at([0, tall / 2, 0], () => b.box(1.14, tall, 0.2, 0.05), [0.16, 0, 0]);
      b.use(M.gunmetal).at([0, tall, 0.1], () => b.box(1.16, 0.07, 0.26, 0.02), [0.16, 0, 0]);
      b.use(M.armourDark).at([0.56, 0.5, 0.14], () => b.box(0.14, 1.05, 0.2, 0.04), [0.16, 0, 0]);
      for (const x of [-0.42, 0.42]) for (const y of [0.3, tall - 0.18]) b.use(M.steel).at([x, y, 0.13 + (y - tall / 2) * 0.16], () => b.cyl(0.03, 0.05, 6));
      if (i % 3 === 0) b.use(M.hazard).at([0, tall - 0.3, 0.13], () => b.box(0.5, 0.07, 0.03, 0.01), [0.16, 0, 0]);
      if (i % 4 === 2) b.use(M.amberGlow).at([0, tall - 0.16, 0.14], () => b.box(0.2, 0.025, 0.03, 0.005), [0.16, 0, 0]);
    }, [0, -a, 0]);
  }
  b.mirror(() => {
    b.use(M.olive).at([2.1, top + 0.3, -1.6], () => { b.box(0.8, 0.5, 0.44, 0.04); b.use(M.gunmetal).at([0, 0.27, 0], () => b.box(0.84, 0.06, 0.48, 0.015)); }, [0, 0.5, 0]);
    b.use(M.rubber).pipe([[3.4, DECK_Y + 0.08, -3.4], [4.4, DECK_Y + 0.08, -6], [9, DECK_Y + 0.08, -8]], 0.09);
  });
}

function rooftopEquipment(b: HullBuilder): void {
  const y = DECK_Y;
  // Radar pedestal (left)
  b.at([-15, y, -17], () => {
    b.use(M.armour).at([0, 0.6, 0], () => b.box(3.4, 1.2, 3.4, 0.12));
    b.use(M.armourDark).at([0, 2.4, 0], () => b.prism(ngon(8, 0.95, Math.PI / 8), 2.6, 0.1, 0.8), [Math.PI / 2, 0, 0]);
    b.use(M.steel).at([0, 3.9, 0], () => b.cyl(1.05, 0.4, 20), [Math.PI / 2, 0, 0]);
    b.use(M.hazard).at([0, 1.25, 1.2], () => b.box(2.8, 0.12, 0.3, 0.03));
    for (const s of [-1, 1]) b.use(M.gunmetal).beam([s * 1.5, 0.2, 1.5], [s * 0.6, 3.2, 0.5], 0.16);
  });
  // Lattice comms mast (right)
  b.at([14, y, -18], () => {
    const H = 13;
    b.use(M.armour).at([0, 0.5, 0], () => b.box(3, 1, 3, 0.1));
    b.use(M.gunmetal);
    const leg = (h: number): number => 0.95 - (h / H) * 0.65;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.beam([sx * leg(0), 1, sz * leg(0)], [sx * leg(H), H, sz * leg(H)], 0.13);
    for (let k = 0; k < 8; k++) {
      const h0 = 1 + (k * (H - 1)) / 8, h1 = 1 + ((k + 1) * (H - 1)) / 8, a = leg(h0), c = leg(h1);
      for (const s of [-1, 1]) {
        b.beam([-a, h0, s * a], [c, h1, s * c], 0.055); b.beam([s * a, h0, a], [s * c, h1, -c], 0.055);
        b.beam([-c, h1, s * c], [c, h1, s * c], 0.055); b.beam([s * c, h1, -c], [s * c, h1, c], 0.055);
      }
    }
    for (const [h, yaw, r] of [[8.2, 0.5, 0.75], [10, -0.7, 0.55], [6.4, 2.6, 0.6]] as const) b.use(M.white).at([0, h, 0], () => {
      b.at([0, 0, -0.95], () => { b.lathe([[-0.3, 0.02], [-0.12, r * 0.7], [0.02, r], [0.06, r], [-0.06, r * 0.66], [-0.2, 0.02]], 20); b.use(M.gunmetal).at([0, 0, 0.15], () => b.cyl(0.1, 0.7, 8)); }, [0, Math.PI, 0]);
    }, [0, yaw, 0]);
    b.use(M.steel).beam([0, H, 0], [0, H + 4, 0], 0.07);
    b.use(M.redGlow).at([0, H + 4, 0], () => b.box(0.22, 0.3, 0.22, 0.04));
    b.use(M.redGlow).at([0.4, 7, 0.5], () => b.box(0.16, 0.2, 0.16, 0.03));
  });
  // Air handling units: housings, louvres and fans
  for (const [x, z, w] of [[-5, -21.2, 4.2], [7, -20.4, 3.6]] as const) b.at([x, y, z], () => {
    b.use(M.armour).at([0, 0.48, 0], () => b.box(w, 0.9, 2, 0.07));
    for (let k = 0; k < 8; k++) b.use(M.armourDark).at([-w / 2 + 0.4 + (k * (w - 0.8)) / 7, 0.48, 1.02], () => b.box(0.16, 0.62, 0.08, 0.02), [0, 0.4, 0]);
    for (const s of [-1, 1]) b.at([s * w * 0.24, 0.98, 0], () => { b.use(M.gunmetal).ring(0.72, 0.6, 0.18, 18); b.use(M.steel); for (let k = 0; k < 5; k++) b.at([0, 0, 0], () => b.at([0.3, 0, 0], () => b.box(0.55, 0.16, 0.03, 0.005), [0.5, 0, 0]), [0, 0, k * 1.257]); }, [Math.PI / 2, 0, 0]);
  });
  // Generators with exhausts, flanking the emplacement
  b.mirror(() => b.at([11.5, y, -9], () => {
    b.use(M.olive).at([0, 0.78, 0], () => b.box(2.2, 1.45, 3.6, 0.1));
    b.use(M.armourDark).at([0, 1.56, 0], () => b.box(1.7, 0.14, 3.1, 0.04));
    for (let k = 0; k < 6; k++) b.use(M.gunmetal).at([-1.12, 0.85, -1.3 + k * 0.5], () => b.box(0.06, 0.9, 0.3, 0.02));
    b.use(M.copper).pipe([[0.6, 1.5, 1], [0.6, 2.2, 1], [0.6, 2.35, 1.5]], 0.11);
    b.use(M.cyanGlow).at([-1.14, 1.3, 1.5], () => b.box(0.04, 0.07, 0.3, 0.01));
    b.use(M.rubber).pipe([[-0.9, 0.1, 1.8], [-2.4, 0.08, 3], [-2.6, 0.08, 6]], 0.08);
  }));
  // Interceptor pods, silent: their magazines are why the gun is manned
  b.mirror(() => b.at([16.6, y, -12.4], () => {
    b.use(M.armourDark).at([0, 0.5, 0], () => b.cyl(0.9, 1, 14), [Math.PI / 2, 0, 0]);
    b.use(M.olive).at([0, 1.75, 0], () => {
      b.box(2.2, 1.5, 2.6, 0.1);
      for (const i of [-1, 0, 1]) for (const j of [-0.5, 0.5]) { b.use(M.gunmetal).at([i * 0.66, j * 0.66, -1.3], () => b.ring(0.28, 0.21, 0.12, 12)); b.use(M.rubber).at([i * 0.66, j * 0.66, -1.28], () => b.cyl(0.21, 0.06, 12)); }
    }, [0.42, 0.25, 0]);
  }));
  // Floodlight masts
  b.mirror(() => b.at([18.6, y, -22.6], () => {
    b.use(M.gunmetal).beam([0, 0, 0], [0, 5, 0], 0.16);
    b.beam([-0.8, 4.8, 0], [0.8, 4.8, 0], 0.12);
    for (const x of [-0.6, 0, 0.6]) b.at([x, 5.05, 0.05], () => { b.use(M.armourDark).box(0.46, 0.34, 0.24, 0.04); b.use(M.coolGlow).at([0, 0, 0.13], () => b.box(0.36, 0.24, 0.03, 0.01)); }, [0.5, 0, 0]);
  }));
}

function radarHead(b: HullBuilder): void {
  b.use(M.gunmetal).at([0, 0.3, 0.1], () => b.box(0.9, 0.6, 1.1, 0.08));
  b.use(M.armour);
  for (let i = 0; i < 9; i++) { // faceted parabolic reflector
    const u = (i - 4) / 4;
    b.at([u * 2.7, 1.35, -0.75 + u * u * 0.8], () => b.box(0.68, 1.7, 0.07, 0.02), [-0.14, -u * 0.55, 0]);
  }
  b.use(M.gunmetal);
  for (const y of [0.85, 1.85]) for (let i = 0; i < 8; i++) {
    const u = (i - 4) / 4, v = (i - 3) / 4;
    b.beam([u * 2.7, y, -0.62 + u * u * 0.8], [v * 2.7, y, -0.62 + v * v * 0.8], 0.1);
  }
  b.beam([0, 0.4, 0], [0, 0.9, -2.2], 0.12);
  b.use(M.copper).at([0, 1.15, -2.2], () => b.box(0.7, 0.42, 0.35, 0.06));
  b.use(M.redGlow).at([0, 2.32, -0.65], () => b.box(0.16, 0.14, 0.16, 0.03));
}

function terrace(b: HullBuilder): void {
  const T = TERRACE_Y, r = new Rng(77);
  for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) {
    b.use(r.chance(0.5) ? M.concrete : M.concreteDark).at([-45.8 + i * 8.33, T - 0.3, -56 + j * 8], () => b.box(8.25, 0.6, 7.92, 0.07));
  }
  b.use(M.concreteDark).at([0, T - 29.4, -18], () => b.box(100, 57.6, 84, 0.6));
  for (let i = 0; i < 13; i++) b.use(M.concrete).at([-48 + i * 8, T - 16, -60.4], () => b.box(1.6, 34, 1.6, 0.2));
  b.use(M.armour).beam([-50, T + 0.5, -60], [50, T + 0.5, -60], 0.8, 1.1);
  for (const s of [-1, 1]) b.beam([s * 50, T + 0.5, -60], [s * 50, T + 0.5, 20], 0.8, 1.1);
  for (let i = 0; i < 17; i++) b.use(i % 2 ? M.amberGlow : M.redGlow).at([-48 + i * 6, T + 1.12, -60], () => b.box(0.5, 0.1, 0.3, 0.02));

  // Shield projector domes
  for (const [x, z] of [[-30, -36], [28, -38]] as const) b.at([x, T, z], () => {
    b.use(M.armour).at([0, 0.8, 0], () => b.prism(ngon(10, 5.4), 1.6, 0.25), [Math.PI / 2, 0, 0]);
    b.use(M.white).at([0, 1.6, 0], () => b.lathe([[0, 4.1], [1.3, 3.9], [2.5, 3.1], [3.3, 1.9], [3.6, 0.9], [3.6, 0]], 20), [-Math.PI / 2, 0, 0]);
    for (let k = 0; k < 5; k++) b.use(M.gunmetal).at([0, 1.6, 0], () => b.beam([4.3, 0, 0], [2.2, 3.4, 0], 0.34), [0, k * 1.2566, 0]);
    b.use(M.cyanGlow).at([0, 1.75, 0], () => b.ring(4.35, 4.15, 0.12, 24), [Math.PI / 2, 0, 0]);
    b.use(M.copper).at([0, 5.6, 0], () => b.cyl(0.5, 1.1, 10), [Math.PI / 2, 0, 0]);
  });
  // Vehicle hangar and stores
  for (const [x, z, w, d, h] of [[-42, -50, 13, 10, 4.5], [41, -52, 14, 9, 4], [42, -26, 12, 14, 5.4], [-43, -24, 11, 16, 5]] as const) b.at([x, T, z], () => {
    b.use(M.armour).at([0, h / 2, 0], () => b.box(w, h, d, 0.25));
    b.use(M.armourDark).at([0, h + 0.2, 0], () => b.box(w * 0.86, 0.5, d * 0.8, 0.1));
    for (let k = 0; k < 4; k++) b.use(M.gunmetal).at([-w / 2 + (k + 0.5) * (w / 4), h * 0.42, d / 2 + 0.06], () => b.box((w / 4) * 0.8, h * 0.72, 0.2, 0.05));
    b.use(M.coolGlow).at([0, h * 0.88, d / 2 + 0.1], () => b.box(w * 0.7, 0.12, 0.1, 0.02));
  });
  for (let i = 0; i < 16; i++) { // stacked containers
    const x = r.chance(0.5) ? r.range(-22, -12) : r.range(14, 21);
    const mats = [M.olive, M.armourDark, { ...M.hazard, color: 0x7a3a22 }, { ...M.armour, color: 0x2c4a55 }];
    b.use(r.pick(mats)).at([x, T + 1.1 + (i % 3 === 0 ? 2.2 : 0), -52 + (i % 8) * 3], () => {
      b.box(5.6, 2.15, 2.2, 0.06);
      for (let k = 0; k < 9; k++) b.at([-2.5 + k * 0.62, 0, 0], () => b.box(0.14, 1.9, 2.3, 0.02));
    });
  }
}
