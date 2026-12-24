import { compactRoadSurface, createRoadBuckets, FINAL_SURFACE_UV } from './RoadSurfaceMesh.js';

// 每点为 x、z、两个法线分量、桥面或路面高度、左右路肩高度。
// 保留路肩可在路面任务中断时接着生成，不用从原始地图重算整张路网。
const SAMPLE_SIZE = 7;

// 第一批在桥头坡道确定后发出。主线程可以同时搭建立交与跨江桥，
// 后台继续用原始路段挤出全部路面。采样保持双精度，材质始终在主线程创建。
export function packRoadLayout(layout) {
  const points = layout.groundRoads.reduce((n, r) => n + r.pts.length, 0);
  const samples = new Float64Array(points * SAMPLE_SIZE);
  let offset = 0;
  const groundRoads = layout.groundRoads.map(({ pts, frames, ...road }) => {
    const n = pts.length;
    for (const p of pts) {
      samples[offset++] = p[0];
      samples[offset++] = p[1];
    }
    if (frames) {
      samples.set(frames.nxArr, offset);
      samples.set(frames.nzArr, offset + n);
      samples.set(frames.yDeckArr, offset + 2 * n);
      samples.set(frames.ySkirtLArr, offset + 3 * n);
      samples.set(frames.ySkirtRArr, offset + 4 * n);
    }
    offset += n * (SAMPLE_SIZE - 2);
    return { ...road, pointCount: n };
  });
  return { ...layout, samples, groundRoads };
}

export function unpackRoadLayout(layout) {
  const { samples, groundRoads } = layout;
  if (!(samples instanceof Float64Array) || !Array.isArray(groundRoads)) throw new Error('路面样本缺失');
  let offset = 0;
  for (const r of groundRoads) {
    const n = r.pointCount;
    if (!Number.isInteger(n) || n < 0 || offset + n * SAMPLE_SIZE > samples.length) throw new Error('路面采样长度错误');
    const pts = new Array(n);
    for (let i = 0; i < n; i++) pts[i] = [samples[offset++], samples[offset++]];
    r.pts = pts;
    r.frames = n < 2 ? undefined : {
      nxArr: samples.subarray(offset, offset + n),
      nzArr: samples.subarray(offset + n, offset + n * 2),
      yDeckArr: samples.subarray(offset + n * 2, offset + n * 3),
      ySkirtLArr: samples.subarray(offset + n * 3, offset + n * 4),
      ySkirtRArr: samples.subarray(offset + n * 4, offset + n * 5),
    };
    offset += n * (SAMPLE_SIZE - 2);
  }
  if (offset !== samples.length) throw new Error('路面样本数不一致');
  delete layout.samples;
  return layout;
}

// 第二批移交已成型的路面及仍需补画的三角形页。斑马线用第一批道路的序号恢复引用，
// 避免再次复制整条道路、法线与高程。
export function packRoadSurfaces(data) {
  const { buckets, instances, cleanupStats, placedCrosswalks, elevatedProxyRoads, markings } = data;
  const roadIndices = new Map(data.groundRoads.map((road, i) => [road, i]));
  const crossings = placedCrosswalks.map(({ road, ...crossing }) => ({
    ...crossing, roadIndex: roadIndices.get(road),
  }));
  buckets.curbOutlines = new Float64Array(buckets.curbOutlines);
  const buffers = [buckets.curbOutlines.buffer];
  for (const [key, scale] of Object.entries(FINAL_SURFACE_UV)) {
    const bucket = buckets[key];
    if (!bucket.count) continue;
    const packed = compactRoadSurface(bucket, scale);
    bucket.packed = packed;
    buffers.push(packed.posArr.buffer, packed.normArr.buffer, packed.idxArr.buffer, packed.uvArr.buffer);
  }
  for (const bucket of Object.values(buckets)) {
    if (bucket.pages) for (const page of bucket.pages) buffers.push(page.buffer);
  }
  for (const [key, matrices] of Object.entries(instances)) {
    // instanceMatrix 本身为 Float32，保持 setMatrixAt 的舍入。
    const out = new Float32Array(matrices.length * 16);
    for (let i = 0; i < matrices.length; i++) out.set(matrices[i].elements, i * 16);
    instances[key] = out;
    buffers.push(out.buffer);
  }
  return {
    surfaces: { buckets, instances, cleanupStats, crossings, elevatedProxyRoads, markings },
    buffers,
  };
}

export function unpackRoadPlan(layout, surfaces) {
  const { crossings, ...data } = surfaces;
  const placedCrosswalks = crossings.map(({ roadIndex, ...cw }) => ({ ...cw, road: layout.groundRoads[roadIndex] }));
  // Worker 发来的普通对象没有 RoadTriangles 的原型，恢复追加与回收方法。
  const buckets = createRoadBuckets();
  for (const key of Object.keys(buckets)) {
    const input = data.buckets[key];
    if (key === 'curbOutlines') buckets[key] = input;
    else {
      if (!Array.isArray(input?.pages)) throw new Error('路面缓冲页缺失');
      if (input.packed) {
        const { posArr, normArr, idxArr, uvArr } = input.packed;
        if (!FINAL_SURFACE_UV[key] || !(posArr instanceof Float32Array) || !(normArr instanceof Int8Array) ||
            !(idxArr instanceof Uint32Array || idxArr instanceof Uint16Array) ||
            !(uvArr instanceof Float32Array) || normArr.length !== posArr.length ||
            uvArr.length * 3 !== posArr.length * 2 || idxArr.length % 3 !== 0 || input.count || input.pages.length) {
          throw new Error('紧凑路面属性缺失');
        }
        buckets[key].packed = input.packed;
      }
      buckets[key].pages = input.pages;
      buckets[key].count = input.count;
    }
  }
  return { ...layout, ...data, placedCrosswalks, buckets };
}
