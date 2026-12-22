import * as THREE from "three";
import type { MetroLineData, MetroPayload } from "../types";

interface TrainTrack {
  points: THREE.Vector3[];
  cumLen: number[];
  totalLen: number;
  phase: number;
  speed: number;
}

function buildRibbonGeometry(segments: [number, number, number][][], halfWidth: number, yLift: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  for (const poly of segments) {
    if (poly.length < 2) continue;
    for (let i = 0; i < poly.length; i++) {
      const curr = poly[i];
      const prev = poly[Math.max(0, i - 1)];
      const next = poly[Math.min(poly.length - 1, i + 1)];

      let dx = next[0] - prev[0];
      let dz = next[2] - prev[2];
      const len = Math.hypot(dx, dz) || 1;
      dx /= len;
      dz /= len;

      const nx = -dz * halfWidth;
      const nz = dx * halfWidth;
      const y = curr[1] + yLift;

      positions.push(curr[0] - nx, y, curr[2] - nz);
      positions.push(curr[0] + nx, y, curr[2] + nz);

      if (i > 0) {
        const a = vOffset + (i - 1) * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }
    vOffset += poly.length * 2;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeBoundingSphere();
  return geom;
}

export class MetroLayer {
  public readonly group = new THREE.Group();
  private trainsMesh: THREE.InstancedMesh | null = null;
  private tracks: TrainTrack[] = [];
  private dummy = new THREE.Object3D();
  private tempPos = new THREE.Vector3();
  private tempNext = new THREE.Vector3();

  constructor(payload: MetroPayload) {
    this.group.name = "metro-layer";
    this.group.visible = false;

    const keyLines: MetroLineData[] = [];

    for (const line of payload.lines) {
      if (!line.segments || line.segments.length === 0) continue;
      const halfW = line.isKey ? 0.24 : 0.12;
      const yLift = line.isKey ? 0.08 : 0.05;
      const geom = buildRibbonGeometry(line.segments, halfW, yLift);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(line.color || "#3d8b85"),
        transparent: true,
        opacity: line.isKey ? 0.94 : 0.62,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.renderOrder = line.isKey ? 5 : 4;
      this.group.add(mesh);

      if (line.isKey) {
        keyLines.push(line);
      }
    }

    this.buildTrainBeads(keyLines.length > 0 ? keyLines : payload.lines.slice(0, 4));
  }

  private buildTrainBeads(lines: MetroLineData[]): void {
    for (const line of lines) {
      for (const poly of line.segments) {
        if (poly.length < 3) continue;
        const pts = poly.map((p) => new THREE.Vector3(p[0], p[1] + 0.14, p[2]));
        const cumLen: number[] = [0];
        let total = 0;
        for (let i = 1; i < pts.length; i++) {
          total += pts[i].distanceTo(pts[i - 1]);
          cumLen.push(total);
        }
        if (total < 6) continue;

        const beadsPerPoly = total > 60 ? 3 : 2;
        for (let b = 0; b < beadsPerPoly; b++) {
          this.tracks.push({
            points: pts,
            cumLen,
            totalLen: total,
            phase: b / beadsPerPoly + Math.random() * 0.15,
            speed: 0.012 + (b % 2) * 0.004
          });
        }
      }
    }

    if (this.tracks.length === 0) return;

    const beadGeom = new THREE.SphereGeometry(0.24, 10, 8);
    beadGeom.scale(1.35, 0.75, 0.85);
    const beadMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color("#dfb968")
    });
    this.trainsMesh = new THREE.InstancedMesh(beadGeom, beadMat, this.tracks.length);
    this.trainsMesh.renderOrder = 6;
    this.trainsMesh.frustumCulled = false;
    this.group.add(this.trainsMesh);
    this.update(0);
  }

  private sampleTrack(track: TrainTrack, dist: number, out: THREE.Vector3): void {
    const { points, cumLen } = track;
    for (let i = 1; i < cumLen.length; i++) {
      if (dist <= cumLen[i] || i === cumLen.length - 1) {
        const segLen = Math.max(1e-5, cumLen[i] - cumLen[i - 1]);
        const t = Math.min(1, Math.max(0, (dist - cumLen[i - 1]) / segLen));
        out.lerpVectors(points[i - 1], points[i], t);
        return;
      }
    }
    out.copy(points[0]);
  }

  public update(timeSec: number): void {
    if (!this.group.visible || !this.trainsMesh) return;
    for (let i = 0; i < this.tracks.length; i++) {
      const tr = this.tracks[i];
      const u = (tr.phase + timeSec * tr.speed) % 1;
      const d = u * tr.totalLen;
      const dNext = Math.min(tr.totalLen, d + 0.5);
      this.sampleTrack(tr, d, this.tempPos);
      this.sampleTrack(tr, dNext, this.tempNext);

      this.dummy.position.copy(this.tempPos);
      const yaw = Math.atan2(this.tempNext.x - this.tempPos.x, this.tempNext.z - this.tempPos.z);
      this.dummy.rotation.set(0, yaw + Math.PI * 0.5, 0);
      this.dummy.updateMatrix();
      this.trainsMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.trainsMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  }
}

