import * as THREE from "three";
import type { ChunkEntry, CityManifest, CoreMeshEntry, MetroPayload } from "../types";

export function resolveDataUrl(filePath: string): string {
  if (filePath.startsWith("./") || filePath.startsWith("/") || filePath.startsWith("http")) {
    return filePath;
  }
  if (filePath.startsWith("data/")) {
    return "./" + filePath;
  }
  return "./data/" + filePath;
}

export async function decompressGzip(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength < 2 || bytes[0] !== 0x1f || bytes[1] !== 0x8b) {
    return buffer;
  }
  if (typeof DecompressionStream !== "function") {
    throw new Error("当前浏览器不支持原生 DecompressionStream(gzip) 解压");
  }
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

export type FetchProgressCallback = (loadedBytes: number, totalBytes: number) => void;

async function fetchGzipBuffer(
  url: string,
  fallbackTotalBytes = 0,
  onProgress?: FetchProgressCallback,
  onDecompressStart?: () => void
): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`数据请求失败 (${res.status}): ${url}`);
  }
  let gz: ArrayBuffer;
  const headerLen = Number(res.headers.get("content-length")) || 0;
  const totalBytes = headerLen > 0 ? headerLen : fallbackTotalBytes;
  if (onProgress && res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let loaded = 0;
    onProgress(0, totalBytes);
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        parts.push(value);
        loaded += value.byteLength;
        onProgress(loaded, Math.max(totalBytes, loaded));
      }
    }
    const merged = new Uint8Array(loaded);
    let offset = 0;
    for (const part of parts) {
      merged.set(part, offset);
      offset += part.byteLength;
    }
    gz = merged.buffer;
  } else {
    gz = await res.arrayBuffer();
    if (onProgress) {
      onProgress(gz.byteLength, Math.max(totalBytes, gz.byteLength));
    }
  }
  onDecompressStart?.();
  return decompressGzip(gz);
}

export async function loadManifest(): Promise<CityManifest> {
  const res = await fetch("./data/manifest.json?v=3");
  if (!res.ok) {
    throw new Error(`无法读取 manifest.json (${res.status})`);
  }
  return res.json() as Promise<CityManifest>;
}

export async function loadMetroPayload(manifest: CityManifest): Promise<MetroPayload> {
  const url = `${resolveDataUrl(manifest.metroFile || "metro.json.gz")}?v=${manifest.version}-${manifest.counts.metroSegments}`;
  const buf = await fetchGzipBuffer(url);
  const text = new TextDecoder("utf-8").decode(buf);
  return JSON.parse(text) as MetroPayload;
}

export async function loadDataSourcesDoc(): Promise<string> {
  const candidates = ["./DATA_SOURCES.md?v=3", "./data/DATA_SOURCES.md?v=3"];
  for (const url of candidates) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        return await res.text();
      }
    } catch {
      // Try next
    }
  }
  return "# 数据说明\n\n暂未读取到 DATA_SOURCES.md，请确认静态资源已构建。";
}

function readFloat32View(buffer: ArrayBuffer, byteOffset: number, length: number): Float32Array {
  if (byteOffset % 4 === 0) {
    return new Float32Array(buffer, byteOffset, length);
  }
  return new Float32Array(buffer.slice(byteOffset, byteOffset + length * 4));
}

function readUint32View(buffer: ArrayBuffer, byteOffset: number, length: number): Uint32Array {
  if (byteOffset % 4 === 0) {
    return new Uint32Array(buffer, byteOffset, length);
  }
  return new Uint32Array(buffer.slice(byteOffset, byteOffset + length * 4));
}

export type CoreGeometryMap = Partial<Record<CoreMeshEntry["name"], THREE.BufferGeometry>>;

