// Real-time weather maths + protocol tests. All users and SQLite files are temporary.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSnowfall } from '../src/engine/weather/Snowfall.js';
import { createSnowShelter } from '../src/engine/weather/SnowShelter.js';
import { createSnowSurfaces } from '../src/engine/weather/SnowSurfaces.js';
import { WebSocket } from 'ws';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteStore } from '../server/SqliteStore.mjs';
import { createMultiplayerServer } from '../server/MultiplayerServer.mjs';
import { setTimeout as delay } from 'node:timers/promises';
import { withLocalServer } from './lib/localFixture.mjs';
import { createWorldClockAndWeather } from '../src/engine/WorldClockAndWeather.js';
import { createWeatherDirector, parseWeatherRequest, pickWeather } from '../server/WeatherDirector.mjs';
import {
  WEATHER_ORDER,
  NATURAL_WEATHER,
  beginWeather,
  sampleWeather,
  isSnow,
  isWeatherLine,
} from '../src/engine/weather/WeatherTimeline.js';

const start = 1787000000000;
function timeline() {
  assert.equal(WEATHER_ORDER.length, 9);
  assert.equal(NATURAL_WEATHER.length, 6);
  let line = beginWeather(null, 'clear', start);
  for (const id of WEATHER_ORDER) {
    for (const next of WEATHER_ORDER) {
      const previous = beginWeather(line, id, start + 1000);
      const switchMs = start + 225000;
      const before = sampleWeather(previous, switchMs);
      const switched = beginWeather(previous, next, switchMs);
      assert.ok(isWeatherLine(switched));
      const after = sampleWeather(switched, switchMs);
      assert.deepEqual(after.snowCover, before.snowCover);
      assert.equal(after.snowIntensity, before.snowIntensity);
      assert.equal(after.rainIntensity, before.rainIntensity);
      assert.equal(after.thawWetness, before.thawWetness);
      const final = sampleWeather(switched, switchMs + 900000);
      if (isSnow(next)) {
        assert.equal(final.rainIntensity, 0);
        assert.equal(final.wetness, 0);
        assert.ok(final.snowCover.every((n) => n > 0 && n < 1));
      } else assert.equal(final.active, false);
    }
  }
  const heavy = beginWeather(line, 'heavy_snow', start);
  const early = sampleWeather(heavy, start + 14000).snowCover;
  assert.equal(early[0], 0);
  assert.ok(early.slice(1).every((x) => x > 0));
  let prev = [0, 0, 0, 0];
  for (let sec = 0; sec < 600; sec++) {
    const now = sampleWeather(heavy, start + sec * 1000);
    now.snowCover.forEach((value, i) => assert.ok(value >= prev[i]));
    prev = now.snowCover;
  }
  const at = start + 600000;
  const melt = beginWeather(heavy, 'clear', at);
  const puddles = sampleWeather(melt, at + 130000);
  assert.equal(puddles.snowCover[0], 0);
  assert.ok(puddles.thawWetness > 0 && puddles.snowCover.slice(1).every((x) => x > 0));
  const night = beginWeather(heavy, 'clear', at, { night: true });
  const rain = beginWeather(heavy, 'light_rain', at);
  assert.ok(sampleWeather(night, at + 130000).residue > puddles.residue);
  assert.ok(sampleWeather(rain, at + 130000).residue < puddles.residue);
  const quick = beginWeather(heavy, 'cloudy', at, { clearSnow: true });
  assert.equal(sampleWeather(quick, at + 6000).active, false);
  for (let speed = 0; speed <= 8; speed += 0.25) {
    const storm = beginWeather(heavy, 'snowstorm', at, { deg: 270, speed });
    for (let i = 0; i < 300; i++) {
      const w = sampleWeather(storm, at + i * 390);
      assert.ok(w.windSpeed <= 8.000001);
      assert.ok(Number.isFinite(w.driftX + w.waveZ));
    }
  }
  const clock = createWorldClockAndWeather();
  let now = at;
  const sync = (weatherLine, stamp = now, lock = true) =>
    clock.syncFromServer({
      weatherId: weatherLine.id,
      weatherLine,
      weatherLocked: lock,
      serverTimeMs: stamp,
      getServerNowMs: () => now,
      timePaused: true,
    });
  sync(heavy);
  assert.deepEqual(clock.getWeather().snowCover, prev);
  sync(melt);
  now += 130000;
  clock.update(0.001);
  sync(heavy);
  sync(melt, at - 10, false);
  assert.equal(clock.getWeather().id, 'clear');
  assert.equal(clock.isWeatherLocked(), true);
  assert.deepEqual(clock.getWeather().snowCover, puddles.snowCover);
  assert.equal(clock.getWeather().gripMultiplier, 1);
  now += 900000;
  clock.update(0.1);
  assert.equal(clock.getConditions().active, false);
  clock.dispose();
  console.log('[PASS] 九态 81 种切换、风场、连续积融、旧版本、暂停与后台恢复');
}

