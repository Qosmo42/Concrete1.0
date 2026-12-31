/**
 * CircuitLoft — Phase 19 3D Red Collision Bounding-Box Visualizer
 *
 * Lightweight, zero-GC-allocation Three.js overlay owned by `StudioEngine`:
 * - Fixed pool of 7 bounding boxes (1 candidate box + up to 6 colliding obstacle boxes)
 * - Translucent crimson fill (`0xff2238`, opacity 0.24, `depthWrite: false`, `renderOrder: 24`)
 *   + crisp bright red wireframe edges (`0xff4458`, `renderOrder: 25`)
 * - Subtle opacity pulse ONLY while visible (0 CPU/GPU overhead when cleared!)
 */

import * as THREE from 'three';
import type { WorkbenchBox3 } from '../core/workbenchCollision';

export type CollisionBox3Like = WorkbenchBox3;

interface PooledCollisionSlot {
  root: THREE.Group;
  fillMesh: THREE.Mesh;
  wireLines: THREE.LineSegments;
}

const MAX_HIT_SLOTS = 6;
const BOX_VISUAL_PAD_M = 0.0012;

export class CollisionVisualizer3D {
  readonly group = new THREE.Group();

  private readonly unitBoxGeo: THREE.BoxGeometry;
  private readonly unitEdgeGeo: THREE.EdgesGeometry;
  private readonly candFillMat: THREE.MeshBasicMaterial;
  private readonly candWireMat: THREE.LineBasicMaterial;
  private readonly hitFillMat: THREE.MeshBasicMaterial;
  private readonly hitWireMat: THREE.LineBasicMaterial;

  private readonly candidateSlot: PooledCollisionSlot;
  private readonly hitSlots: PooledCollisionSlot[] = [];

  private active = false;
  private pulseClock = 0;
  private lastSig = '';
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.group.name = 'CollisionVisualizer3D';
    this.group.visible = false;

    this.unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.unitEdgeGeo = new THREE.EdgesGeometry(this.unitBoxGeo);

