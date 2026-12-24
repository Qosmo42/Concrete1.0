import * as THREE from 'three';

// 全城路面有数百万个三角形。按页追加，避免每次扩容都要复制整个大数组。
// 写入前保留双精度，量化法线、合并共边四边形后再转为 GPU 属性。
const PER_PAGE = 8192;

class RoadTriangles {
  constructor() {
    this.pages = [];
    this.packed = null;
    this.count = 0;
  }

  push(ax, ay, az, bx, by, bz, cx, cy, cz) {
    if (this.packed) throw new Error('不能向已整理的路面追加三角形');
    if (arguments.length !== 9) throw new RangeError('每次传入一个三角形的三个顶点');
    const t = this.count++;
    const i = (t % PER_PAGE) * 9;
    if (!i) this.pages.push(new Float64Array(PER_PAGE * 9));
    const page = this.pages[this.pages.length - 1];
    page[i] = ax;
    page[i + 1] = ay;
    page[i + 2] = az;
    page[i + 3] = bx;
    page[i + 4] = by;
    page[i + 5] = bz;
    page[i + 6] = cx;
    page[i + 7] = cy;
    page[i + 8] = cz;
  }

  clear() {
    this.pages.length = 0;
    this.packed = null;
    this.count = 0;
  }
}

export function createRoadBuckets() {
  return {
    majorAsphalt: new RoadTriangles(),
    minorAsphalt: new RoadTriangles(),
    footway: new RoadTriangles(),
    wuxingStone: new RoadTriangles(),
    wuxingGrey: new RoadTriangles(),
    wuxingBand: new RoadTriangles(),
    sidewalk: new RoadTriangles(),
    curb: new RoadTriangles(),
    roadEmbankment: new RoadTriangles(),
    markingWhite: new RoadTriangles(),
    markingYellow: new RoadTriangles(),
    gratesAndManholes: new RoadTriangles(),
    curbOutlines: [],
    bridgeApproachDeck: new RoadTriangles(),
    bridgeApproachSidewalk: new RoadTriangles(),
    bridgeApproachParapet: new RoadTriangles(),
  };
}

// 五片区二次施工只追加主干道与标线。已完工的路面可在 Worker 内先完成共边合并，
// 不让数百万个双精度三角形进入主线程。贴图由主线程根据最终材质选择。
export const FINAL_SURFACE_UV = Object.freeze({ sidewalk: 0.35, curb: 0.4 });

