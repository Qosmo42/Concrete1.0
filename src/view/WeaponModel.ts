import { Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type DataTexture, type IUniform } from 'three';
import { damp } from '../core/math';
import { HullBuilder, ngon } from '../gfx/HullBuilder';
import { createHullMaterial } from '../gfx/materials';
import { M } from '../gfx/palette';
import { WEAPON } from '../sim/balance';

const GUN_X = 0.47, GUN_Y = -0.36;
const BELT_ROUNDS = 9;
const CASINGS = 36;

interface Casing { pos: Vector3; vel: Vector3; rot: Quaternion; spin: Vector3; life: number }

/**
 * Twin-barrelled heavy gun in view space (camera at origin, forward -Z).
 * Recoiling groups, bolt, belts and casings are animated; everything else is one merged mesh.
 */
export class WeaponModel {
  readonly root = new Group();
  readonly triangles: number;
  private sway = new Group();
  private guns: Array<{ moving: Group; kick: number; vel: number }> = [];
  private belts: InstancedMesh;
  private casings: InstancedMesh;
  private pool: Casing[] = [];
  private next = 0;
  private beltPhase = 0;
  private lag = { x: 0, y: 0, shake: 0 };

  constructor(detail: DataTexture, heat: IUniform<number>, glow: IUniform<number>) {
    const body = createHullMaterial({ detail, scale: 1.7, normalStrength: 0.13, glowScale: glow });
    const hot = createHullMaterial({ detail, scale: 1.7, normalStrength: 0.12, heat, glowScale: glow });

    const cradle = new HullBuilder();
    buildCradle(cradle);
    this.sway.add(shadowed(new Mesh(cradle.build(), body)));

    const b = new HullBuilder();
    buildBarrel(b);
    const barrelGeo = b.build();
    for (const s of [-1, 1]) {
      const moving = new Group();
      moving.position.set(s * GUN_X, GUN_Y, 0);
      moving.add(shadowed(new Mesh(barrelGeo, hot)));
      this.guns.push({ moving, kick: 0, vel: 0 });
      this.sway.add(moving);
    }

    const round = new HullBuilder();
    round.use(M.brass).lathe([[-0.07, 0], [-0.07, 0.021], [0.07, 0.021], [0.1, 0.013]], 10);
    round.use(M.copper).lathe([[0.1, 0.0125], [0.14, 0.009], [0.165, 0]], 10);
    round.use(M.gunmetal).at([0, 0, -0.02], () => round.box(0.056, 0.05, 0.03, 0.006));
    this.belts = new InstancedMesh(round.build(), body, BELT_ROUNDS * 2);
    this.belts.frustumCulled = false;

    const shell = new HullBuilder();
    shell.use(M.brass).lathe([[-0.06, 0], [-0.06, 0.02], [0.05, 0.02], [0.07, 0.013], [0.07, 0.009], [0.0, 0.009]], 10);
    this.casings = new InstancedMesh(shell.build(), body, CASINGS);
    this.casings.frustumCulled = false;
    for (let i = 0; i < CASINGS; i++) {
      this.pool.push({ pos: new Vector3(0, -99, 0), vel: new Vector3(), rot: new Quaternion(), spin: new Vector3(), life: 0 });
      this.casings.setMatrixAt(i, ZERO);
    }
    this.root.add(this.sway, this.casings);
    this.sway.add(this.belts);
    this.triangles = cradle.triangles + b.triangles * 2 + round.triangles * BELT_ROUNDS * 2;
  }

  fire(barrel: number): void {
    const g = this.guns[barrel]!;
    g.vel = 2.9;
    this.lag.shake = 1;
    const c = this.pool[this.next++ % CASINGS]!;
    const s = barrel ? 1 : -1;
    c.pos.set(s * (GUN_X + 0.13), GUN_Y + 0.05, -0.92);
    c.vel.set(s * (1.5 + Math.random() * 0.9), 1.3 + Math.random() * 0.8, 0.35 + Math.random() * 0.6);
    c.spin.set(Math.random() * 20 - 10, Math.random() * 20 - 10, Math.random() * 30 - 15);
    c.life = 1.1;
  }

  /** World-independent muzzle position for flash placement. */
  muzzle(barrel: number, out: Vector3): Vector3 {
    return out.set((barrel ? 1 : -1) * GUN_X, GUN_Y, WEAPON.muzzles[0].z);
  }