function scheduling() {
  const writes = [];
  const d = createWeatherDirector({ now: start, save: (s) => writes.push(structuredClone(s)) });
  const spec = { weatherId: 'heavy_snow', weatherDurationMin: 8, windDeg: 114, windSpeed: 1.75 };
  d.apply(spec, start);
  const first = d.snapshot();
  assert.equal(first.weatherEndsAtMs, start + 480000);
  assert.ok(!d.apply(spec, start + 90000));
  assert.ok(!d.apply({ timeHours: 17 }, start + 100000));
  assert.equal(writes.length, 1);
  assert.deepEqual(d.snapshot(), first);
  const r = createWeatherDirector({ now: start + 120000 });
  assert.ok(r.restore(writes.at(-1)));
  assert.deepEqual(r.snapshot(), first);
  assert.ok(r.advance(start + 480003));
  assert.equal(r.snapshot().weatherId, 'cloudy');
  assert.equal(r.snapshot().weatherLine.at, start + 480000);
  assert.ok(sampleWeather(r.snapshot().weatherLine, start + 486000).residue > 0.5);
  assert.ok(r.consumeChange() && !r.consumeChange());
  const late = createWeatherDirector({ now: start + 500000 });
  late.restore(writes.at(-1));
  assert.deepEqual(late.snapshot(), r.snapshot());
  d.apply({ weatherLocked: true }, start + 150000);
  assert.ok(!d.advance(start + 1e10));
  assert.equal(d.snapshot().weatherLine.at, start);
  assert.equal(d.snapshot().weatherDurationMin, null);
  d.apply({ snowEnabled: false }, start + 1e10);
  assert.equal(d.snapshot().weatherId, 'cloudy');
  assert.equal(d.snapshot().weatherLocked, false);
  assert.equal(sampleWeather(d.snapshot().weatherLine, start + 1e10 + 6000).active, false);
  assert.throws(() => d.apply(spec, start + 1e10 + 7000));
  for (const invalid of [
    { weatherId: 'foo' },
    { weatherId: '__proto__' },
    { weatherLocked: 'false' },
    { windDeg: 360 },
    { windSpeed: Infinity },
    { windSpeed: -1 },
    { windSpeed: '3' },
    { weatherDurationMin: 0.5 },
    { weatherDurationMin: 121 },
    { snowAction: 'unknown' },
    { snowAction: 'stop', weatherId: 'clear' },
    { weatherLocked: true, weatherDurationMin: 5 },
  ])
    assert.throws(() => parseWeatherRequest(invalid, first));
  const choices = new Set();
  let id = 'clear';
  for (let seq = 1; seq <= 500; seq++) {
    assert.ok(!isSnow(pickWeather('clear', seq)));
    id = pickWeather(id, seq, true);
    choices.add(id);
  }
  assert.ok(['snowstorm', 'light_snow', 'heavy_snow', 'cloudy', 'clear'].every((k) => choices.has(k)));
  console.log('[PASS] 限时到期、锁定、自动轮换、重复指令、停服跨段恢复和总开关');
}

