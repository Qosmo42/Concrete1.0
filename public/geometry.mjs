import * as THREE from './vendor/three/three.module.js';
import { circleSegments } from './curves.mjs';

// ExtrudeGeometry duplicates vertices per triangle. Blend the two side-face
// normals equally along shallow turns; never weld the caps or a sharp corner.
function smoothSides(geometry) {
  const { position, normal } = geometry.attributes;
  const sides = geometry.groups.find((group) => group.materialIndex === 1);
  if (!sides) return;
  const columns = new Map();
  const threshold = Math.cos(THREE.MathUtils.degToRad(20));
  for (let i = sides.start; i < sides.start + sides.count; i++) {
    const key = `${position.getX(i)},${position.getY(i)}`;
    let col = columns.get(key);
    if (!col) {
      col = { x: normal.getX(i), y: normal.getY(i), indices: [] };
      columns.set(key, col);
    }
    col.indices.push(i);
    const x = normal.getX(i), y = normal.getY(i);
    const dot = col.x * x + col.y * y;
    if (dot < threshold) col.sharp = true;
    else if (dot < 0.999999) { col.dx = col.x + x; col.dy = col.y + y; }
  }
  for (const col of columns.values()) {
    if (col.sharp || col.dx === undefined) continue;
    const length = Math.hypot(col.dx, col.dy);
    for (const i of col.indices) normal.setXYZ(i, col.dx / length, col.dy / length, 0);
  }
}

export function geometryFor(part) {
  const g = part.geometry;
  if (part.type === 'box') return new THREE.BoxGeometry(g.dimensions.x, g.dimensions.y, g.dimensions.z);
  if (part.type === 'cylinder') return new THREE.CylinderGeometry(g.radius, g.radius, g.height, circleSegments(g.radius));
  if (part.type === 'cone') {
    const top = g.radiusTop || 0, bottom = g.radiusBottom || 0;
    return new THREE.CylinderGeometry(top, bottom, g.height, circleSegments(Math.max(top, bottom)));
  }
  if (part.type === 'sphere') {
    const n = Math.min(64, circleSegments(g.radius));
    return new THREE.SphereGeometry(g.radius, n, Math.max(20, n / 2));
  }
  const shape = new THREE.Shape(g.outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const loop of g.holes || []) shape.holes.push(new THREE.Path(loop.map(([x, y]) => new THREE.Vector2(x, y))));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: g.depth, bevelEnabled: false, steps: 1 });
  if (g.smooth !== false) smoothSides(geometry);
  return geometry;
}