    this.candFillMat = new THREE.MeshBasicMaterial({
      color: 0xff2238,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.candFillMat.userData.skipFlirOverride = true;
    this.candFillMat.userData.skipEnvUpdate = true;

    this.candWireMat = new THREE.LineBasicMaterial({
      color: 0xff4458,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    this.candWireMat.userData.skipFlirOverride = true;
    this.candWireMat.userData.skipEnvUpdate = true;

    this.hitFillMat = new THREE.MeshBasicMaterial({
      color: 0xff1e34,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.hitFillMat.userData.skipFlirOverride = true;
    this.hitFillMat.userData.skipEnvUpdate = true;

    this.hitWireMat = new THREE.LineBasicMaterial({
      color: 0xff5266,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.hitWireMat.userData.skipFlirOverride = true;
    this.hitWireMat.userData.skipEnvUpdate = true;

    this.candidateSlot = this.createSlot('CandidateCollisionBox', this.candFillMat, this.candWireMat);
    this.group.add(this.candidateSlot.root);

    for (let i = 0; i < MAX_HIT_SLOTS; i++) {
      const slot = this.createSlot(`HitCollisionBox_${i}`, this.hitFillMat, this.hitWireMat);
      this.hitSlots.push(slot);
      this.group.add(slot.root);
    }

    scene.add(this.group);
  }

  private createSlot(
    name: string,
    fillMat: THREE.MeshBasicMaterial,
    wireMat: THREE.LineBasicMaterial
  ): PooledCollisionSlot {
    const root = new THREE.Group();
    root.name = name;
    root.visible = false;

    const fillMesh = new THREE.Mesh(this.unitBoxGeo, fillMat);
    fillMesh.renderOrder = 24;
    fillMesh.raycast = () => {};
    fillMesh.userData.skipFlirOverride = true;
    fillMesh.userData.skipEnvUpdate = true;

    const wireLines = new THREE.LineSegments(this.unitEdgeGeo, wireMat);
    wireLines.renderOrder = 25;
    wireLines.raycast = () => {};
    wireLines.userData.skipFlirOverride = true;
    wireLines.userData.skipEnvUpdate = true;

    root.add(fillMesh, wireLines);
    return { root, fillMesh, wireLines };
  }

  private applyBoxToSlot(slot: PooledCollisionSlot, box: CollisionBox3Like): void {
    const sx = Math.max(0.0025, box.maxX - box.minX) + BOX_VISUAL_PAD_M * 2;
    const sy = Math.max(0.0025, box.maxY - box.minY) + BOX_VISUAL_PAD_M * 2;
    const sz = Math.max(0.0025, box.maxZ - box.minZ) + BOX_VISUAL_PAD_M * 2;
    const cx = (box.minX + box.maxX) * 0.5;
    const cy = Math.max(sy * 0.5, (box.minY + box.maxY) * 0.5);
    const cz = (box.minZ + box.maxZ) * 0.5;

    slot.root.position.set(cx, cy, cz);
    slot.root.scale.set(sx, sy, sz);
    slot.root.visible = true;
  }

  private boxSig(b: CollisionBox3Like): string {
    return `${Math.round(b.minX * 2000)},${Math.round(b.maxX * 2000)},${Math.round(b.minY * 2000)},${Math.round(b.maxY * 2000)},${Math.round(b.minZ * 2000)},${Math.round(b.maxZ * 2000)}`;
  }

  /** Wrap BOTH the forbidden candidate bounding box AND every colliding obstacle bounding box in glowing RED */
  showCollision(candidateBox: CollisionBox3Like, hitBoxes: readonly CollisionBox3Like[]): boolean {
    if (this.disposed) return false;
    const count = Math.min(hitBoxes.length, MAX_HIT_SLOTS);
    let sig = this.boxSig(candidateBox);
    for (let i = 0; i < count; i++) {
      sig += '|' + this.boxSig(hitBoxes[i]);
    }
    if (this.active && sig === this.lastSig) {
      return false;
    }
    this.lastSig = sig;
    this.active = true;
    this.group.visible = true;

    this.applyBoxToSlot(this.candidateSlot, candidateBox);
    for (let i = 0; i < MAX_HIT_SLOTS; i++) {
      if (i < count) {
        this.applyBoxToSlot(this.hitSlots[i], hitBoxes[i]);
      } else {
        this.hitSlots[i].root.visible = false;
      }
    }
    return true;
  }

  /** Hide all collision boxes immediately (returns true if state changed) */
  clear(): boolean {
    if (!this.active && !this.group.visible) return false;
    this.active = false;
    this.lastSig = '';
    this.group.visible = false;
    this.candidateSlot.root.visible = false;
    for (const slot of this.hitSlots) {
      slot.root.visible = false;
    }
    return true;
  }

  isActive(): boolean {
    return this.active;
  }

  /** Subtle crimson pulse ONLY while visible (0 overhead when hidden!) */
  update(dt: number): boolean {
    if (!this.active || this.disposed) return false;
    this.pulseClock += dt;
    const wave = 0.5 + 0.5 * Math.sin(this.pulseClock * 6.4);
    this.candFillMat.opacity = 0.19 + wave * 0.11;
    this.hitFillMat.opacity = 0.17 + wave * 0.10;
    this.candWireMat.opacity = 0.80 + wave * 0.20;
    this.hitWireMat.opacity = 0.76 + wave * 0.22;
    return true;
  }

  dispose(): void {
    this.disposed = true;
    this.clear();
    this.unitBoxGeo.dispose();
    this.unitEdgeGeo.dispose();
    this.candFillMat.dispose();
    this.candWireMat.dispose();
    this.hitFillMat.dispose();
    this.hitWireMat.dispose();
    this.group.parent?.remove(this.group);
  }
}
