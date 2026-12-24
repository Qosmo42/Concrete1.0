import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createCityDownload, readCityGeometry } from '../../src/engine/CityGeometrySource.js';

export async function checkGeometrySource() {
  const requests = [];
  const fetchSample = async (url, opts) => {
    requests.push({ url, opts });
    return new Response('{}');
  };
  const download = createCityDownload('/test.json', fetchSample);
  download.begin({ saveData: true });
  download.begin({ effectiveType: '2g' });
  assert.equal(requests.length, 0);
  download.begin();
  download.begin();
  assert.equal(requests.length, 1);
  download.cancel();
  assert.ok(requests[0].opts.signal.aborted);
  download.begin();
  const fresh = await download.take();
  assert.ok(fresh.ok && !requests[1].opts.signal.aborted);
  assert.equal(requests.length, 2);
  for (const error of [new Error('离线'), new Response(null, { status: 503 })]) {
    let sent = 0;
    const retry = createCityDownload('/test.json', async () => {
      if (++sent > 1) return new Response('{}');
      if (error instanceof Error) throw error;
      return error;
    });
    retry.begin();
    assert.ok((await retry.take()).ok);
    assert.equal(sent, 2);
  }

  const raw = await readFile(new URL('../../public/data/geometry.json', import.meta.url));
  const reference = JSON.parse(raw);
  const chunks = new ReadableStream({
    start(controller) {
      for (let i = 0; i < raw.length; i += 19313) controller.enqueue(raw.subarray(i, i + 19313));
      controller.close();
    },
  });
  const map = await readCityGeometry(new Response(chunks));
  await map.complete;
  assert.deepEqual(map.data, reference);
  assert.equal(chunks.locked, false);

  // 停在楼栋字段开头。道路必须先能用于构建，中文名称跨字节、关键字跨请求块均不影响结果。
  const sample = { waterY: -5, terrain: {}, waters: [], parks: [], roads: [{ name: '光明路' }], buildings: [{ name: '住宅' }], anchors: [] };
  const encoded = JSON.stringify(sample);
  const cut = encoded.indexOf('"buildings":[') + '"buildings":['.length;
  const rawHead = Buffer.from(encoded.slice(0, cut));
  const tail = Buffer.from(encoded.slice(cut));
  let connection;
  const partial = new ReadableStream({
    start(controller) {
      connection = controller;
      for (const byte of rawHead) controller.enqueue(Uint8Array.of(byte));
    },
  });
  let timer;
  let first;
  try {
    first = await Promise.race([
      readCityGeometry(new Response(partial)),
      new Promise((_, reject) => { timer = setTimeout(() => reject(Error('路网被楼栋阻塞')), 2500); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
  const { roads } = first.data;
  assert.deepEqual(roads, sample.roads);
  assert.equal(first.data.buildings, undefined);
  for (const byte of tail) connection.enqueue(Uint8Array.of(byte));
  connection.close();
  await first.complete;
  assert.equal(first.data.roads, roads);
  assert.deepEqual(first.data, sample);

  for (const encoding of [
    JSON.stringify(sample, null, 2),
    JSON.stringify({ terrain: {}, parks: [], roads: [], waters: [], buildings: [], waterY: -3 }),
    JSON.stringify({ buildings: [], ...sample }),
    JSON.stringify({ nested: { road: 1, buildings: [] }, ...sample }),
  ]) {
    const source = await readCityGeometry(new Response(encoding));
    await source.complete;
    assert.deepEqual(source.data, JSON.parse(encoding));
  }
  const whole = await readCityGeometry(new Response(JSON.stringify(sample)), true);
  assert.deepEqual(whole.data, sample);
  const unsupported = await readCityGeometry({ json: async () => sample });
  assert.deepEqual(unsupported.data, sample);
  let lost;
  const broken = new ReadableStream({
    start(controller) { lost = controller; controller.enqueue(rawHead); },
  });
  const received = await readCityGeometry(new Response(broken));
  assert.ok(received.data.roads.length && !received.data.buildings);
  lost.error(new Error('地图下载意外中断'));
  await assert.rejects(received.complete, /地图下载意外中断/);
  assert.equal(broken.locked, false);
  const duplicate = await readCityGeometry(new Response(encoded.slice(0, -1) + ',"roads":[]}'));
  await assert.rejects(duplicate.complete, /重复/);
  const truncated = await readCityGeometry(new Response(rawHead));
  await assert.rejects(truncated.complete, SyntaxError);
  await assert.rejects(readCityGeometry(new Response('{"roads":[')), SyntaxError);
}
