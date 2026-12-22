import * as THREE from "three";
import type { LoadedBuildingChunk } from "./dataLoader";
import { sceneXZToLonLat, type GeoTransform } from "./geo";
import type { HeightTier, PickedBuilding } from "../types";

const textDecoder = new TextDecoder("utf-8");

function intersectRayAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number
): [number, number] | null {
  let tMin = 0;
  let tMax = 1e9;

  if (Math.abs(dx) < 1e-8) {
    if (ox < minX || ox > maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ox) * inv;
    let t2 = (maxX - ox) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(dy) < 1e-8) {
    if (oy < minY || oy > maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - oy) * inv;
    let t2 = (maxY - oy) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(dz) < 1e-8) {
    if (oz < minZ || oz > maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - oz) * inv;
    let t2 = (maxZ - oz) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  return [tMin, tMax];
}

function mollerTrumbore(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number
): number {
  const e1x = bx - ax;
  const e1y = by - ay;
  const e1z = bz - az;
  const e2x = cx - ax;
  const e2y = cy - ay;
  const e2z = cz - az;

  const px = dy * e2z - dz * e2y;
  const py = dz * e2x - dx * e2z;
  const pz = dx * e2y - dy * e2x;

  const det = e1x * px + e1y * py + e1z * pz;
  if (det < 1e-7 && det > -1e-7) return -1;

  const invDet = 1 / det;
  const tx = ox - ax;
  const ty = oy - ay;
  const tz = oz - az;

  const u = (tx * px + ty * py + tz * pz) * invDet;
  if (u < 0 || u > 1) return -1;

  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;

  const v = (dx * qx + dy * qy + dz * qz) * invDet;
  if (v < 0 || u + v > 1) return -1;

  const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
  return t > 0 ? t : -1;
}

function decodeBuildingName(stringTable: Uint8Array, nameOffset: number): string | null {
  if (nameOffset === 0x1ffffff || nameOffset >= stringTable.length) return null;
  let end = nameOffset;
  while (end < stringTable.length && stringTable[end] !== 0) {
    end++;
  }
  if (end <= nameOffset) return null;
  const name = textDecoder.decode(stringTable.subarray(nameOffset, end)).trim();
  return name.length > 0 ? name : null;
}

export interface BuildingPickHit {
  distance: number;
  chunk: LoadedBuildingChunk;
  building: PickedBuilding;
}

export function pickBuildingInChunks(
  ray: THREE.Ray,
  chunks: LoadedBuildingChunk[],
  districts: string[],
  geo: GeoTransform,
  heightScale: number,
  hideEstimated: boolean
): BuildingPickHit | null {
  const ox = ray.origin.x;
  const oy = ray.origin.y;
  const oz = ray.origin.z;
  const dx = ray.direction.x;
  const dy = ray.direction.y;
  const dz = ray.direction.z;

  let bestT = Infinity;
  let bestHit: BuildingPickHit | null = null;
  const visitedBuildings = new Set<number>();

  for (const chunk of chunks) {
    if (chunk.buildingCount === 0) continue;
    const [minX, minZ, maxX, maxZ] = chunk.bounds;
    const minChunkY = chunk.geometry.boundingBox ? chunk.geometry.boundingBox.min.y : -4;
    const maxChunkScaledY = minChunkY + Math.max(0, chunk.maxY - minChunkY) * heightScale + 0.5;

    const hitBox = intersectRayAABB(ox, oy, oz, dx, dy, dz, minX, minChunkY - 0.5, minZ, maxX, maxChunkScaledY, maxZ);
    if (!hitBox) continue;

    const [tEnter, tExit] = hitBox;
    if (tEnter >= bestT) continue;

    const gridDim = chunk.gridDim;
    const spanX = Math.max(maxX - minX, 1e-4);
    const spanZ = Math.max(maxZ - minZ, 1e-4);
    const cellW = spanX / gridDim;
    const cellH = spanZ / gridDim;

    const startX = ox + dx * (tEnter + 1e-4);
    const startZ = oz + dz * (tEnter + 1e-4);

    let gx = Math.min(gridDim - 1, Math.max(0, Math.floor((startX - minX) / cellW)));
    let gz = Math.min(gridDim - 1, Math.max(0, Math.floor((startZ - minZ) / cellH)));

    const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
    const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

    let tMaxX =
      stepX !== 0
        ? ((minX + (gx + (stepX > 0 ? 1 : 0)) * cellW) - ox) / dx
        : Infinity;
    let tMaxZ =
      stepZ !== 0
        ? ((minZ + (gz + (stepZ > 0 ? 1 : 0)) * cellH) - oz) / dz
        : Infinity;

    const tDeltaX = stepX !== 0 ? Math.abs(cellW / dx) : Infinity;
    const tDeltaZ = stepZ !== 0 ? Math.abs(cellH / dz) : Infinity;

    visitedBuildings.clear();
    let tCur = tEnter;
    const maxSteps = gridDim * 2 + 4;

    for (let step = 0; step < maxSteps; step++) {
      const tNext = Math.min(tMaxX, tMaxZ, tExit);
      if (tCur >= bestT) break;

      const cellIdx = gz * gridDim + gx;
      const cellCeil = minChunkY + Math.max(0, chunk.cellMaxY[cellIdx] - minChunkY) * heightScale + 0.3;
      const minRayY = Math.min(oy + dy * tCur, oy + dy * tNext);

      if (minRayY <= cellCeil) {
        const startOff = chunk.cellOffsets[cellIdx];
        const endOff = chunk.cellOffsets[cellIdx + 1];

        for (let k = startOff; k < endOff; k++) {
          const bIdx = chunk.cellBuildingIndices[k];
          if (visitedBuildings.has(bIdx)) continue;
          visitedBuildings.add(bIdx);

          const metaOff = bIdx * 20;
          const packed = chunk.bldgMetaView.getUint32(metaOff + 16, true);
          const tier = (packed & 3) as HeightTier;
          if (hideEstimated && tier === 3) continue;

          const baseY = chunk.bldgMetaView.getFloat32(metaOff + 8, true);
          const tri0 = chunk.triStart[bIdx];
          const tri1 = chunk.triStart[bIdx + 1];

          let bMinT = Infinity;
          for (let tri = tri0; tri < tri1; tri++) {
            const i0 = chunk.indices[tri * 3];
            const i1 = chunk.indices[tri * 3 + 1];
            const i2 = chunk.indices[tri * 3 + 2];

            const ax = chunk.positions[i0 * 3];
            const rawAy = chunk.positions[i0 * 3 + 1];
            const ay = rawAy < baseY ? rawAy : baseY + (rawAy - baseY) * heightScale;
            const az = chunk.positions[i0 * 3 + 2];

            const bx = chunk.positions[i1 * 3];
            const rawBy = chunk.positions[i1 * 3 + 1];
            const by = rawBy < baseY ? rawBy : baseY + (rawBy - baseY) * heightScale;
            const bz = chunk.positions[i1 * 3 + 2];

            const cxV = chunk.positions[i2 * 3];
            const rawCy = chunk.positions[i2 * 3 + 1];
            const cyV = rawCy < baseY ? rawCy : baseY + (rawCy - baseY) * heightScale;
            const czV = chunk.positions[i2 * 3 + 2];

            const t = mollerTrumbore(ox, oy, oz, dx, dy, dz, ax, ay, az, bx, by, bz, cxV, cyV, czV);
            if (t > 0 && t < bMinT) {
              bMinT = t;
            }
          }

          if (bMinT < bestT) {
            bestT = bMinT;
            const bCx = chunk.bldgMetaView.getFloat32(metaOff, true);
            const bCz = chunk.bldgMetaView.getFloat32(metaOff + 4, true);
            const heightM = chunk.bldgMetaView.getFloat32(metaOff + 12, true);
            const districtId = (packed >>> 2) & 31;
            const nameOffset = packed >>> 7;

            bestHit = {
              distance: bMinT,
              chunk,
              building: {
                chunkId: chunk.entry.id,
                buildingIndex: bIdx,
                triStart: tri0,
                triCount: tri1 - tri0,
                cx: bCx,
                cz: bCz,
                baseY,
                heightM,
                tier,
                district: districts[districtId] ?? "成都市区",
                name: decodeBuildingName(chunk.stringTable, nameOffset),
                lonLat: sceneXZToLonLat(bCx, bCz, geo)
              }
            };
          }
        }
      }

      if (tNext >= tExit) break;
      tCur = tNext;

      if (tMaxX < tMaxZ) {
        gx += stepX;
        tMaxX += tDeltaX;
      } else {
        gz += stepZ;
        tMaxZ += tDeltaZ;
      }

      if (gx < 0 || gx >= gridDim || gz < 0 || gz >= gridDim) break;
    }
  }

  return bestHit;
}