export async function loadCoreGeometries(
  manifest: CityManifest,
  callbacks?: {
    onDownloadProgress?: FetchProgressCallback;
    onDecompressStart?: () => void;
  }
): Promise<CoreGeometryMap> {
  const url = `${resolveDataUrl(manifest.core.file)}?v=${manifest.version}-${manifest.core.gzBytes}`;
  const raw = await fetchGzipBuffer(
    url,
    manifest.core.gzBytes || 0,
    callbacks?.onDownloadProgress,
    callbacks?.onDecompressStart
  );
  const out = {} as CoreGeometryMap;

  for (const entry of manifest.core.meshes) {
    const V = entry.vertices;
    const I = entry.indices;
    let offset = entry.offset;

    const pos = readFloat32View(raw, offset, V * 3);
    offset += V * 3 * 4;

    let elevM: Float32Array | null = null;
    let distKm: Float32Array | null = null;

    if (entry.format === "terrain" || entry.format === "horizon") {
      elevM = readFloat32View(raw, offset, V);
      offset += V * 4;
    }
    if (entry.format === "horizon") {
      distKm = readFloat32View(raw, offset, V);
      offset += V * 4;
    }

    const idx = readUint32View(raw, offset, I);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    if (elevM) {
      geometry.setAttribute("aElevM", new THREE.BufferAttribute(elevM, 1));
    }
    if (distKm) {
      geometry.setAttribute("aDistKm", new THREE.BufferAttribute(distKm, 1));
    }
    if (I > 0) {
      geometry.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    out[entry.name] = geometry;
  }

  return out;
}

export interface LoadedBuildingChunk {
  entry: ChunkEntry;
  geometry: THREE.BufferGeometry;
  vertexCount: number;
  indexCount: number;
  buildingCount: number;
  gridDim: number;
  bounds: [number, number, number, number];
  maxY: number;
  positions: Float32Array;
  indices: Uint32Array;
  triStart: Uint32Array;
  cellMaxY: Float32Array;
  cellOffsets: Uint32Array;
  cellBuildingIndices: Uint32Array;
  bldgMetaView: DataView;
  stringTable: Uint8Array;
}

const CDB1_MAGIC = 0x43444231;

export async function loadBuildingChunk(entry: ChunkEntry): Promise<LoadedBuildingChunk> {
  const url = `${resolveDataUrl(entry.file)}?v=${entry.gzBytes}-${entry.buildingCount}`;
  const raw = await fetchGzipBuffer(url);
  if (raw.byteLength < 32) {
    throw new Error(`建筑分块头长度异常: ${entry.id}`);
  }

  const headerDv = new DataView(raw, 0, 32);
  const magic = headerDv.getUint32(0, true);
  if (magic !== CDB1_MAGIC) {
    throw new Error(`无效的 CDB1 魔数 (0x${magic.toString(16)}): ${entry.id}`);
  }

  const V = headerDv.getUint32(4, true);
  const I = headerDv.getUint32(8, true);
  const N = headerDv.getUint32(12, true);
  const gridDim = headerDv.getUint32(16, true) || 32;
  const cellListLen = headerDv.getUint32(20, true);
  const stringTableBytes = headerDv.getUint32(24, true);

  let off = 32;
  const positions = readFloat32View(raw, off, V * 3);
  off += V * 12;

  const aBaseY = readFloat32View(raw, off, V);
  off += V * 4;

  const aMeta = new Uint8Array(raw, off, V * 4);
  off += V * 4;

  const indices = readUint32View(raw, off, I);
  off += I * 4;

  const triStart = readUint32View(raw, off, N + 1);
  off += (N + 1) * 4;

  const bldgMetaView = new DataView(raw, off, N * 20);
  off += N * 20;

  const cellCount = gridDim * gridDim;
  const cellMaxY = readFloat32View(raw, off, cellCount);
  off += cellCount * 4;

  const cellOffsets = readUint32View(raw, off, cellCount + 1);
  off += (cellCount + 1) * 4;

  const cellBuildingIndices = readUint32View(raw, off, cellListLen);
  off += cellListLen * 4;

  const stringTable = new Uint8Array(raw, off, stringTableBytes);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aBaseY", new THREE.BufferAttribute(aBaseY, 1));
  geometry.setAttribute("aMeta", new THREE.BufferAttribute(aMeta, 4, false));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return {
    entry,
    geometry,
    vertexCount: V,
    indexCount: I,
    buildingCount: N,
    gridDim,
    bounds: entry.bounds,
    maxY: entry.maxY,
    positions,
    indices,
    triStart,
    cellMaxY,
    cellOffsets,
    cellBuildingIndices,
    bldgMetaView,
    stringTable
  };
}

