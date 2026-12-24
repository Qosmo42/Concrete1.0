import * as THREE from 'three';
import { markShared, mergeWithVertexColors } from './ProceduralAssetUtils.js';
// No expanded second mesh tree, no per-frame simplifier. Retain only each
// component's index count while the prototype is assembled. At the first
// distance change select whole parts, never arbitrary individual triangles.
const ranges = new WeakMap();
const cache = new WeakMap();

export function mergeDetailedParts(entries, options) {
  const g = mergeWithVertexColors(entries, options);
  if (g && entries.length > 1) {
    ranges.set(
      g,
      entries
        .filter(({ geo }) => geo?.attributes?.position?.count)
        .map(({ geo, nearOnly, keepAtDistance }) => ({
          count: geo.index?.count ?? geo.attributes.position.count,
          nearOnly,
          keepAtDistance,
        })),
    );
  }
  return g;
}

export function distantAssembly(source, scale = 1) {
  if (cache.has(source)) return cache.get(source);
  const parts = ranges.get(source);
  if (!parts) return source;
  const indices = source.index?.array,
    xyz = source.attributes.position;
  const selected = [];
  const box = new THREE.Box3(),
    pt = new THREE.Vector3(),
    size = new THREE.Vector3();
  let i = 0;
  for (const { count, nearOnly, keepAtDistance } of parts) {
    box.makeEmpty();
    for (let k = i; k < i + count; k++) box.expandByPoint(pt.fromBufferAttribute(xyz, indices ? indices[k] : k));
    box.getSize(size);
    const { x, y, z } = size;
    // Fine trim, fasteners, switchgear and tiny gauges are subpixel at
    // riding distance. Keep long thin members (forks, frame, handlebars).
    if (
      keepAtDistance ||
      (!nearOnly && (Math.max(x, y, z) >= 0.227 * scale || x * y + y * z + x * z >= 0.037 * scale * scale))
    ) {
      for (let k = i; k < i + count; k++) selected.push(indices ? indices[k] : k);
    }
    i += count;
  }
  ranges.delete(source);
  // Unsupported merges must leave the original primitive order intact.
  if (i !== (indices?.length ?? xyz.count)) return source;
  if (!selected.length || selected.length === i) return source;
  const g = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) g.setAttribute(name, attribute);
  g.setIndex(selected);
  g.name = source.name + 'Distance';
  g.boundingBox = source.boundingBox?.clone() ?? null;
  g.boundingSphere = source.boundingSphere?.clone() ?? null;
  cache.set(source, markShared(g));
  return g;
}
