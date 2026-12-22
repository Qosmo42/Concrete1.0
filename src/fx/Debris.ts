import { Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';

interface Chunk { pos: Vector3; vel: Vector3; rot: Quaternion; axis: Vector3; rate: number; scale: number; life: number; trail: number }

const PER_SHAPE = 48;
const dq = new Quaternion(), mat = new Matrix4(), scl = new Vector3();
const ZERO = new Matrix4().makeScale(0, 0, 0);

/** Pooled ballistic wreckage. Hot chunks report positions so the effects layer can trail them. */
export class Debris {
  readonly group = new Group();
  private sets: Array<{ mesh: InstancedMesh; chunks: Chunk[]; next: number }> = [];

  constructor(geometries: BufferGeometry[], material: Material, private heightAt: (x: number, z: number) => number) {
    for (const g of geometries) {
      const mesh = new InstancedMesh(g, material, PER_SHAPE);
      const state = new Float32Array(PER_SHAPE * 4);
      for (let i = 0; i < PER_SHAPE; i++) state[i * 4 + 1] = 0.55;
      g.setAttribute('aState', new InstancedBufferAttribute(state, 4));
      mesh.frustumCulled = false;
      const chunks: Chunk[] = [];
      for (let i = 0; i < PER_SHAPE; i++) {
        chunks.push({ pos: new Vector3(), vel: new Vector3(), rot: new Quaternion(), axis: new Vector3(1, 0, 0), rate: 0, scale: 1, life: 0, trail: 0 });
        mesh.setMatrixAt(i, ZERO);
      }
      this.sets.push({ mesh, chunks, next: 0 });
      this.group.add(mesh);
    }
  }

  spawn(pos: Vector3, base: Vector3, count: number, scale: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const set = this.sets[i % this.sets.length]!;
      const c = set.chunks[set.next++ % PER_SHAPE]!;
      c.axis.randomDirection();
      c.vel.randomDirection().multiplyScalar(speed * (0.35 + Math.random() * 0.8)).addScaledVector(base, 0.6);
      c.vel.y += speed * 0.25;
      c.pos.copy(pos).addScaledVector(c.axis, scale * 0.6);
      c.rot.random();
      c.rate = (Math.random() - 0.5) * 16;
      c.scale = scale * (0.4 + Math.random() * 0.9);
      c.life = 3.5 + Math.random() * 2;
      c.trail = i < count * 0.4 ? 0.9 + Math.random() : 0;
    }
  }

  update(dt: number, onTrail: (pos: Vector3, heat: number, scale: number) => void, onLand: (pos: Vector3, scale: number) => void): void {
    for (const s of this.sets) {
      let touched = false;
      for (let i = 0; i < PER_SHAPE; i++) {
        const c = s.chunks[i]!;
        if (c.life <= 0) continue;
        touched = true;
        c.life -= dt;
        c.vel.y -= 11 * dt;
        c.vel.multiplyScalar(Math.exp(-0.22 * dt));
        c.pos.addScaledVector(c.vel, dt);
        c.rot.premultiply(dq.setFromAxisAngle(c.axis, c.rate * dt));
        if (c.trail > 0) { c.trail -= dt; onTrail(c.pos, c.trail, c.scale); }
        if (c.pos.y < this.heightAt(c.pos.x, c.pos.z)) {
          c.life = 0;
          onLand(c.pos, c.scale);
        }
        s.mesh.setMatrixAt(i, c.life > 0 ? mat.compose(c.pos, c.rot, scl.setScalar(c.scale * Math.min(1, c.life * 2))) : ZERO);
      }
      s.mesh.visible = touched;
      if (touched) s.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  clear(): void {
    for (const s of this.sets) s.chunks.forEach((c, i) => { c.life = 0; s.mesh.setMatrixAt(i, ZERO); s.mesh.instanceMatrix.needsUpdate = true; });
  }
}
