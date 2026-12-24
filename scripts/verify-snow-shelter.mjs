// Separate geometric probes from the actual continuous keyboard passages.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { artifacts, withSnowScene, settle } from './lib/snowScene.mjs';
import { BAYVIEW_SHELTER } from '../src/map/transit/BayviewAccess.js';

await withSnowScene(async (load, errors) => {
  const p = await load();
  const report = { checks: [], frames: [], errors };
  const snap = async (name) => {
    if (artifacts) await p.screenshot({ path: join(artifacts, name + '.png') });
  };
  const check = (label, ok, detail) => {
    report.checks.push({ label, ok, detail });
    console.log(ok ? 'PASS' : 'FAIL', label, JSON.stringify(detail).slice(0, 220));
  };
  async function survey(name, pos, target, samples, shot = false) {
    await p.evaluate(
      async ([pos, target]) => {
        await M.ensureWorldHydrated({ x: pos[0], z: pos[2], radius: 275 });
        M.setCamera(pos, target);
      },
      [pos, target]
    );
    await settle(p);
    await p.waitForTimeout(220);
    const data = await p.evaluate(
      (samples) =>
        samples.map(([x, y, z, expected]) => {
          const s = M.snowSystem;
          const blocked = s.blocked(x, y, z);
          return { x, y, z, expected, blocked, top: s.heightAt(x, z) };
        }),
      samples
    );
    check(
      name,
      data.every((d) => d.blocked === d.expected),
      data
    );
    if (shot) await snap(name);
  }

  try {
    await p.evaluate(() => {
      M.setWeather('snowstorm', { immediate: true, elapsedSec: 370, lock: true });
      M.setCamera([-66, 2.8, 381], [-38, 1, 402]);
    });
    await settle(p);
    const { x, z } = BAYVIEW_SHELTER;
    await survey(
      'shelter',
      [-74, 1, 390],
      [-69, 0.6, 384],
      [
        [x, -0.52, z, true],
        [x, 2.2, z, false],
      ],
      true
    );
    const [px, py, pz] = await p.evaluate(() =>
      M.engine.layers
        .get('SkyMonorailLayer')
        .getObjectByName('SkyMonorailStation_0_dongmen-bayview')
        .position.toArray()
    );
    await survey(
      'platform',
      [px, py + 1.6, pz],
      [px + 12, py + 1, pz - 9.5],
      [
        [px, py + 1.6, pz, true],
        [px, py + 7, pz, false],
        [-46, 19.55, 410, false],
      ],
      true
    );
    await survey(
      'apartment',
      [-56, 55.5, 352],
      [28, 36, 510],
      [
        [-56, 55.29, 350.5, true],
        [-54.2, 55.3, 354.2, true],
        [-54.2, 55.3, 360, false],
      ],
      true
    );

    const rooms = await p.evaluate(() =>
      M.indoorManager
        .listZones()
        .filter((z) => z.forceFirstPerson !== false)
        .map((z) => {
          const b = z.bounds;
          return [z.id, (b.minX + b.maxX) / 2, b.minY + 1.5, (b.minZ + b.maxZ) / 2];
        })
    );
    for (const [id, x, y, z] of rooms) {
      await survey(id, [x, y, z], [x + 15, y - 1, z + 24], [[x, y, z, true]]);
    }
    await survey(
      'salon-and-deck',
      [-365, -2.1, 520],
      [-365, -2.1, 527],
      [
        [-365, -2.1, 520, true],
        [-365, -2.1, 522.3, true],
        [-365, -2.1, 524, false],
        [-365, 1.55, 520, false],
      ]
    );
    // The plinth remains present in all the streamed shop's LODs. Look through its
    // glass from the centre, then check above the 3.7 m slab and outside the door.
    const shop = await p.evaluate(() => {
      const slab = M.engine.layers.get('StreetChunkStreamer').getObjectByName('ShopBasePlinth');
      if (!slab) return null;
      slab.updateWorldMatrix(true, false);
      return [
        [0, 1.55, 0],
        [3.7, 1.6, 2.25],
        [0, 1.6, 4.5],
        [0, 5.6, 0],
      ].map((point) => M.engine.camera.position.clone().fromArray(point).applyMatrix4(slab.matrixWorld).toArray());
    });
    assert.ok(shop, 'no streamed corner shop found');
    await survey(
      'corner-shop',
      shop[0],
      shop[2],
      shop.map((point, i) => [...point, i < 2]),
      true
    );
    const bridges = await p.evaluate(() => {
      const views = [];
      M.engine.layers.get('CrossRiverBridgesLayer').traverse((n) => {
        if (!n.isMesh || !['DeckAsphalt', 'LiujiangRailTrackBed'].includes(n.name)) return;
        const g = n.geometry;
        const center = g.boundingBox.getCenter(M.engine.camera.position.clone()).applyMatrix4(n.matrixWorld);
        const attr = g.attributes.position,
          idx = g.index?.array;
        const a = center.clone(),
          b = center.clone(),
          c = center.clone(),
          d = center.clone();
        let min = Infinity,
          best = null;
        for (let j = 0; j < (idx?.length ?? attr.count); j += 3) {
          a.fromBufferAttribute(attr, idx ? idx[j] : j).applyMatrix4(n.matrixWorld);
          b.fromBufferAttribute(attr, idx ? idx[j + 1] : j + 1).applyMatrix4(n.matrixWorld);
          c.fromBufferAttribute(attr, idx ? idx[j + 2] : j + 2).applyMatrix4(n.matrixWorld);
          d.copy(a)
            .add(b)
            .add(c)
            .multiplyScalar(1 / 3);
          const dist = d.distanceToSquared(center);
          if (dist < min) {
            min = dist;
            best = d.toArray();
          }
        }
        views.push([n.parent.name, ...best]);
      });
      return views;
    });
    assert.equal(bridges.length, 9);
    for (const [name, x, y, z] of bridges) {
      await survey(
        name,
        [x + 5, y + 4, z - 11],
        [x, y, z + 20],
        [
          [x, y - 2, z, true],
          [x, y + 1.7, z, false],
        ],
        name === 'WenhuiDeckBase'
      );
    }
    // Track the public transform without boarding, steering or modifying any vehicle.
    await p.evaluate(() => {
      const t = M.monorail.trains.getCarTransform(0, 1);
      const c = t.position.clone();
      const eye = c.clone().addScaledVector(t.right, 11).addScaledVector(t.up, 6);
      M.setCamera(eye.toArray(), c.toArray());
    });
    await settle(p);
    const cabin = await p.evaluate(async () => {
      const samples = { frames: 0, cars: 0, misses: 0 };
      for (let i = 0; i < 48; i++) {
        await new Promise(requestAnimationFrame);
        const s = M.snowSystem;
        if (!s.stats.ready || s.stats.cabins < 3) continue;
        samples.frames++;
        for (let car = 0; car < 3; car++) {
          const t = M.monorail.trains.getCarTransform(0, car),
            c = t.position;
          const eye = c.clone().addScaledVector(t.up, 2.05);
          if (!s.blocked(eye.x, eye.y, eye.z)) samples.misses++;
          samples.cars++;
        }
      }
      return samples;
    });
    check('moving cabin volumes', cabin.frames >= 40 && !cabin.misses, cabin);

    await p.evaluate(() => M.player.teleport(4149, 4293, 2, { silent: true, exact: true }));
    await survey(
      'liudong-library',
      [4316, 5, 4182],
      [4318, 4, 4198],
      [
        [4314, 4, 4172, true],
        [4318, 4, 4198, false],
      ],
      true
    );
    await survey(
      'liudong-expo',
      [4149, 5, 4160],
      [4149, 4, 4186],
      [
        [4149, 5, 4160, true],
        [4149, 5, 4178, false],
      ],
      true
    );

    const topLevel = await p.evaluate(() => M.mapCtx.sampleHeight(2403.3, -1080.725));
    await survey(
      'tunnel-levels',
      [2403.3, topLevel + 3, -1080.725],
      [2430, topLevel + 1, -1083],
      [
        [2403.3, topLevel - 4.8, -1080.725, true],
        [2403.3, topLevel - 0.14, -1080.725, true],
        [2403.3, topLevel + 1.6, -1080.725, false],
      ],
      true
    );

    // Replay a reproducible set of particle phases that previously grazed the wall.
    // Only override the test wind and phase, never the renderer, occlusion texture or mesh.
    await p.evaluate(() => M.setCamera([2403.3, -6.9, -1077.245], [2423.3, -6.5, -1078.79]));
    await settle(p);
    await p.waitForTimeout(650);
    const sweep = await p.evaluate(async () => {
      const gl = M.engine.renderer.getContext(),
        mesh = M.worldClock.rainMesh.getObjectByName('LiuzhouSnowfall');
      const before = mesh.onBeforeRender,
        after = mesh.onAfterRender,
        u = mesh.material.uniforms;
      const frame = () => new Promise(requestAnimationFrame);
      const queries = [],
        hits = [];
      let current,
        wind = [5, 1.5],
        phase = 0;
      try {
        mesh.onBeforeRender = () => {
          const t = (phase * 0.5814) % 4096;
          u.uSnowAir.value.x = t;
          u.uSnowFlow.value.set(wind[0] * t, wind[1] * t, wind[0], wind[1]);
          current = gl.createQuery();
          gl.beginQuery(gl.ANY_SAMPLES_PASSED, current);
        };
        mesh.onAfterRender = () => {
          gl.endQuery(gl.ANY_SAMPLES_PASSED);
          queries.push({ query: current, wind, phase });
        };
        for (const dir of [1, -1]) {
          M.setCamera([2403.3, -6.9, -1077.245], [2403.3 + 20 * dir, -6.5, -1077.245 - 1.545 * dir]);
          for (const next of [
            [5, 1.5],
            [0, 8],
            [-7, -3],
          ]) {
            wind = next;
            const start = dir === 1 ? 0 : 600;
            for (phase = start; phase < start + 160; phase++) await frame();
          }
        }
      } finally {
        mesh.onBeforeRender = before;
        mesh.onAfterRender = after;
      }
      for (let i = 0; i < 8; i++) await frame();
      let ready = 0;
      for (const { query, wind, phase } of queries) {
        if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
          ready++;
          if (gl.getQueryParameter(query, gl.QUERY_RESULT)) hits.push({ wind, phase });
        }
        gl.deleteQuery(query);
      }
      return { ready, hits, errors: gl.getError() };
    });
    check('tunnel crosswind', sweep.ready >= 950 && !sweep.hits.length && !sweep.errors, sweep);

    // The initial fixture is on the OPEN western ramp. No repositioning or changing
    // movement speed during either crossing. Only reverse the camera after exiting.
    await p.evaluate(async () => {
      await M.ensureWorldHydrated({ x: 2403, z: -1080, radius: 360 });
      M.setPlayMode(true);
      const x = 2322,
        z = -1070.94;
      const y = M.collision.sampleWalkableY(x, z, M.mapCtx.sampleHeight(x, z) - 6.6, { stepUp: 1.2 }).y;
      M.player.teleport(x, z, y, { exact: true, silent: true, yaw: Math.atan2(1, -0.0774) });
      M.player.setView('first', { notify: false });
      M.player.externalRideApi.setLookAngles(Math.atan2(1, -0.0774), 0.024);
    });
    await p.waitForTimeout(850);
    await settle(p);
    await snap('west');
    console.log(
      'entry',
      await p.evaluate(() => [
        M.player.enabled,
        M.player.isInputLocked,
        M.player.isMovementLocked,
        M.player.hasVisibleBlockingDialog(),
        M.player.lookYaw,
        M.player.position.toArray(),
      ])
    );
    await p.evaluate(() => {
      const frames = (window.snowPassage = []);
      // At the midpoint the balanced 55 m volume is entirely inside the covered span.
      // Count actual visible samples after depth/discard, including the wall edges.
      const gl = M.engine.renderer.getContext();
      const mesh = M.worldClock.rainMesh.getObjectByName('LiuzhouSnowfall');
      const probes = [];
      let current;
      const before = mesh.onBeforeRender,
        after = mesh.onAfterRender;
      mesh.onBeforeRender = () => {
        if (Math.abs(M.engine.camera.position.x - 2403.3) > 3.5) return;
        current = gl.createQuery();
        gl.beginQuery(gl.ANY_SAMPLES_PASSED, current);
      };
      mesh.onAfterRender = () => {
        if (!current) return;
        gl.endQuery(gl.ANY_SAMPLES_PASSED);
        probes.push(current);
        current = null;
      };
      window.endSnowProbes = () => {
        mesh.onBeforeRender = before;
        mesh.onAfterRender = after;
        let visible = 0,
          ready = 0;
        for (const q of probes) {
          if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
            ready++;
            if (gl.getQueryParameter(q, gl.QUERY_RESULT)) visible++;
          }
          gl.deleteQuery(q);
        }
        return { ready, visible };
      };
      function sample(t) {
        if (!window.snowPassage) return;
        const s = M.snowSystem,
          { x, y, z } = M.player.position,
          c = M.engine.camera.position;
        const axis = -1072.52 - (x - 2342.25) * 0.0774;
        frames.push({
          t,
          x,
          y,
          z,
          dev: z - axis,
          top: s.heightAt(x, z),
          blocked: s.blocked(x, y + 1.42, z),
          eye: s.blocked(c.x, c.y, c.z),
          ready: s.stats.ready,
          draws: s.stats.draws,
          flakes: s.stats.flakes,
        });
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    });
    for (const direction of [1, -1]) {
      if (direction === -1)
        await p.evaluate(() => M.player.externalRideApi.setLookAngles(Math.atan2(-1, 0.0774), 0.024));
      await p.keyboard.down('Shift');
      await p.keyboard.down('w');
      try {
        for (const x of direction > 0 ? [2351, 2403, 2451, 2480] : [2451, 2403, 2351, 2328]) {
          await p.waitForFunction(([target, dir]) => (M.player.position.x - target) * dir >= 0, [x, direction], {
            timeout: 24000,
          });
          await snap('pass-' + (direction > 0 ? 'east-' : 'west-') + x);
          console.log('pass', direction, x);
        }
      } finally {
        await p.keyboard.up('w');
        await p.keyboard.up('Shift');
      }
    }
    report.frames = await p.evaluate(() => {
      const data = snowPassage;
      window.snowPassage = null;
      return data;
    });
    const frames = report.frames;
    const covered = frames.filter((s) => s.x > 2342.75 && s.x < 2463.85);
    // Each portal has a 2 m wide planted cap (WenchangUnderpass, greenWall).
    // Check the outer metre separately and leave one 37.5 cm texel for quantization.
    const lips = frames.filter((s) => (s.x >= 2341.5 && s.x < 2342.25) || (s.x > 2464.35 && s.x <= 2465.1));
    const open = frames.filter((s) => s.x < 2340.85 || s.x > 2465.75);
    const pixels = await p.evaluate(() => window.endSnowProbes());
    check('no visible snow fragments between tunnel walls', pixels.ready > 20 && pixels.visible === 0, pixels);
    check('portal overhangs', lips.length >= 8 && lips.every((s) => s.blocked), { frames: lips.length });
    const missing = covered.filter((s) => !s.blocked || !s.eye);
    const bad = open.filter((s) => s.blocked || s.eye);
    check('covered passage', covered.length > 100 && !missing.length, {
      frames: covered.length,
      missing: missing.length,
      first: missing[0],
    });
    check('open ramps', open.length > 40 && !bad.length, {
      frames: open.length,
      blocked: bad.length,
      first: bad[0],
    });
    const jump = Math.max(...frames.slice(1).map((s, i) => Math.abs(s.x - frames[i].x)));
    const deviation = Math.max(...frames.map((s) => Math.abs(s.dev)));
    check('continuous input', jump < 2.5 && deviation < 5 && frames.every((s) => s.ready && s.draws === 1), {
      jump,
      deviation,
    });
    await p.evaluate(() => {
      M.setTimeHours(18.8);
      const a = M.playerApartment;
      const look = a.windowLookTarget,
        pos = a.windowViewPos;
      M.indoorManager.enterZone('player-apartment', {
        spawnPos: pos,
        spawnYaw: Math.atan2(look[0] - pos[0], look[2] - pos[2]),
      });
    });
    await p.waitForTimeout(1500);
    await settle(p);
    const apartment = await p.evaluate(() => ({
      zone: M.indoorManager.getCurrentZone()?.id,
      stats: M.snowSystem.stats,
      eye: M.engine.camera.position.toArray(),
    }));
    check(
      'live interior',
      apartment.zone === 'player-apartment' &&
        apartment.stats.sheltered &&
        apartment.stats.rooms > 0 &&
        apartment.stats.draws === 1,
      apartment
    );
    await snap('window');
    await p.evaluate(() => M.setMode('clay'));
    await p.waitForTimeout(350);
    assert.equal(await p.evaluate(() => M.snowSystem.stats.active), false);
    await p.evaluate(() => M.setMode('toon'));
    await settle(p);
    assert.equal(await p.evaluate(() => M.snowSystem.stats.draws), 1);
    check('no renderer errors', !errors.length, errors);
    assert.ok(
      report.checks.every((c) => c.ok),
      '遮挡验证未全部通过'
    );
  } catch (err) {
    report.last = await p
      .evaluate(() => ({
        position: M.player.position.toArray(),
        mode: M.player.mode,
        last: window.snowPassage?.at(-1),
        stats: M.snowSystem.stats,
      }))
      .catch(() => null);
    if (!report.frames.length) report.frames = await p.evaluate(() => window.snowPassage || []).catch(() => []);
    console.log('last', JSON.stringify(report.last));
    await snap('last');
    throw err;
  } finally {
    if (artifacts) await writeFile(join(artifacts, 'shelter.json'), JSON.stringify(report));
  }
});