function streetStreaming() {
  const layer = new THREE.Group(),
    chunks = new THREE.Group(),
    roads = new THREE.Group();
  chunks.name = 'StreamedStreetChunks';
  layer.add(chunks);
  const engine = {
    layers: new Map([
      ['StreetChunkStreamer', layer],
      ['RoadNetworkLayer', roads],
    ]),
    scene: new THREE.Scene(),
    materials: { materials: {} },
  };
  const uniforms = { uLzBounds: { value: new THREE.Vector4(0, 0, 0, 0) }, uLzShelter: { value: null } };
  const mapCtx = {
    renderedBuildingsForNightLights: [
      {
        ring: [
          [-11, 2],
          [-4, 2],
          [-4, 10],
          [-11, 10],
        ],
        roofY: 12,
      },
    ],
  };
  const shelter = createSnowShelter({ engine, uniforms, mapCtx });
  const surfaces = createSnowSurfaces(engine, uniforms);
  const camera = new THREE.Vector3();
  const settle = () => {
    for (let i = 0; i < 150; i++) {
      shelter.update(camera, 1 / 60, 2);
      if (shelter.stats.settled) return;
    }
    assert.fail('局部遮挡未就绪');
  };
  const tile = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(5, 0.12, 3), new THREE.MeshToonMaterial());
  mesh.name = 'Streetscape_PavilionRoof';
  mesh.position.set(16, 3, 10);
  mesh.rotation.y = Math.PI / 4;
  const overhead = mesh.clone();
  overhead.name = 'LiunanOverheadVisual';
  overhead.position.set(55, 6, 10);
  tile.add(mesh);
  assert.equal(uniforms.uLzShelter.value, null);
  mapCtx.renderedBuildingsForNightLights.length = 0;
  settle();
  assert.ok(shelter.blocked(-8, 10, 5));
  assert.ok(!shelter.blocked(-8, 12.6, 5));
  assert.ok(!shelter.blocked(16, 1.6, 10));
  surfaces.prepareChunk(tile);
  assert.match(mesh.material.customProgramCacheKey(), /_lz_winter_tile/);
  chunks.add(tile);
  assert.ok(shelter.blocked(16, 1.6, 10), '新棚体首帧就要挡雪');
  settle();
  assert.ok(shelter.blocked(16, 1.6, 10));
  assert.ok(!shelter.blocked(16, 3.5, 10));
  assert.ok(!shelter.blocked(18.4, 1.6, 12.4), '旋转屋檐外不应保留临时矩形');
  camera.x = 30;
  settle();
  assert.ok(shelter.blocked(16, 1.6, 10));
  roads.add(overhead);
  assert.equal(overhead.userData.cpuReleaseMode, 'attrsOnly');
  settle();
  assert.ok(shelter.blocked(55, 4, 10));
  chunks.remove(tile);
  roads.remove(overhead);
  mesh.material.dispose();
  mesh.geometry.dispose();
  assert.equal(surfaces.count(), 0);
  settle();
  assert.ok(!shelter.blocked(16, 1.6, 10) && !shelter.blocked(55, 4, 10));
  shelter.reset();
  assert.equal(uniforms.uLzShelter.value, null);
  shelter.dispose();
  surfaces.dispose();
  console.log('[PASS] 建筑轮廓缓存、流式街区首帧挡雪、旋转檐口、预烘焙路网挂卸与材质释放');
}