  update(dt: number, yawRate: number, pitchRate: number, firing: boolean, time: number, zoom: number): void {
    for (const g of this.guns) { // slides snap back, then return on a damped spring
      g.vel += (-420 * g.kick - 30 * g.vel) * dt;
      g.kick += g.vel * dt;
      g.moving.position.z = Math.max(0, g.kick);
    }
    this.lag.x = damp(this.lag.x, yawRate * 0.012, 9, dt);
    this.lag.y = damp(this.lag.y, pitchRate * 0.012, 9, dt);
    this.lag.shake = damp(this.lag.shake, 0, 16, dt);
    const k = this.lag.shake * 0.0032;
    const clampLag = (v: number): number => Math.max(-0.035, Math.min(0.035, v));
    this.sway.rotation.set(
      clampLag(this.lag.y) + Math.sin(time * 0.9) * 0.0011 + (Math.random() - 0.5) * k,
      -clampLag(this.lag.x) + Math.sin(time * 0.63) * 0.0013 + (Math.random() - 0.5) * k,
      clampLag(this.lag.x) * 0.4,
    );
    this.sway.position.set((Math.random() - 0.5) * k, (Math.random() - 0.5) * k - zoom * 0.05, this.lag.shake * 0.012);

    if (firing) this.beltPhase = (this.beltPhase + dt * WEAPON.roundsPerSecond * 0.5) % 1;
    for (let s = 0; s < 2; s++) for (let i = 0; i < BELT_ROUNDS; i++) {
      beltPoint((i + this.beltPhase) / BELT_ROUNDS, s ? 1 : -1, P, Q);
      this.belts.setMatrixAt(s * BELT_ROUNDS + i, MAT.compose(P, Q, ONE));
    }
    this.belts.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < CASINGS; i++) {
      const c = this.pool[i]!;
      if (c.life <= 0) continue;
      c.life -= dt;
      c.vel.y -= 9.8 * dt;
      c.pos.addScaledVector(c.vel, dt);
      c.rot.multiply(Q.set(c.spin.x * dt * 0.5, c.spin.y * dt * 0.5, c.spin.z * dt * 0.5, 1).normalize()).normalize();
      this.casings.setMatrixAt(i, c.life > 0 ? MAT.compose(c.pos, c.rot, ONE) : ZERO);
    }
    this.casings.instanceMatrix.needsUpdate = true;
  }
}

const P = new Vector3(), Q = new Quaternion(), ONE = new Vector3(1, 1, 1), MAT = new Matrix4();
const ZERO = new Matrix4().makeScale(0, 0, 0);
const AXIS = new Vector3(0, 0, 1);

function shadowed(m: Mesh): Mesh { m.castShadow = m.receiveShadow = true; return m; }

/** Belt path: up from the outboard magazine, over and into the feed tray. */
function beltPoint(t: number, side: number, pos: Vector3, rot: Quaternion): void {
  const a = t * 2.3 - 0.75;
  pos.set(side * (GUN_X + 0.1 + Math.cos(a) * 0.19), GUN_Y - 0.06 + Math.sin(a) * 0.19, -1.02 + Math.sin(t * 9) * 0.004);
  rot.setFromAxisAngle(AXIS, a * side).multiply(FLIP);
}
const FLIP = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);

function buildBarrel(b: HullBuilder): void {
  // Barrel with fluting, jacket rails, clamp rings and a ported brake
  b.use(M.barrel).lathe([[-2.46, 0.036], [-2.46, 0.047], [-1.4, 0.054], [-1.36, 0.066], [-1.2, 0.066]], 20);
  for (let i = 0; i < 6; i++) b.at([0, 0, 0], () => {
    b.use(M.gunmetal).at([0, 0.088, -1.72], () => b.box(0.034, 0.022, 0.96, 0.006));
  }, [0, 0, (i / 6) * Math.PI * 2]);
  for (const z of [-1.28, -1.6, -1.92, -2.2]) b.use(M.gunmetal).at([0, 0, z], () => b.ring(0.106, 0.052, 0.045, 20));
  b.use(M.barrel).at([0, 0, -2.52], () => {
    b.ring(0.082, 0.032, 0.05, 18);
    for (let i = 0; i < 8; i++) b.at([0, 0, 0], () => b.at([0, 0.066, 0.09], () => b.box(0.03, 0.026, 0.15, 0.006)), [0, 0, (i / 8) * Math.PI * 2]);
    b.at([0, 0, 0.17], () => b.ring(0.084, 0.04, 0.035, 18));
  });
  // Recoil buffer beneath
  b.use(M.steel).at([0, -0.125, -1.45], () => b.cyl(0.024, 0.75, 12));
  b.use(M.gunmetal).at([0, -0.125, -1.78], () => b.cyl(0.04, 0.12, 12));
  // Reciprocating bolt carrier, visible in the receiver slot
  b.use(M.steel).at([0, 0.094, -0.84], () => b.box(0.07, 0.03, 0.26, 0.008));
  b.at([0.085, 0.07, -0.8], () => b.box(0.09, 0.026, 0.03, 0.006));
}

