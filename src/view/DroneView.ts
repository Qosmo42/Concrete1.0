import { Euler, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import { DRONES, type DroneType } from '../sim/balance';
import type { Drone, Missile } from '../sim/types';
import { createDroneModels, createMissileGeometry, type DroneModel } from './DroneModels';

/** A shot-down airframe: presentation only, the simulation has already forgotten it. */
export interface Wreck {
  type: DroneType;
  pos: Vector3; vel: Vector3;
  yaw: number; pitch: number; roll: number;
  spin: Vector3;
  age: number; seed: number; nextBurst: number;
}

const CAP: Record<DroneType, number> = { wasp: 48, lancer: 20, goliath: 6 };
const TYPES: DroneType[] = ['wasp', 'lancer', 'goliath'];
const e = new Euler(0, 0, 0, 'YXZ'), q = new Quaternion(), q2 = new Quaternion(), p = new Vector3(), s1 = new Vector3(1, 1, 1);
const m = new Matrix4(), m2 = new Matrix4(), UP = new Vector3(0, 1, 0), FWD = new Vector3(0, 0, -1);

interface Batch { model: DroneModel; body: InstancedMesh; rotor: InstancedMesh; state: InstancedBufferAttribute; rotorState: InstancedBufferAttribute; n: number }

/** Two instanced draws per drone class (airframe, rotors) plus one for missiles. */
export class DroneView {
  readonly group = new Group();
  readonly wrecks: Wreck[] = [];
  readonly triangles: Record<DroneType, number>;
  private batches: Record<DroneType, Batch>;
  private missiles: InstancedMesh;

  constructor(material: Material) {
    const models = createDroneModels();
    const make = (type: DroneType): Batch => {
      const model = models[type], cap = CAP[type], nr = model.rotors.length;
      const inst = (g: BufferGeometry, n: number): [InstancedMesh, InstancedBufferAttribute] => {
        const mesh = new InstancedMesh(g, material, n);
        const state = new InstancedBufferAttribute(new Float32Array(n * 4), 4);
        g.setAttribute('aState', state);
        mesh.frustumCulled = false;
        this.group.add(mesh);
        return [mesh, state];
      };
      const [body, state] = inst(model.body, cap);
      const [rotor, rotorState] = inst(model.rotor, cap * nr);
      return { model, body, rotor, state, rotorState, n: 0 };
    };
    this.batches = { wasp: make('wasp'), lancer: make('lancer'), goliath: make('goliath') };
    this.triangles = { wasp: models.wasp.triangles, lancer: models.lancer.triangles, goliath: models.goliath.triangles };
    const mg = createMissileGeometry();
    mg.setAttribute('aState', new InstancedBufferAttribute(new Float32Array(32 * 4).fill(0.4), 4));
    this.missiles = new InstancedMesh(mg, material, 32);
    this.missiles.frustumCulled = false;
    this.group.add(this.missiles);
  }

  addWreck(d: Drone): Wreck {
    const k = d.type === 'goliath' ? 0.12 : d.type === 'lancer' ? 2.2 : 7;
    const w: Wreck = {
      type: d.type, pos: d.pos.clone(), vel: d.vel.clone(), yaw: d.yaw, pitch: d.pitch, roll: d.roll,
      spin: new Vector3((Math.random() - 0.5) * k, (Math.random() - 0.5) * k * 1.4, (Math.random() < 0.5 ? -1 : 1) * k * (0.5 + Math.random() * 0.5)),
      age: 0, seed: d.seed, nextBurst: 0.2,
    };
    this.wrecks.push(w);
    return w;
  }

  private put(type: DroneType, pos: Vector3, flash: number, damage: number, charge: number, seed: number, rotorAngle: number): void {
    const b = this.batches[type];
    if (b.n >= CAP[type]) return;
    q.setFromEuler(e);
    m.compose(pos, q, s1);
    b.body.setMatrixAt(b.n, m);
    b.state.setXYZW(b.n, flash, damage, charge, seed);
    const nr = b.model.rotors.length;
    b.model.rotors.forEach((r, i) => {
      p.set(r.x, r.y, r.z);
      m2.compose(p, q2.setFromAxisAngle(UP, rotorAngle * r.dir + i), new Vector3(r.scale, 1, r.scale)).premultiply(m);
      b.rotor.setMatrixAt(b.n * nr + i, m2);
      b.rotorState.setXYZW(b.n * nr + i, flash, damage, charge, seed);
    });
    b.n++;
  }

  update(drones: readonly Drone[], missiles: readonly Missile[], time: number): void {
    for (const t of TYPES) this.batches[t].n = 0;
    for (const d of drones) {
      if (!d.alive) continue;
      e.set(d.pitch, d.yaw, d.roll);
      const rate = d.type === 'goliath' ? 17 : d.type === 'lancer' ? 31 : 47;
      this.put(d.type, d.pos, d.flash, 1 - d.hp / DRONES[d.type].hp, d.charge, d.seed, time * rate);
    }
    for (const w of this.wrecks) {
      e.set(w.pitch, w.yaw, w.roll);
      this.put(w.type, w.pos, 0, 1, 0, w.seed, w.age * 6);
    }
    for (const t of TYPES) {
      const b = this.batches[t];
      b.body.count = b.n;
      b.rotor.count = b.n * b.model.rotors.length;
      b.body.visible = b.rotor.visible = b.n > 0;
      b.body.instanceMatrix.needsUpdate = b.rotor.instanceMatrix.needsUpdate = b.state.needsUpdate = b.rotorState.needsUpdate = true;
    }
    const n = Math.min(32, missiles.length);
    for (let i = 0; i < n; i++) {
      const k = missiles[i]!;
      q.setFromUnitVectors(FWD, p.copy(k.vel).normalize());
      this.missiles.setMatrixAt(i, m.compose(k.pos, q, new Vector3(1.5, 1.5, 1.5)));
    }
    this.missiles.count = n;
    this.missiles.visible = n > 0;
    this.missiles.instanceMatrix.needsUpdate = true;
  }
  clear(): void { this.wrecks.length = 0; }
}
