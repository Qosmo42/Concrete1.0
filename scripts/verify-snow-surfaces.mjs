// Optional real-render review on a local production build. Use VERIFY_ARTIFACTS for PNGs.
// Sample the visible material programs after drawing. A timeline test alone cannot tell
// whether the shader actually received the four snow amounts or painted a protected mesh.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { artifacts, withSnowScene, settle } from './lib/snowScene.mjs';

const promenade = [
  [-67, 1.5, 376],
  [-22, 1.2, 380],
];
const bridge = [
  [24, 22, 420],
  [195, 8, 612],
];
const tower = [
  [1084, 24, -280],
  [1138, 20, -345],
];
const lamp = [
  [-50, -0.35, 381],
  [-46, 0.55, 373],
];
const shots = [
  ['before', promenade, 11, 'clear', 0],
  ['first', promenade, 11, 'heavy_snow', 18],
  ['begin', promenade, 11, 'heavy_snow', 60],
  ['settled', promenade, 11, 'heavy_snow', 360],
  ['thaw', promenade, 11, 'heavy_snow', 360, 115],
  ['dry', promenade, 11, 'heavy_snow', 360, 560],
  ['light', promenade, 11, 'light_snow', 360],
  ['wind', promenade, 11, 'snowstorm', 360],
  ['lamp', lamp, 20.8, 'heavy_snow', 360],
  ['bridge-day', bridge, 11.6, 'heavy_snow', 360],
  ['bridge-sunset', bridge, 17.3, 'heavy_snow', 360],
  ['bridge-night', bridge, 20.3, 'heavy_snow', 360],
  ['tower-dry', tower, 12.5, 'clear', 0],
  ['tower', tower, 12.5, 'heavy_snow', 360],
  [
    'yaobu',
    [
      [1058, 22, -401],
      [1128, 15, -332],
    ],
    16.9,
    'heavy_snow',
    360,
  ],
  [
    'avenue',
    [
      [1010, 11, -484],
      [1127, 9, -348],
    ],
    10.8,
    'heavy_snow',
    360,
  ],
  [
    'riverbank',
    [
      [-248, 8.5, 428],
      [-110, 12, 565],
    ],
    11.8,
    'heavy_snow',
    360,
  ],
  [
    'park',
    [
      [-297, 35, 1301],
      [-232, 3, 1172],
    ],
    11.2,
    'heavy_snow',
    360,
  ],
  [
    'summit',
    [
      [-284, 184, 1428],
      [-453, 25, 420],
    ],
    16.7,
    'light_snow',
    360,
  ],
  [
    'baisha',
    [
      [490, 25, -3712],
      [526, 25, -3853],
    ],
    13.8,
    'heavy_snow',
    360,
  ],
];

