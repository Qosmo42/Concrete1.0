import assert from 'node:assert/strict';
import { request } from 'node:http';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { brotliCompressSync, gunzipSync, gzipSync } from 'node:zlib';
import { acceptsGzip, encodeStaticFile } from '../../server/StaticEncoding.mjs';

function wire(url, encoding, method = 'GET', headers = {}) {
  return new Promise((resolve, reject) => {
    const req = request(url, { method, headers: { 'Accept-Encoding': encoding, ...headers } }, (res) => {
      const parts = [];
      res.on('error', reject);
      res.on('data', (part) => parts.push(part));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
    });
    req.on('error', reject);
    req.setTimeout(5000, () => req.destroy(new Error('静态资源请求超时')));
    req.end();
  });
}

export async function checkStaticEncoding({ url, root, dir, check }) {
  const path = join(root, 'dist/assets');
  const name = (await readdir(path)).find((f) => /^main-.+\.js$/.test(f));
  assert.ok(name, '需要已构建的客户端入口');
  const entry = url + '/dist/assets/' + name;
  const file = join(path, name);
  const [raw, br, gz] = await Promise.all(['', '.br', '.gz'].map((suffix) => readFile(file + suffix)));

  const responses = await Promise.all(Array.from({ length: 5 }, () => wire(entry, 'gzip, Br, zstd')));
  const first = responses[0];
  check('并发冷请求复用正确的 Brotli 入口', responses.every((r) =>
    r.status === 200 && r.headers['content-encoding'] === 'br' && r.headers.vary === 'Accept-Encoding' &&
    r.body.equals(br) && r.headers['content-type'].includes('javascript')
  ));
  for (const [header, encoding, expected] of [
    ['br;q=0, gzip;q=0.5', 'gzip', gz],
    ['br; q=0.3, gzip; q=1', 'gzip', gz],
    ['gzip;q=0, br;q=0.3, identity;q=1', undefined, raw],
    ['gzip; q=0.000, br;q=0', undefined, raw],
    ['*;q=0.5, gzip;q=0', 'br', br],
    ['unknown-br', undefined, raw],
  ]) {
    const r = await wire(entry, header);
    assert.equal(r.status, 200);
    assert.equal(r.headers['content-encoding'], encoding);
    assert.equal(r.headers.etag, first.headers.etag);
    assert.ok(r.body.equals(expected));
  }
  check('编码权重、禁用项、通配符与原文回退', acceptsGzip('br, gzip;q=0.5') && !acceptsGzip('gzip;q=0, *;q=1'));
  const head = await wire(entry, 'br', 'HEAD');
  const unchanged = await wire(entry, 'gzip', 'GET', { 'If-None-Match': first.headers.etag });
  const refused = await wire(entry, '*;q=0');
  check('HEAD 长度、协商缓存和不可接受的编码', head.status === 200 &&
    head.headers['content-encoding'] === 'br' && Number(head.headers['content-length']) === br.length &&
    !head.body.length && unchanged.status === 304 && unchanged.headers.vary === 'Accept-Encoding' &&
    !unchanged.body.length && refused.status === 406);

  // 只改临时目录中的样本，覆盖旧副本、半截文件、原文更新、丢失副本与解压超限。
  const sample = join(dir, 'bundle.js');
  const a = Buffer.from('河'.repeat(1024));
  const b = Buffer.from('江'.repeat(1024));
  const encode = async (accept = 'br, gzip') => encodeStaticFile(sample, await stat(sample), accept, true);
  await writeFile(sample, a);
  await writeFile(sample + '.br', 'broken');
  await writeFile(sample + '.gz', gzipSync(b));
  const fallback = await encode();
  assert.equal(fallback.encoding, 'gzip');
  assert.ok(gunzipSync(fallback.payload).equals(a));
  await writeFile(sample + '.br', brotliCompressSync(Buffer.concat([b, b])));
  assert.ok((await encode('br')).payload.equals(a));
  await writeFile(sample + '.br', brotliCompressSync(a));
  assert.equal((await encode()).encoding, 'br');
  await writeFile(sample, Buffer.concat([b, b]));
  const changed = await encode();
  assert.equal(changed.encoding, 'gzip');
  assert.ok(gunzipSync(changed.payload).equals(Buffer.concat([b, b])));
  const bare = join(dir, 'bare.js');
  await writeFile(bare, a);
  assert.ok((await encodeStaticFile(bare, await stat(bare), 'br', true)).payload.equals(a));
  check('损坏或过期的预压缩文件不会替换当前脚本', true);
}