export function compactRoadSurface(bucket, uvScale, needsUv = true) {
  const { count: triCount, pages } = bucket;
  // 量化每个三角形的法线。只有同向且共边的面才能共用顶点。
  const triQNorm = new Int8Array(triCount * 3);
  for (let t = 0; t < triCount; t++) {
    const positions = pages[Math.floor(t / PER_PAGE)];
    const i = (t % PER_PAGE) * 9;
    const ax = positions[i], ay = positions[i + 1], az = positions[i + 2];
    const bx = positions[i + 3], by = positions[i + 4], bz = positions[i + 5];
    const cx = positions[i + 6], cy = positions[i + 7], cz = positions[i + 8];
    const cbX = cx - bx, cbY = cy - by, cbZ = cz - bz;
    const abX = ax - bx, abY = ay - by, abZ = az - bz;
    let nx = cbY * abZ - cbZ * abY;
    let ny = cbZ * abX - cbX * abZ;
    let nz = cbX * abY - cbY * abX;
    const nLen = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (nLen > 0) {
      const inv = 127 / nLen;
      nx = Math.round(nx * inv);
      ny = Math.round(ny * inv);
      nz = Math.round(nz * inv);
    } else {
      nx = 0;
      ny = 127;
      nz = 0;
    }
    const o = t * 3;
    triQNorm[o] = nx;
    triQNorm[o + 1] = ny;
    triQNorm[o + 2] = nz;
  }

  const quadMode = new Uint8Array(triCount);
  let uniqueVerts = 0;
  for (let t = 0; t < triCount; ) {
    if (t + 1 < triCount) {
      const n0 = t * 3;
      const n1 = n0 + 3;
      if (
        triQNorm[n0] === triQNorm[n1] &&
        triQNorm[n0 + 1] === triQNorm[n1 + 1] &&
        triQNorm[n0 + 2] === triQNorm[n1 + 2]
      ) {
        // 相邻的三角形也可能分属两页，仍须按原顺序判断共边。
        const positions = pages[Math.floor(t / PER_PAGE)];
        const next = pages[Math.floor((t + 1) / PER_PAGE)];
        const i0 = (t % PER_PAGE) * 9;
        const i1 = ((t + 1) % PER_PAGE) * 9;
        const a0x = positions[i0], a0y = positions[i0 + 1], a0z = positions[i0 + 2];
        if (a0x === next[i1] && a0y === next[i1 + 1] && a0z === next[i1 + 2]) {
          if (
            positions[i0 + 6] === next[i1 + 3] &&
            positions[i0 + 7] === next[i1 + 4] &&
            positions[i0 + 8] === next[i1 + 5]
          ) {
            quadMode[t] = 1;
            uniqueVerts += 4;
            t += 2;
            continue;
          }
          if (
            positions[i0 + 3] === next[i1 + 6] &&
            positions[i0 + 4] === next[i1 + 7] &&
            positions[i0 + 5] === next[i1 + 8]
          ) {
            quadMode[t] = 2;
            uniqueVerts += 4;
            t += 2;
            continue;
          }
        }
      }
    }
    uniqueVerts += 3;
    t += 1;
  }

  const posArr = new Float32Array(uniqueVerts * 3);
  const normArr = new Int8Array(uniqueVerts * 3);
  const uvArr = needsUv ? new Float32Array(uniqueVerts * 2) : null;
  const IdxCtor = uniqueVerts > 65535 ? Uint32Array : Uint16Array;
  const idxArr = new IdxCtor(triCount * 3);

  const writeUv = (vIdx, vx, vy, vz, qnx, qny, qnz) => {
    const u = vIdx * 2;
    const absNy = qny < 0 ? -qny : qny;
    if (absNy >= 64) {
      uvArr[u] = vx * uvScale;
      uvArr[u + 1] = vz * uvScale;
    } else {
      const absNx = qnx < 0 ? -qnx : qnx;
      const absNz = qnz < 0 ? -qnz : qnz;
      uvArr[u] = (absNx > absNz ? vz : vx) * uvScale;
      uvArr[u + 1] = vy * uvScale;
    }
  };

  let vCursor = 0;
  let iCursor = 0;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  const pushVert = (vx, vy, vz, qnx, qny, qnz) => {
    const vo = vCursor * 3;
    posArr[vo] = vx;
    posArr[vo + 1] = vy;
    posArr[vo + 2] = vz;
    normArr[vo] = qnx;
    normArr[vo + 1] = qny;
    normArr[vo + 2] = qnz;
    if (uvArr) writeUv(vCursor, vx, vy, vz, qnx, qny, qnz);
    if (vx < minX) minX = vx;
    if (vx > maxX) maxX = vx;
    if (vy < minY) minY = vy;
    if (vy > maxY) maxY = vy;
    if (vz < minZ) minZ = vz;
    if (vz > maxZ) maxZ = vz;
    return vCursor++;
  };

  for (let t = 0; t < triCount; ) {
    const m = quadMode[t];
    const no = t * 3;
    const qnx = triQNorm[no], qny = triQNorm[no + 1], qnz = triQNorm[no + 2];
    const positions = pages[Math.floor(t / PER_PAGE)];
    const p0 = (t % PER_PAGE) * 9;
    const v0 = pushVert(positions[p0], positions[p0 + 1], positions[p0 + 2], qnx, qny, qnz);
    const v1 = pushVert(positions[p0 + 3], positions[p0 + 4], positions[p0 + 5], qnx, qny, qnz);
    const v2 = pushVert(positions[p0 + 6], positions[p0 + 7], positions[p0 + 8], qnx, qny, qnz);
    idxArr[iCursor++] = v0;
    idxArr[iCursor++] = v1;
    idxArr[iCursor++] = v2;
    t++;
    if (!m) continue;

    // 正向共边 ABC + ACD，反向共边 ACB + ADC。
    const next = pages[Math.floor(t / PER_PAGE)];
    const d = (t % PER_PAGE) * 9 + (m === 1 ? 6 : 3);
    const v3 = pushVert(next[d], next[d + 1], next[d + 2], qnx, qny, qnz);
    idxArr[iCursor++] = v0;
    idxArr[iCursor++] = m === 1 ? v2 : v3;
    idxArr[iCursor++] = m === 1 ? v3 : v1;
    t++;
  }
  bucket.clear();

  return { posArr, normArr, uvArr, idxArr, minX, minY, minZ, maxX, maxY, maxZ };
}

export function createRoadMeshWriter(group, materialLib) {
  return function addBucketMesh(
    bucket,
    matKey,
    name,
    castShadow = false,
    uvScale = 0.25,
    renderOrder = 0,
    cpuReleaseMode = 'fullStatic'
  ) {
    if (!bucket.packed && !bucket.count) return null;
    const mat = materialLib.get(matKey);
    // 部分道路使用世界坐标三向投影或纯色，仅当材质真正挂接贴图时才上传 uv。
    const needsUv = Boolean(
      mat &&
        (mat.map ||
          mat.normalMap ||
          mat.bumpMap ||
          mat.roughnessMap ||
          mat.metalnessMap ||
          mat.emissiveMap ||
          mat.alphaMap)
    );

    const { posArr, normArr, uvArr, idxArr, minX, minY, minZ, maxX, maxY, maxZ } =
      bucket.packed || compactRoadSurface(bucket, uvScale, needsUv);
    bucket.packed = null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3, true));
    if (needsUv && uvArr) geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
    geo.boundingBox = new THREE.Box3(
      new THREE.Vector3(minX, minY, minZ),
      new THREE.Vector3(maxX, maxY, maxZ)
    );
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.userData.cpuReleaseMode = cpuReleaseMode;
    if (renderOrder) mesh.renderOrder = renderOrder;
    group.add(mesh);
    return mesh;
  };
}