function buildCradle(b: HullBuilder): void {
  b.mirror((s) => {
    b.at([GUN_X, GUN_Y, 0], () => {
      // Receiver: stepped housing, side plates, top rails flanking the bolt slot
      b.use(M.gunmetal).at([0, -0.015, -0.88], () => b.prism([[-0.085, -0.1], [0.085, -0.1], [0.105, -0.06], [0.105, 0.05], [0.08, 0.085], [-0.08, 0.085], [-0.105, 0.05], [-0.105, -0.06]], 0.74, 0.014));
      for (const x of [-0.066, 0.066]) b.use(M.armourDark).at([x, 0.085, -0.88], () => b.box(0.04, 0.035, 0.7, 0.008));
      b.use(M.olive).at([0.112, -0.01, -0.74], () => b.box(0.022, 0.11, 0.36, 0.008));
      b.at([-0.112, -0.01, -0.88], () => b.box(0.022, 0.12, 0.6, 0.008));
      for (const z of [-0.6, -0.74, -0.88, -1.02, -1.16]) b.use(M.steel).at([-0.125, 0.03, z], () => b.cyl(0.009, 0.012, 6), [0, Math.PI / 2, 0]);
      for (let k = 0; k < 5; k++) b.use(M.rubber).at([-0.125, -0.028, -0.68 - k * 0.1], () => b.box(0.008, 0.045, 0.05, 0.003));
      b.use(M.hazard).at([0.125, 0.022, -0.6], () => b.box(0.006, 0.026, 0.07, 0.002));
      // Trunnion collar where the barrel leaves the receiver
      b.use(M.armourDark).at([0, -0.01, -1.28], () => b.prism(ngon(8, 0.132, Math.PI / 8), 0.12, 0.016));
      // Feed tray and belt chute
      b.use(M.armourDark).at([0.15, 0.06, -1.02], () => b.box(0.13, 0.03, 0.2, 0.008), [0, 0, -0.35]);
      b.use(M.olive).at([0.33, -0.26, -1.0], () => { b.box(0.24, 0.3, 0.36, 0.02); b.use(M.gunmetal).at([0, 0.155, 0], () => b.box(0.25, 0.02, 0.37, 0.006)); b.use(M.white).at([0, 0.02, 0.183], () => b.box(0.13, 0.035, 0.004, 0.001)); });
      // Spade grip and backplate
      b.use(M.armourDark).at([0, -0.02, -0.49], () => b.box(0.19, 0.17, 0.05, 0.015));
      b.use(M.rubber).pipe([[-0.05, -0.1, -0.46], [-0.05, -0.12, -0.38], [-0.02, 0.0, -0.36]], 0.018, 10);
      // Hydraulic line to the recoil buffer
      b.use(M.rubber).pipe([[-0.09, -0.09, -0.62], [-0.15, -0.13, -0.85], [-0.12, -0.16, -1.15], [-0.04, -0.14, -1.3]], 0.011);
    });
    // Angled splinter shields outboard of each gun
    b.use(M.olive).at([0.86, -0.62, -1.62], () => b.prism([[-0.26, -0.3], [0.28, -0.3], [0.36, 0.06], [0.1, 0.24], [-0.2, 0.2]], 0.035, 0.01), [-0.18, -0.5 * s * s, 0]);
    b.use(M.gunmetal).beam([0.52, -0.52, -1.25], [0.8, -0.6, -1.58], 0.05);
    for (const [x, y] of [[0.74, -0.5], [0.98, -0.62], [0.78, -0.76]] as const) b.use(M.steel).at([x, y, -1.6 + (x - 0.8) * 0.5], () => b.cyl(0.014, 0.05, 6));
    // Yoke arm
    b.use(M.armour).at([0.27, -0.52, -0.98], () => b.prism([[-0.2, -0.1], [0.16, -0.06], [0.2, 0.06], [-0.06, 0.1], [-0.2, 0.06]], 0.3, 0.02));
  });
  // Central elevation housing with instrument panel
  b.use(M.armourDark).at([0, -0.56, -1.0], () => b.prism([[-0.18, -0.16], [0.18, -0.16], [0.18, 0.06], [0.12, 0.13], [-0.12, 0.13], [-0.18, 0.06]], 0.62, 0.02));
  b.use(M.gunmetal).at([0, -0.435, -1.0], () => b.box(0.14, 0.05, 0.5, 0.012));
  b.use(M.steel).at([0, -0.47, -1.36], () => b.cyl(0.07, 0.2, 18));
  b.use(M.rubber).at([0, -0.428, -0.72], () => b.box(0.2, 0.012, 0.1, 0.004), [0.5, 0, 0]);
  for (let i = 0; i < 3; i++) b.use(i === 1 ? { ...M.amberGlow, glow: 0.07 } : { ...M.cyanGlow, glow: 0.03 }).at([-0.055 + i * 0.055, -0.418, -0.725], () => b.box(0.034, 0.006, 0.022, 0.002), [0.5, 0, 0]);
  // Low ring sight post, kept under the line of fire
  b.use(M.gunmetal).at([0, -0.37, -1.18], () => b.box(0.03, 0.09, 0.05, 0.006));
  b.at([0, -0.285, -1.18], () => { b.use(M.gunmetal).ring(0.046, 0.038, 0.018, 24); b.use(M.amberGlow).at([0, -0.02, 0], () => b.box(0.004, 0.036, 0.006, 0.001)); });
}
