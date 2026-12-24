// Run on a local production build. No concurrent browser workloads when measuring frame time.
// --smoke for a short diagnosis, --soak for a 30-minute weather-change/resource test.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { artifacts, withSnowScene, settle } from './lib/snowScene.mjs';
import { SNOW_TIERS } from '../src/engine/weather/Snowfall.js';
const smoke = process.argv.includes('--smoke');
const soak = process.argv.includes('--soak');
const requested = process.argv.find((a) => a.startsWith('--tier='))?.split('=')[1];
const tiers = requested ? [requested] : soak ? ['balanced'] : ['mobile', 'balanced', 'high'];
const samples = smoke ? 1 : 3;
const duration = smoke ? 6500 : 60000;
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const report = { smoke, soak, results: {}, errors: [] };
const save = async () => {
  if (artifacts) await writeFile(join(artifacts, 'snow-performance.json'), JSON.stringify(report, null, 2));
};

async function setWeather(page, id) {
  return page.evaluate((id) => {
    const w = M.worldClock.getWeather();
    if (w.id !== 'clear') M.setWeather('clear', { immediate: true, clearSnow: true, elapsedSec: 8, lock: true });
    M.setWeather(id, { immediate: true, elapsedSec: 420, lock: true, deg: 75 });
  }, id);
}

// A repeatable, smooth night approach from the apartment lights along the bank toward
// Wenhui Bridge. Each pass begins at the same location and travels the same distance.
async function trace(page, ms, move = true) {
  return page.evaluate(
    async ({ ms, move }) => {
      const s = M.snowSystem.stats,
        engine = M.engine,
        renderer = engine.renderer;
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      const pct = (arr, q) => +arr.sort((a, b) => a - b)[Math.floor(arr.length * q)].toFixed(2);
      const calls = [],
        tri = [],
        times = [],
        snowDraws = [],
        dpr = [],
        shapes = new Set(),
        levels = new Set(),
        tiers = new Set();
      const spikes = [];
      let peak = 0,
        ticks = 0,
        missing = 0,
        maxWork = 0,
        firstReady = null;
      const mesh = M.worldClock.rainMesh.getObjectByName('LiuzhouSnowfall');
      const before = mesh?.onBeforeRender;
      if (mesh) mesh.onBeforeRender = () => ticks++;
      let last = await frame(),
        start = last;
      ticks = 0;
      do {
        const t = await frame();
        const p = (t - start) / ms;
        if (move) window.snowCamera(p);
        if (t - last > 38 && spikes.length < 12)
          spikes.push({
            t: Math.round(t - start),
            ms: Math.round(t - last),
            ready: s.ready,
            flakes: s.flakes,
            slice: s.shelter.sliceMs,
            programs: renderer.info.programs?.length,
            draws: engine._lastFrameCalls,
          });
        times.push(t - last);
        calls.push(engine._lastFrameCalls);
        tri.push(engine._lastFrameTriangles);
        dpr.push(renderer.getPixelRatio());
        shapes.add(renderer.domElement.width + 'x' + renderer.domElement.height);
        tiers.add(M.perfManager.getTier());
        levels.add(s.adaptive);
        if (s.active && !s.ready) missing++;
        if (s.ready && firstReady === null) firstReady = Math.round(t - start);
        maxWork = Math.max(maxWork, s.shelter.sliceMs);
        peak = Math.max(peak, s.flakes);
        snowDraws.push(ticks);
        ticks = 0;
        last = t;
      } while (last - start < ms);
      if (mesh) mesh.onBeforeRender = before;
      const stats = M.getRenderStats();
      return {
        spikes,
        ms: Math.round(last - start),
        frames: times.length,
        fps: +((times.length * 1000) / (last - start)).toFixed(1),
        p50: pct(times, 0.5),
        p95: pct(times, 0.95),
        p99: pct(times, 0.99),
        max: Math.max(...times),
        medianCalls: pct(calls, 0.5),
        triangles: pct(tri, 0.5),
        peak,
        firstReady,
        missing,
        maxWork: +maxWork.toFixed(2),
        draws: [Math.min(...snowDraws), Math.max(...snowDraws)],
        dpr: [Math.min(...dpr), Math.max(...dpr)],
        shapes: [...shapes],
        tiers: [...tiers],
        levels: [...levels],
        textures: stats.textures,
        geometries: stats.geometries,
        programs: renderer.info.programs?.length,
        snowPrograms: renderer.info.programs.filter((p) => p.name === 'LiuzhouSnowShader').map((p) => p.id),
        memory: performance.memory?.usedJSHeapSize,
        errors: renderer.getContext().getError(),
      };
    },
    { ms, move }
  );
}

