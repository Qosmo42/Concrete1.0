// 本机生产服务和 Caddy 复用相同的 JS/CSS 压缩产物。请求只选编码，不能指定副本路径。
import { lstat, readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { brotliDecompress, gzip, gunzip } from 'node:zlib';

const gzipAsync = promisify(gzip);
const unpack = { br: promisify(brotliDecompress), gzip: promisify(gunzip) };
const cache = new Map();
const inflight = new Map();
const MAX_ENTRIES = 1024;
const MAX_BYTES = 32 * 1024 * 1024;
let cachedBytes = 0;

function preferences(header) {
  const q = Object.create(null);
  for (const item of String(header ?? '').split(',')) {
    const match = /^\s*(gzip|br|identity|\*)\s*(?:;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?\s*$/i.exec(item);
    if (match) q[match[1].toLowerCase()] = Number(match[2] ?? 1);
  }
  // 未声明时允许原文，其他编码需客户端明确接受。
  return {
    br: q.br ?? q['*'] ?? 0,
    gzip: q.gzip ?? q['*'] ?? 0,
    identity: q.identity ?? (q['*'] === 0 ? 0 : null),
  };
}

export function acceptsGzip(header) {
  return preferences(header).gzip > 0;
}

async function checkedCopy(file, encoding, raw) {
  const name = file + (encoding === 'br' ? '.br' : '.gz');
  try {
    const info = await lstat(name);
    if (!info.isFile() || info.size >= raw.length) return null;
    const bytes = await readFile(name);
    const decoded = await unpack[encoding](bytes, { maxOutputLength: raw.length });
    if (decoded.equals(raw)) return bytes;
  } catch {
    // 缺失、损坏、尚未写完或与原文不匹配的副本会回退到其他编码。
  }
  return null;
}

// 原文件更新即失效。同一文件的两种编码共享总预算，并合并同一版本的并发冷请求。
async function compressed(file, stat, encoding, prepacked) {
  const key = encoding + ':' + file;
  const version = [stat.ino, stat.ctimeMs, stat.mtimeMs, stat.size].join(':');
  const hit = cache.get(key);
  if (hit?.version === version) {
    cache.delete(key);
    cache.set(key, hit);
    return hit.bytes;
  }
  const job = key + ':' + version;
  if (inflight.has(job)) return inflight.get(job);
  const pending = (async () => {
    const raw = await readFile(file);
    let bytes = prepacked ? await checkedCopy(file, encoding, raw) : null;
    if (!bytes && encoding === 'gzip') bytes = await gzipAsync(raw);
    if (bytes && bytes.length <= MAX_BYTES) {
      cachedBytes -= cache.get(key)?.bytes.length ?? 0;
      cache.delete(key);
      while (cache.size >= MAX_ENTRIES || cachedBytes + bytes.length > MAX_BYTES) {
        const oldest = cache.keys().next().value;
        cachedBytes -= cache.get(oldest).bytes.length;
        cache.delete(oldest);
      }
      cachedBytes += bytes.length;
      cache.set(key, { version, bytes });
    }
    return bytes;
  })().finally(() => inflight.delete(job));
  inflight.set(job, pending);
  return pending;
}

export async function encodeStaticFile(file, stat, header, prepacked = false) {
  const q = preferences(header);
  const encodings = prepacked ? ['br', 'gzip', 'identity'] : ['gzip', 'identity'];
  if (stat.size < 1024 && q.identity !== 0) return { payload: await readFile(file) };
  // 未指定 identity 的权重时，原文只用于回退。显式 q=0 仍然禁止发送。
  encodings.sort((a, b) => (q[b] ?? -1) - (q[a] ?? -1));
  for (const encoding of encodings) {
    if (q[encoding] === 0) continue;
    if (encoding === 'identity') return { payload: await readFile(file) };
    const payload = await compressed(file, stat, encoding, prepacked);
    if (payload) return { payload, encoding };
  }
  return null;
}
