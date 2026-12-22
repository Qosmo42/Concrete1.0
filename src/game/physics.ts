import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { BuildingCollider } from './cityWorld';

/**
 * Rigid-body physics for things that should tumble, bounce and stack:
 * debris, wrecked cars, smashed props. Built on Rapier (WASM).
 * Everything here is cosmetic-plus: gameplay rules (damage, hits) stay in the engine,
 * so if the WASM fails to load the game still works with the old simple debris.
 */

export interface PhysBody {
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
  life: number; // seconds until removed; Infinity = keep
  fadeFrom: number; // seconds of life left when it starts sinking away
  onExpire?: () => void;
  /** remove the mesh from its parent when expired (false for meshes the city owns) */
  ownsMesh: boolean;
}

const MAX_BODIES = 140;
let initPromise: Promise<boolean> | null = null;

export function initPhysics(): Promise<boolean> {
  if (!initPromise) {
    initPromise = RAPIER.init()
      .then(() => true)
      .catch(() => false);
  }
  return initPromise;
}

export class Physics {
  readonly world: RAPIER.World;
  private bodies: PhysBody[] = [];
  private acc = 0;

  constructor(colliders: BuildingCollider[], groundHalf = 1600) {
    this.world = new RAPIER.World({ x: 0, y: -28, z: 0 });
    // ground slab (top at y=0)
    const ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(groundHalf, 0.5, groundHalf).setFriction(0.9), ground);
    for (const c of colliders) {
      const hx = (c.maxX - c.minX) / 2;
      const hz = (c.maxZ - c.minZ) / 2;
      const hy = c.height / 2;
      const b = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(c.minX + hx, hy, c.minZ + hz),
      );
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.7), b);
    }
  }

  get count() {
    return this.bodies.length;
  }

  /** Add a box-shaped dynamic body that drives `mesh`. Mesh must be in world space (parent = scene or a group at origin). */
  addBox(
    mesh: THREE.Object3D,
    half: { x: number; y: number; z: number },
    vel: THREE.Vector3,
    opts: { life?: number; density?: number; spin?: number; ownsMesh?: boolean; onExpire?: () => void; restitution?: number; offsetY?: number } = {},
  ): PhysBody {
    while (this.bodies.length >= MAX_BODIES) this.expire(0);
    const q = mesh.quaternion;
    const p = mesh.position;
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(p.x, p.y, p.z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setLinvel(vel.x, vel.y, vel.z)
      .setCcdEnabled(vel.lengthSq() > 400)
      .setLinearDamping(0.15)
      .setAngularDamping(0.4);
    const spin = opts.spin ?? 6;
    desc.setAngvel({ x: (Math.random() - 0.5) * spin, y: (Math.random() - 0.5) * spin, z: (Math.random() - 0.5) * spin });
    const body = this.world.createRigidBody(desc);
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z)
        .setDensity(opts.density ?? 1)
        .setFriction(0.8)
        .setRestitution(opts.restitution ?? 0.25)
        .setTranslation(0, opts.offsetY ?? 0, 0),
      body,
    );
    const life = opts.life ?? 4;
    const pb: PhysBody = {
      body,
      mesh,
      life,
      fadeFrom: Math.min(1, life * 0.3),
      ownsMesh: opts.ownsMesh ?? true,
      onExpire: opts.onExpire,
    };
    this.bodies.push(pb);
    return pb;
  }

  /** Radial push on every dynamic body inside `radius` (explosions, slams, shockwaves). */
  blast(center: THREE.Vector3, radius: number, strength: number, lift = 0.6) {
    for (const pb of this.bodies) {
      const t = pb.body.translation();
      const dx = t.x - center.x;
      const dy = t.y - center.y;
      const dz = t.z - center.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > radius) continue;
      const f = strength * (1 - d / radius) * pb.body.mass();
      const inv = d > 0.01 ? 1 / d : 0;
      pb.body.applyImpulse({ x: dx * inv * f, y: f * lift + dy * inv * f * 0.3, z: dz * inv * f }, true);
      pb.body.applyTorqueImpulse(
        { x: (Math.random() - 0.5) * f * 0.3, y: (Math.random() - 0.5) * f * 0.3, z: (Math.random() - 0.5) * f * 0.3 },
        true,
      );
    }
  }

  step(dt: number) {
    // fixed 60 Hz substeps, max 3 per frame so slow phones don't spiral
    this.acc = Math.min(this.acc + dt, 3 / 60);
    while (this.acc >= 1 / 60) {
      this.world.timestep = 1 / 60;
      this.world.step();
      this.acc -= 1 / 60;
    }
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const pb = this.bodies[i];
      const t = pb.body.translation();
      const r = pb.body.rotation();
      pb.mesh.position.set(t.x, t.y, t.z);
      pb.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      if (pb.life !== Infinity) {
        pb.life -= dt;
        if (pb.life < pb.fadeFrom) {
          // sink into the ground instead of popping out
          pb.body.setEnabled(false);
          pb.mesh.position.y -= (1 - pb.life / pb.fadeFrom) * 0.6;
        }
        if (pb.life <= 0 || t.y < -20) this.expire(i);
      } else if (t.y < -20) {
        this.expire(i);
      }
    }
  }

  private expire(i: number) {
    const pb = this.bodies[i];
    this.bodies.splice(i, 1);
    this.world.removeRigidBody(pb.body);
    if (pb.ownsMesh) pb.mesh.parent?.remove(pb.mesh);
    pb.onExpire?.();
  }

  clear() {
    for (let i = this.bodies.length - 1; i >= 0; i--) this.expire(i);
  }

  dispose() {
    this.clear();
    this.world.free();
  }
}