async function endurance(page, r) {
  const ids = ['light_snow', 'heavy_snow', 'snowstorm', 'cloudy', 'light_rain', 'clear'];
  r.cycles = [];
  const start = performance.now();
  while (performance.now() - start < (smoke ? 16000 : 1800000)) {
    const snapshots = [];
    for (const id of ids) {
      await page.evaluate(
        (id) => M.setWeather(id, { lock: true, elapsedSec: id === 'clear' ? 800 : id === 'cloudy' ? 63 : 0 }),
        id
      );
      if (id === 'heavy_snow')
        await page.evaluate(() => M.setWeather('heavy_snow', { elapsedSec: 195, lock: true }));
      const m = await trace(page, smoke ? 1100 : 10000, false);
      assert.equal(m.errors, 0);
      snapshots.push({ id, ...m });
    }
    const clear = snapshots.at(-1);
    assert.equal(clear.snowPrograms.length, 1);
    if (r.cycles.length) assert.deepEqual(clear.snowPrograms, r.cycles[0].at(-1).snowPrograms);
    r.cycles.push(snapshots);
    console.log(
      'cycle',
      r.cycles.length,
      's',
      Math.round((performance.now() - start) / 1000),
      'dry resources',
      clear.geometries,
      clear.textures,
      clear.programs
    );
    await save();
    assert.equal(clear.peak, 0);
    assert.equal(
      await page.evaluate(() => M.worldClock.rainMesh.getObjectByName('LiuzhouSnowfall') === undefined),
      true
    );
  }
  if (!smoke) {
    const dry = r.cycles.map((c) => c.at(-1));
    for (const key of ['textures', 'geometries', 'programs']) {
      const first = median(dry.slice(3, 9).map((c) => c[key])),
        last = median(dry.slice(-6).map((c) => c[key]));
      console.log('post-warm vs end', key, first, last);
      assert.ok(last <= first + Math.max(4, first * 0.01));
    }
  }
}

await withSnowScene(async (load, errors) => {
  report.errors = errors;
  const failures = [];
  for (const tier of tiers) {
    assert.ok(SNOW_TIERS[tier]);
    const page =
      tier === 'mobile'
        ? await load(tier, 844, 390, { hasTouch: true, isMobile: true, deviceScaleFactor: 3 })
        : await load(tier, 1366, 800);
    const r = (report.results[tier] = { data: [] });
    try {
      await page.evaluate(() => {
        M.perfManager.setAutoDowngradeEnabled(false);
        M.setTimeHours(20.75);
        M.worldClock.setTimePaused(true);
        window.snowCamera = (p) => {
          const q = 0.5 - 0.5 * Math.cos(Math.PI * 2 * p);
          M.engine.camera.position.set(-56 + 114 * q, 1.3 + 18 * q, 381 + 58 * q);
          M.engine.controls.target.set(-18 + 142 * q, 1.15 + 7 * q, 379 + 158 * q);
        };
        snowCamera(0);
      });
      await page.waitForTimeout(3500);
      if (soak) {
        await endurance(page, r);
        continue;
      }
      r.before = await trace(page, 1300, false);
      await setWeather(page, 'snowstorm');
      r.initial = await trace(page, 3000, false);
      await settle(page);
      console.log(tier, 'first peak', r.initial.max, 'ready', r.initial.firstReady, 'ms');
      if (process.argv.includes('--initial')) {
        console.log('spikes', r.initial.spikes);
        continue;
      }
      await trace(page, smoke ? 2400 : 12000);
      async function run(id, round, ms) {
        await setWeather(page, id);
        await page.waitForTimeout(1500);
        if (id.includes('snow')) await settle(page);
        const m = await trace(page, ms);
        console.log(
          tier,
          round,
          id,
          m.fps,
          'fps p95',
          m.p95,
          'p99',
          m.p99,
          'calls',
          m.medianCalls,
          'snow',
          m.draws,
          m.peak,
          'px',
          m.shapes
        );
        r.data.push({ id, round, ...m });
        await save();
        assert.deepEqual(m.tiers, [tier]);
        assert.deepEqual(m.shapes, r.before.shapes);
        assert.deepEqual(m.dpr, r.before.dpr);
        assert.equal(m.errors, 0);
        assert.ok(m.peak <= SNOW_TIERS[tier].flakes);
        if (id.includes('snow')) {
          assert.ok(m.draws[1] > 0 && m.draws[1] <= 2);
          assert.equal(m.missing, 0);
        } else assert.equal(m.draws[1], 0);
        return m;
      }
      await run('heavy_rain', 0, smoke ? 2000 : 12000);
      await run('heavy_snow', 0, smoke ? 3000 : 12000);
      const deltas = [];
      for (let i = 1; i <= samples; i++) {
        const pair = {};
        for (const id of i % 2 ? ['clear', 'snowstorm'] : ['snowstorm', 'clear'])
          pair[id] = await run(id, i, duration);
        deltas.push(+(pair.snowstorm.p95 - pair.clear.p95).toFixed(2));
      }
      r.medianDelta = median(deltas);
      r.worstDelta = Math.max(...deltas);
      console.log(tier, 'p95 deltas', deltas, 'ms');
      if (r.medianDelta > 2) failures.push(tier + ' P95 +' + r.medianDelta + 'ms');
      await setWeather(page, 'clear');
      await page.waitForTimeout(1600);
      r.dry = await trace(page, 1000, false);
      assert.equal(r.dry.peak, 0);
      assert.equal(r.dry.draws[1], 0);
      assert.deepEqual(r.before.snowPrograms, []);
      assert.equal(r.initial.snowPrograms.length, 1);
      for (const sample of [...r.data, r.dry]) assert.deepEqual(sample.snowPrograms, r.initial.snowPrograms);
    } finally {
      await save();
      await page.close();
    }
  }
  assert.deepEqual(errors, []);
  if (!smoke) assert.deepEqual(failures, []);
});