async function snowLifetime() {
  const root = new THREE.Group();
  let buffers = 0,
    compiled = 0,
    released = 0,
    resolve;
  const pending = new Promise((done) => {
    resolve = done;
  });
  const field = createSnowfall(
    root,
    {
      uLzBounds: { value: new THREE.Vector4() },
      uLzShelter: { value: null },
    },
    {
      compileForScene() {
        compiled++;
        return pending;
      },
    }
  );
  field.start();
  const shader = field.mesh.material;
  shader.addEventListener('dispose', () => released++);
  for (let i = 0; i < 6; i++) {
    field.start();
    assert.equal(root.children.length, 1);
    assert.equal(field.mesh.material, shader);
    field.mesh.geometry.addEventListener('dispose', () => buffers++);
    field.stop();
    assert.equal(root.children.length, 0);
    assert.equal(field.mesh, null);
  }
  assert.equal(compiled, 1);
  assert.equal(buffers, 6);
  field.dispose();
  assert.equal(released, 0);
  resolve();
  await pending;
  await Promise.resolve();
  assert.equal(released, 1);
  console.log('[PASS] 六次开停复用同一着色器，逐次释放实例缓冲，异步编译结束后可完整销毁');
}

function interruptedWrite() {
  let attempts = 0,
    errors = 0,
    saved;
  const d = createWeatherDirector({
    now: start,
    save: (s) => {
      if (++attempts === 1 || attempts === 3) throw new Error('temporary write failure');
      saved = s;
    },
    onSaveError: () => errors++,
  });
  const until = d.snapshot().weatherEndsAtMs;
  assert.ok(d.advance(until));
  assert.ok(d.consumeChange());
  assert.equal(errors, 1);
  for (let i = 1; i < 30000; i += 100) assert.ok(!d.advance(until + i));
  assert.equal(attempts, 1);
  d.advance(until + 30000);
  assert.deepEqual(saved.line, d.snapshot().weatherLine);
  const previous = d.snapshot();
  assert.throws(() => d.apply({ weatherId: 'snowstorm' }, until + 31000), /temporary write failure/);
  assert.deepEqual(d.snapshot(), previous);
  console.log('[PASS] 临时存储故障限频重试，手动指令失败保留原状态');
}

// Reopen both the service and its SQLite connection. A memory-only roundtrip
// would miss JSON normalization or the director being overwritten at startup.
async function restart() {
  const dataDir = await mkdtemp(join(tmpdir(), 'liuzhou-weather-'));
  async function run(callback) {
    const store = createSqliteStore({ dataDir });
    const server = createServer();
    let mp;
    try {
      mp = createMultiplayerServer({ server, authService: { getStore: () => store } });
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      return callback(mp);
    } finally {
      mp?.close();
      if (server.listening) await new Promise((resolve) => server.close(resolve));
      store.close();
    }
  }
  try {
    const snow = await run((mp) =>
      mp.setAdminWorldEnv({
        weatherId: 'heavy_snow',
        weatherLocked: true,
        windDeg: 33,
        windSpeed: 1.7,
        winterRotation: true,
      })
    );
    const timed = await run((mp) => {
      const env = mp.getWorldEnv();
      assert.deepEqual(env.weatherLine, snow.weatherLine);
      assert.ok(env.weatherLocked && env.winterRotation);
      return mp.setAdminWorldEnv({ weatherId: 'snowstorm', weatherDurationMin: 3 });
    });
    await run((mp) => {
      const env = mp.getWorldEnv();
      assert.deepEqual(env.weatherLine, timed.weatherLine);
      assert.equal(env.weatherEndsAtMs, timed.weatherEndsAtMs);
      assert.equal(env.weatherDurationMin, 3);
      assert.equal(env.weatherLocked, false);
      const thaw = mp.getWorldEnv(env.weatherEndsAtMs + 300);
      assert.equal(thaw.weatherId, 'cloudy');
      assert.ok(sampleWeather(thaw.weatherLine, thaw.serverTimeMs).residue > 0.3);
    });
    console.log('[PASS] 两次重启多人服务和 SQLite，恢复锁定、限时和积雪');
  } finally {
    await rm(dataDir, { recursive: true, force: true });
  }
}