await withSnowScene(async (load, errors) => {
  const tier = process.argv.find((arg) => arg.startsWith('--tier='))?.split('=')[1] || 'high';
  assert.ok(['mobile', 'balanced', 'high'].includes(tier));
  const page =
    tier === 'mobile'
      ? await load(tier, 844, 390, { hasTouch: true, isMobile: true, deviceScaleFactor: 3 })
      : await load(tier, 1440, 810);
  const report = { tier, shots: {}, errors };
  const summary = report.shots;
  const save = async () => {
    if (artifacts) await writeFile(join(artifacts, 'surfaces.json'), JSON.stringify(report, null, 2));
  };
  await page.evaluate(() => M.perfManager.setAutoDowngradeEnabled(false));
  for (const [name, [pos, target], hour, weather, elapsedSec, thaw] of shots) {
    const active = await page.evaluate(
      async ({ pos, target, hour, weather, elapsedSec, thaw }) => {
        await M.ensureWorldHydrated({ x: pos[0], z: pos[2], radius: 290 });
        M.setCamera(pos, target);
        M.setTimeHours(hour);
        M.worldClock.setTimePaused(true);
        const base = { immediate: true, lock: true };
        M.setWeather('clear', { ...base, clearSnow: true, elapsedSec: 8 });
        M.setWeather(weather, { ...base, elapsedSec, deg: 75 });
        if (thaw) M.setWeather('clear', { ...base, elapsedSec: thaw });
        return M.worldClock.getConditions().active;
      },
      { pos, target, hour, weather, elapsedSec, thaw }
    );
    await page.waitForTimeout(1050);
    if (active) await settle(page);
    await page.waitForTimeout(500);
    const s = (summary[name] = await page.evaluate(async () => {
      const { renderer } = M.engine,
        gl = renderer.getContext();
      const visible = {},
        protectedMeshes = [],
        mismatches = [];
      const materials = new Set(),
        programs = new Set();
      const protectedSet =
        /RoadMarking|ZebraCross|Crosswalk|ShopTerrazzoFloor|Apt1802_|RiverWater|WaterSurface|TrafficSignal|StationCanopyGlass|SkyMonorailLivery|SkyMonorailBody|SkyMonorailInterior/;
      // A precompiled program can have no current draw at all. Only inspect programs
      // that were just submitted to the GPU in the active view on this frame.
      const original = renderer.renderBufferDirect;
      try {
        renderer.renderBufferDirect = function (camera, scene, g, mat, node, group) {
          const result = original.call(this, camera, scene, g, mat, node, group);
          if (camera !== M.engine.camera || !node?.isMesh) return result;
          const profile = mat.customProgramCacheKey().split('_lz_winter_')[1];
          if (protectedSet.test(node.name) || protectedSet.test(mat.name)) {
            if (profile) mismatches.push([node.name, profile]);
            else protectedMeshes.push(node.name);
          }
          if (!profile || materials.has(mat)) return result;
          materials.add(mat);
          const program = gl.getParameter(gl.CURRENT_PROGRAM);
          if (!program || programs.has(program)) return result;
          programs.add(program);
          const slot = gl.getUniformLocation(program, 'uLzCover');
          if (!slot) return result;
          (visible[profile] ??= []).push(node.name || mat.name || mat.id);
          const values = Array.from(gl.getUniform(program, slot));
          const current = M.worldClock.getWeather().snowCover;
          if (values.some((v, i) => Math.abs(v - current[i]) > 0.01))
            mismatches.push([node.name, values, current.slice()]);
          return result;
        };
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      } finally {
        renderer.renderBufferDirect = original;
      }
      const w = M.worldClock.getWeather();
      const { flakes, lamps, draws, materials: patched, shelter } = M.snowSystem.stats;
      return {
        cam: M.engine.camera.position.toArray(),
        tier: M.perfManager.getTier(),
        weather: w,
        flakes,
        lamps,
        draws,
        patched,
        missing: shelter.missing,
        visible,
        mismatches,
        protectedCount: protectedMeshes.length,
        petals: M.worldClock.getConditions().petalScale,
        gl: gl.getError(),
      };
    }));
    console.log(
      name,
      s.flakes,
      'lamps',
      s.lamps,
      'materials',
      s.patched,
      'shelter missing',
      s.missing,
      'mismatch',
      s.mismatches.length
    );
    if (artifacts) await page.screenshot({ path: join(artifacts, name + '.png') });
    await save();
  }
  const { before, first, begin, settled, thaw, dry, light, wind } = summary;
  assert.equal(before.flakes + dry.flakes + thaw.flakes, 0);
  assert.ok(light.flakes > 0 && light.flakes < settled.flakes && settled.flakes < wind.flakes);
  const cover = (s) => s.weather.snowCover;
  assert.equal(cover(first)[0], 0);
  for (const i of [0, 1, 2, 3]) {
    assert.ok(cover(first)[i] < cover(begin)[i] && cover(begin)[i] < cover(settled)[i]);
    assert.ok(cover(settled)[i] > cover(thaw)[i]);
    assert.equal(cover(dry)[i], 0);
  }
  assert.ok(thaw.weather.thawWetness > 0 && cover(thaw)[0] < 0.01 && cover(thaw)[1] > 0.2);
  assert.equal(dry.petals, 1);
  assert.equal(wind.petals, 0);
  assert.ok(summary.lamp.lamps > 0);
  const profiles = new Set();
  for (const shot of Object.values(summary)) {
    assert.equal(shot.tier, tier);
    assert.equal(shot.gl, 0);
    assert.deepEqual(shot.mismatches, []);
    assert.equal(shot.weather.rainIntensity, 0);
    assert.equal(shot.weather.taxiSurgeMultiplier, 1);
    assert.equal(shot.weather.gripMultiplier, 1);
    if (shot.flakes) for (const profile in shot.visible) profiles.add(profile);
  }
  for (const profile of ['lane', 'path', 'lip', 'ground', 'roof', 'tile', 'leaf'])
    assert.ok(profiles.has(profile), profile);
  assert.ok(settled.protectedCount > 0);
  assert.deepEqual(errors, []);
  console.log('[PASS] 同机位积融、灯下、保护材质、地标和实际着色器参数');
});
