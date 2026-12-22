import * as THREE from "three";
import { lonLatToSceneXZ, type GeoTransform } from "./geo";
import type { SeismicEvent, SeismicFaultLine } from "../types";

export interface GeomorphMarker {
  event: SeismicEvent;
  worldPos: THREE.Vector3;
  clamped: boolean;
}

export class GeomorphLayer {
  public readonly group = new THREE.Group();
  public markers: GeomorphMarker[] = [];
  private faultGroup = new THREE.Group();
  private eventGroup = new THREE.Group();

  constructor(faults: SeismicFaultLine[]) {
    this.group.name = "geomorph-layer";
    this.group.visible = false;
    this.group.add(this.faultGroup, this.eventGroup);
    this.buildFaults(faults);
  }

  private buildFaults(faults: SeismicFaultLine[]): void {
    for (const fault of faults) {
      if (!fault.points || fault.points.length < 2) continue;
      const pts = fault.points.map((p) => new THREE.Vector3(p[0], p[1] + 0.25, p[2]));
      const geom = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineDashedMaterial({
        color: new THREE.Color("#b4503e"),
        dashSize: 3.2,
        gapSize: 1.8,
        transparent: true,
        opacity: 0.9
      });
      const line = new THREE.Line(geom, mat);
      line.computeLineDistances();
      line.renderOrder = 6;
      this.faultGroup.add(line);
    }
  }

  public setSeismicEvents(events: SeismicEvent[], geo: GeoTransform, maxVisibleRadius = 860): void {
    while (this.eventGroup.children.length > 0) {
      const child = this.eventGroup.children[0];
      this.eventGroup.remove(child);
      if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
        child.geometry.dispose();
        if (!Array.isArray(child.material)) child.material.dispose();
      }
    }
    this.markers = [];

    for (const ev of events) {
      const [rawX, rawZ] = lonLatToSceneXZ(ev.lon, ev.lat, geo);
      const dist = Math.hypot(rawX, rawZ);
      let x = rawX;
      let z = rawZ;
      let clamped = false;
      if (dist > maxVisibleRadius) {
        const s = maxVisibleRadius / dist;
        x *= s;
        z *= s;
        clamped = true;
      }
      const y = clamped ? 3.2 : 0.6;
      const pos = new THREE.Vector3(x, y, z);

      const ringGeom = new THREE.RingGeometry(1.1, 1.8, 24);
      ringGeom.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color("#c65a46"),
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88
      });
      const ring = new THREE.Mesh(ringGeom, ringMat);
      ring.position.copy(pos);
      ring.renderOrder = 7;
      this.eventGroup.add(ring);

      this.markers.push({ event: ev, worldPos: pos, clamped });
    }
  }
}