async function socket(url, token) {
  const client = new WebSocket(url.replace(/^http/, 'ws') + '/ws');
  const packets = [];
  client.on('message', (data) => {
    const msg = JSON.parse(data);
    if (['welcome', 'world_env', 'err'].includes(msg.t)) packets.push(msg);
  });
  await once(client, 'open');
  client.send(JSON.stringify({ t: 'hello', token, x: -56, y: -2.18, z: 358.2, yaw: 0 }));
  async function wait(predicate) {
    for (let i = 0; i < 350; i++) {
      const n = packets.findIndex(predicate);
      if (n >= 0) return packets.splice(n, 1)[0];
      await delay(12);
    }
    throw new Error('未收到期望的天气包，已收到 ' + packets.map((p) => p.t + ' ' + (p.code || '')).join(','));
  }
  const welcome = await wait((p) => p.t === 'welcome');
  return { client, wait, env: welcome.worldEnv };
}

async function multiplayer({ url, credential, api, invite, admin }) {
  const auth = await api('/api/admin/auth/login', null, { username: 'qa_flags', password: credential });
  const a = await api('/api/auth/register', null, {
    username: 'snow_city_a',
    password: credential,
    inviteCode: invite,
  });
  const b = await api('/api/auth/register', null, {
    username: 'snow_city_b',
    password: credential,
    inviteCode: invite,
  });
  assert.ok(a.token && b.token && auth.token);
  const path = '/api/admin/world/env';
  const send = (data, actor = auth) => api(path, actor, data, {}, 'PATCH');
  const clients = [];
  try {
    const first = await socket(url, a.token);
    clients.push(first.client);
    const spec = { weatherId: 'snowstorm', weatherLocked: true, windDeg: 76, windSpeed: 4.8 };
    assert.equal((await send(spec, admin)).status, 403);
    first.client.send(JSON.stringify({ t: 'admin_env', ...spec }));
    assert.equal((await first.wait((p) => p.t === 'err')).code, 'forbidden');
    const invalid = await send({ ...spec, windDeg: -1, timePaused: true });
    assert.equal(invalid.status, 400);
    const untouched = await api(path, auth);
    assert.equal(untouched.worldEnv.weatherLine.rev, first.env.weatherLine.rev);
    assert.equal(untouched.worldEnv.timePaused, first.env.timePaused);
    const started = await send(spec);
    assert.equal(started.status, 200);
    const env = started.worldEnv;
    const broadcast = await first.wait((p) => p.t === 'world_env');
    assert.deepEqual(broadcast.weatherLine, env.weatherLine);
    const second = await socket(url, b.token);
    clients.push(second.client);
    assert.deepEqual(second.env.weatherLine, env.weatherLine);
    const boot = await api('/api/client/bootstrap', b);
    assert.deepEqual(boot.worldEnv.weatherLine, env.weatherLine);
    const ack = await send({ timePaused: true, timeHours: 20 });
    assert.deepEqual(ack.worldEnv.weatherLine, env.weatherLine);
    const stop = await send({ snowAction: 'stop' });
    assert.equal(stop.worldEnv.weatherId, 'cloudy');
    for (const c of [first, second]) {
      const received = await c.wait((p) => p.weatherId === 'cloudy');
      assert.deepEqual(received.weatherLine, stop.worldEnv.weatherLine);
    }
    const clear = await send({ snowAction: 'clear' });
    assert.equal(clear.status, 200);
    assert.equal(sampleWeather(clear.worldEnv.weatherLine, Date.now() + 8000).active, false);
    await send({ snowEnabled: false });
    assert.equal((await send(spec)).status, 400);
    const final = await send({ weatherId: 'light_rain', weatherLocked: true });
    assert.equal(final.worldEnv.weatherId, 'light_rain');
    console.log('[PASS] 隔离 HTTP 与两个 WS 客户端、迟加入、越权拒绝、广播、调时间和回退');
  } finally {
    for (const c of clients) c.close();
  }
}
timeline();
streetStreaming();
await snowLifetime();
scheduling();
interruptedWrite();
await restart();
await withLocalServer(multiplayer, { withOps: true });
