import * as THREE from 'three';
import { markShared } from './ProceduralAssetUtils.js';
import { distantWheel } from './VehicleDetails.js';

export { mergeDetailedParts as mergeMotorcycleParts, distantAssembly } from './VehicleDetailLevels.js';

const cache = new WeakMap();
const hubFinishes = {
  supercub: 0xc6cccd,
  vespa: 0xc8c4b5,
  cb400: 0xb79860,
  fatboy: 0xc0c5c6,
  ninjah2: 0x66737b,
  kaneda: 0xb23234,
  ninebot: 0x9aa2ac,
};

export function distantBikeWheel(source, radius, id, u, v) {
  if (cache.has(source)) return cache.get(source);
  if (!source.boundingBox) source.computeBoundingBox();
  const b = source.boundingBox;
  const g = distantWheel(radius, b.max.x - b.min.x, hubFinishes[id], { bike: true });
  if (u !== undefined) {
    const uv = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v);
    g.setAttribute('uv', uv);
  }
  g.name = source.name + 'Distance';
  cache.set(source, markShared(g));
  return g;
}
