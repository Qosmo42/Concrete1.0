// Use --baked after `npm run bake:chunks` to include the optional binary tile loaders.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { artifacts, withSnowScene, settle } from './lib/snowScene.mjs';

const paths = ['worker', 'main', ...(process.argv.includes('--baked') ? ['baked'] : [])];
await withSnowScene(async (load, errors) => {
  const report = { results: {}, errors };
  for (const mode of paths) {
    const p = await load('balanced', 1280, 720, { baked: mode === 'baked', mainThread: mode === 'main' });
    const result = (report.results[mode] = { samples: [] });
    try {
      result.kind = await p.evaluate(() => {
        const roads = M.engine.layers.get('RoadNetworkLayer').userData;
        const buildings = M.engine.layers.get('ProceduralBuildingsLayer').userData;
        const chunks = M.streetStreamer.getObjectByName('StreamedStreetChunks');
        const stats = (window.streamedSnow = { added: 0, removed: 0, shops: [] });
        chunks.addEventListener('childremoved', () => stats.removed++);
        chunks.addEventListener('childadded', ({ child }) => {
          stats.added++;
          const shop = child.getObjectByName('ShopBasePlinth');
          if (!shop) return;
          const c = shop.getWorldPosition(M.engine.camera.position.clone());
          const inRange = c.distanceTo(M.engine.camera.position) < 40;
          stats.shops.push({
            x: c.x,
            z: c.z,
            inRange,
            ready: M.snowSystem.stats.ready,
            blocked: M.snowSystem.blocked(c.x, c.y + 1.6, c.z),
          });
        });
        M.setWeather('snowstorm', { immediate: true, elapsedSec: 400, lock: true });
        return {
          bakedBuildings: !!buildings.isBakedStreaming,
          bakedRoads: !!roads.isBakedStreaming,
          worker: !!buildings.builtInWorker,
        };
      });
      console.log(mode, result.kind);
      assert.equal(result.kind.bakedBuildings, mode === 'baked');
      assert.equal(result.kind.bakedRoads, mode === 'baked');
      assert.equal(result.kind.worker, mode === 'worker');

      for (const [label, pos, target] of [
        ['bayview', [-60, 4, 381], [-48, 3, 377]],
        ['yaobu', [1080, 25, -282], [1130, 20, -337]],
        ['shop', [-199, -0.4, 462], [-199, -0.5, 456]],
        ['bayview-return', [-60, 4, 381], [-48, 3, 377]],
      ]) {
        await p.evaluate(
          async ([pos, target]) => {
            await M.ensureWorldHydrated({ x: pos[0], z: pos[2], radius: 245 });
            M.setCamera(pos, target);
          },
          [pos, target]
        );
        await p.waitForFunction(() => M.streetStreamer.userData.stats.activeChunkCount >= 9, null, {
          timeout: 30000,
        });
        await p.waitForTimeout(850);
        await settle(p);
        const sample = await p.evaluate((label) => {
          const s = M.snowSystem,
            c = M.engine.camera.position;
          const shelter = s.stats.shelter;
          let covered = 0,
            protectedMaterials = 0,
            missingMaterials = [];
          for (let x = -80; x <= 80; x += 2)
            for (let z = -80; z <= 80; z += 2) {
              if (s.heightAt(c.x + x, c.z + z) > 4) covered++;
            }
          M.streetStreamer.traverse((n) => {
            if (!n.isMesh || !/Roadside.*Crowns|Streetscape_PavilionRoof|Anime_BusShelterFrames/.test(n.name))
              return;
            if (n.material.customProgramCacheKey().includes('_lz_winter_')) protectedMaterials++;
            else missingMaterials.push(n.name);
          });
          const probes = [
            s.blocked(-56, 55.5, 351),
            s.blocked(-71.47, -0.52, 386.28),
            s.blocked(-199, -0.4, 462),
            s.blocked(-199, 3, 462),
          ];
          return {
            label,
            covered,
            protectedMaterials,
            missingMaterials,
            probes,
            roofs: shelter.roofBytes,
            missing: shelter.missing,
            loaded: M.streetStreamer.userData.stats.activeChunkCount,
            events: window.streamedSnow,
            draws: s.stats.draws,
          };
        }, label);
        console.log(
          mode,
          label,
          sample.covered,
          sample.roofs,
          sample.missing,
          sample.protectedMaterials,
          sample.events.added
        );
        result.samples.push(sample);
        if (artifacts) await p.screenshot({ path: join(artifacts, mode + '-' + label + '.png') });
        assert.deepEqual(sample.missingMaterials, []);
        assert.ok(sample.roofs > 0 && sample.covered > 0 && sample.draws === 1);
        assert.equal(sample.missing, 0);
        if (label.startsWith('bayview')) assert.deepEqual(sample.probes.slice(0, 2), [true, true]);
        if (label === 'shop') assert.deepEqual(sample.probes.slice(2), [true, false]);
      }
      const [first, , , last] = result.samples;
      assert.ok(last.events.added >= 18 && last.events.removed >= 18);
      assert.ok(last.events.shops.some((s) => s.inRange));
      assert.ok(last.events.shops.every((s) => !s.inRange || !s.ready || s.blocked));
      assert.equal(last.roofs, first.roofs);
      assert.ok(last.protectedMaterials > 0);
      assert.ok(Math.abs(first.covered - last.covered) < 10);
    } finally {
      await p.close();
      if (artifacts) await writeFile(join(artifacts, 'map.json'), JSON.stringify(report, null, 2));
    }
  }
  const reference = report.results.worker.samples;
  for (const { samples } of Object.values(report.results)) {
    samples.forEach((sample, i) => {
      assert.equal(sample.roofs, reference[i].roofs);
      assert.ok(Math.abs(sample.covered - reference[i].covered) < 10);
    });
  }
  assert.deepEqual(errors, []);
  console.log('[PASS] 真实街区往返、遮挡首帧、建筑加载路径与缓存重建');
});
