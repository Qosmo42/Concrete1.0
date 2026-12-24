// Every test begins at an actual preview entrance. The loop steers with the
// same keyboard keys as a person, sampling position without editing game state.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { inspectIslandSurfaces } from './islandSurfaces.mjs';
import { POOL_TABLES } from '../../src/map/landmarks/luobozhou-sunset-bar/ClubTables.js';
import { startIslandHost, previewUrl } from './islandHost.mjs';
import { ISLAND_FRAME as F } from '../../src/map/landmarks/luobozhou-sunset-bar/IslandFrame.js';
import {
  VILLA_SPECS,
  MAIN_JETTY_SPINE,
  MOON_SPINE,
  OUTER_SPINE,
  houseAxis,
} from '../../src/map/landmarks/luobozhou-sunset-bar/RiverPlan.js';

const executablePath = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  chromium.executablePath(),
].find((f) => f && existsSync(f));
const artifacts = process.env.VERIFY_ARTIFACTS;

function driver(page, city) {
  const rotation = city ? 0 : F.ISLAND_YAW;
  const held = new Set();
  async function keys(wanted = []) {
    for (const k of held)
      if (!wanted.includes(k)) {
        await page.keyboard.up(k);
        held.delete(k);
      }
    for (const k of wanted)
      if (!held.has(k)) {
        await page.keyboard.down(k);
        held.add(k);
      }
  }
  const wait = (ms) => page.waitForTimeout(ms);
  const pos = () =>
    page.evaluate((city) => {
      const m = window.__MAP_STUDIO__,
        p = m.player.position;
      if (city) return {
        x: p.x, y: p.y, z: p.z, yaw: m.player.lookYaw, view: m.player.view,
        external: m.player.isExternalRiding, far: m.engine.camera.far,
        hint: document.querySelector('#lz-interact-prompt:not([hidden])')?.innerText?.trim() || '',
      };
      const { lx: x, ly: y, lz: z } = m.luobozhouSunsetBar.frame.worldToLocal(p.x, p.y, p.z);
      return {
        x,
        y,
        z,
        yaw: m.player.lookYaw,
        swim: m.player.isSwimming(),
        dive: m.player.getSwimState().dive,
        view: m.player.view,
      };
    }, city);
  async function aim(yaw) {
    await page.evaluate((target) => {
      const p = window.__MAP_STUDIO__.player;
      const d = target - p.lookYaw;
      p.applyTouchLookDelta(-Math.atan2(Math.sin(d), Math.cos(d)) / 0.0044, 0);
    }, rotation + yaw);
  }
  async function photo(name) {
    if (artifacts) await page.screenshot({ path: join(artifacts, name + '.jpg'), quality: 90 });
  }
  async function go(...points) {
    let p;
    for (const [x, z, tolerance = 0.4] of points) {
      const start = Date.now();
      let moved = start,
        anchor = null,
        stillSamples = 0;
      const recent = [];
      for (;;) {
        p = await pos();
        const dx = x - p.x,
          dz = z - p.z,
          d = Math.hypot(dx, dz);
        if (d < (city ? tolerance : 0.4)) break;
        recent.push([Date.now() - start, p.x.toFixed(3), p.z.toFixed(3), ...held]);
        if (recent.length > 12) recent.shift();
        // An overshoot can change the approach distance even while walking.
        // Time a physical stall against actual movement, not the closest sample.
        if (!anchor || Math.hypot(p.x - anchor.x, p.z - anchor.z) > 0.045) {
          anchor = p;
          moved = Date.now();
          stillSamples = 0;
        } else {
          stillSamples++;
        }
        // A busy machine can pause between two browser samples. Require
        // several immobile samples with keys down before reporting a wall.
        if ((stillSamples >= 5 && Date.now() - moved > 500) || Date.now() - start > 18000) {
          await keys();
          await photo('blocked');
          console.log('最近输入与坐标', recent);
          assert.fail(`无法走到 (${x},${z})，停在 ${JSON.stringify(p)}`);
        }
        const angle = p.yaw - rotation;
        const forward = dx * Math.sin(angle) + dz * Math.cos(angle);
        const right = -dx * Math.cos(angle) + dz * Math.sin(angle);
        const list = [];
        if (Math.abs(forward) > 0.394 * d) list.push(forward > 0 ? 'w' : 's');
        if (Math.abs(right) > 0.394 * d) list.push(right > 0 ? 'd' : 'a');
        if (d > 2.5) list.push('Shift');
        if (d < 1.15) list.push('Control');
        await keys(list);
        await wait(32);
      }
      await keys();
      await wait(150);
    }
    return pos();
  }
  return { keys, pos, go, wait, photo, aim, press: (key) => page.keyboard.press(key), page };
}

async function club({ keys, pos, go, wait, photo, aim }) {
  const top = await go(
    [-4, 104],
    [-2, 100],
    [0, 80],
    [0, 72],
    [-5.8, 71.45],
    [-5.8, 64],
    [-5.8, 51.4],
    [-5.8, 45.6],
    [-4, 41],
    [0, 39],
    [0, 33.65],
    [-6.72, 30.2],
    [-8.68, 28],
    [-8.66, 17.25],
    [-8.64, 15.56],
    [-11.1, 15.25],
    [-11.08, 24],
    [-22.6, 24]
  );
  assert.ok(Math.abs(top.y - 4.22) < 0.08);
  await aim(0);
  await go([-22.6, 34.2]);
  await photo('board');
  await keys(['w', 'Space']);
  await wait(950);
  await keys();
  await wait(590);
  assert.ok((await pos()).swim, '跳台落水');
  await go([-16.37, 39.4]);
  await aim(Math.PI);
  const arch = await go([-16.39, 34.18], [-16.4, 32.4]);
  assert.ok(arch.swim && arch.dive > 1.4, '水帘自动下潜');
  await photo('underwater');
  const bar = await go([-16.38, 28.7], [-16.2, 25.94], [-14.95, 23.05]);
  assert.ok(!bar.swim && bar.y > 0.22, '穿洞上岸');
  await go([-14.95, 21.59], [-12.62, 21.59], [-11.19, 21.59]);
  await go([-12.62, 21.59], [-14.95, 21.59]);
  const balcony = await go(
    [-14.96, 10],
    [-16.91, 9.9],
    [-16.95, 19.5],
    [-16.9, 24],
    [-22.6, 24],
    [-22.6, 13],
    [-22.6, -9],
    [-22.6, -22.22],
    [-5, -22.22],
    [-1.37, -22.2],
    [0.5, -22.2]
  );
  assert.ok(balcony.y > 4, '西翼连廊');
  // Take the two side flights, including the stretch where the old rail
  // shared the deck's top face. Check both directions at the landings.
  const south = await go([-1.26, -22.2], [-1.26, -15], [-1.26, -8.74]);
  assert.ok(south.y < 0.45 && !south.swim, '南梯走到夜街');
  assert.ok((await go([-1.26, -15], [-1.26, -22.2], [0.5, -22.2])).y > 4, '南梯返回环廊');
  const halfCircle = Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI / 2 - (Math.PI * (i + 1)) / 10;
    return [0.5 + 13.8 * Math.cos(a), -36 + 13.8 * Math.sin(a)];
  });
  assert.ok((await go(...halfCircle.slice(0, 5))).y > 4);
  await aim(-Math.PI / 2);
  await photo('gallery');
  const rail = await go(...halfCircle.slice(5), [-2, -49.8], [-11.98, -49.8]);
  assert.ok(Math.abs(rail.y - 4.22) < 0.03 && !rail.swim, '西梯前的霓虹直廊');
  await photo('neon');
  const west = await go([-16.62, -49.8], [-22, -49.8], [-28.11, -49.8]);
  assert.ok(west.y < 0.45 && !west.swim, '西梯下到舞台后巷');
  await aim(Math.PI / 2);
  const landing = await go([-22, -49.8], [-16.45, -49.8], [-9.85, -49.8]);
  assert.ok(Math.abs(landing.y - 4.22) < 0.03, '从舞台后巷走回霓虹直廊');
  await go([-2, -49.8], [-2, -58], [-2, -65]);
  await aim(0);
  const floor = await go([2.1, -65], [2.1, -55.2], [2.1, -46.4], [-1, -36]);
  assert.ok(floor.y < -1.28, '下沉舞池');
  await aim(-Math.PI / 2);
  await photo('dance');
  const stage = await go(
    [-15.25, -36],
    [-18.23, -36],
    [-19.7, -39.95],
    [-26.35, -40.08],
    [-26.51, -42.01],
    [-33.34, -42.04],
    [-33.61, -36.46],
    [-33.47, -30.06],
    [-26.43, -29.92],
    [-26.27, -32.16],
    [-17.14, -32.12],
    [-14.41, -35.89]
  );
  assert.ok(Math.abs(stage.y - 0.82) < 0.06, '从另一侧返回舞台');
}
// Walk across the exact two shallow flights visible from the west stair.
async function west({ aim, go, photo }) {
  await aim(-Math.PI / 2);
  await go([-25, -49.82], [-28.16, -49.77], [-30.73, -49.79], [-32.43, -49.92]);
  await aim(0);
  await photo('west-to-quay');
  const entry = await go([-32.46, -47.72], [-33.28, -45.32], [-33.48, -42.08]);
  assert.ok(Math.abs(entry.y - 0.82) < 0.055 && !entry.swim, '西梯下到后台北门');
  await aim(Math.PI / 2);
  await photo('to-stage');
  const stage = await go([-30.37, -42.07], [-26.54, -42.08], [-26.34, -40.03], [-21.58, -40.02]);
  assert.ok(Math.abs(stage.y - 0.82) < 0.055 && !stage.swim, '北门通舞台');
}

async function quay({ aim, go, photo }) {
  const cross = [
    [-32.52, -47.94],
    [-33.22, -45.04],
    [-33.65, -42.25],
    [-33.67, -36.31],
    [-33.65, -29.78],
    [-33.26, -26.84],
    [-32.52, -24.06],
    [-32.52, -22.12],
  ];
  async function across(points, label) {
    for (const p of points) {
      const { y, z, swim } = await go(p);
      const offset = Math.max(0, Math.min(3.6, Math.abs(z + 36) - 9.6));
      assert.ok(!swim && Math.abs(y - (0.82 - (0.56 * offset) / 3.6)) < 0.115, `${label} z=${z} 地面高度 ${y}`);
    }
  }
  await across(cross.slice(0, 3), '北梯上行');
  await photo('quay-north');
  await across(cross.slice(3), '南梯下行');
  await aim(Math.PI);
  await photo('quay-south');
  const south = await go([-30.89, -22.15], [-29.32, -22.16]);
  assert.ok(!south.swim && Math.abs(south.y - 0.26) < 0.092, '南岸出口能走回岸上');
  await go([-31.13, -22.15], [-32.48, -22.14]);
  await across(
    [...cross]
      .reverse()
      .slice(1)
      .concat([[-32.52, -49.84]]),
    '返回北岸'
  );
  await aim(0);
  await photo('quay-return');
}

async function beacon({ go, aim, photo }) {
  const { cx, cz, deckY } = F.ZONES.northLighthouse;
  const level = (p, y, place) => assert.ok(!p.swim && Math.abs(p.y - y) < 0.064, place);
  const polar = (j, r = 10.2) => [cx + Math.cos((j * Math.PI) / 14) * r, cz + Math.sin((j * Math.PI) / 14) * r];
  await aim(Math.PI);
  level(await go([cx, -106], [cx, -115.35], [cx, -119.22]), deckY, '北岬大阶梯');
  await photo('north-lights');
  level(await go([cx, -126.86]), deckY + 0.3, '穿过柱廊抵达门前');
  await go([cx, -122.1]);
  await aim(Math.PI / 2);
  level(await go(polar(5), polar(3), polar(1, 12.41)), deckY, '东侧绞盘');
  await photo('balloon-rail');
  await aim(Math.PI);
  level(await go(polar(-1), polar(-3), polar(-5, 12.48)), deckY, '北侧绞盘');
  await aim(-Math.PI / 2);
  await go(polar(-7), polar(-9), polar(-11), polar(-13), polar(-14));
  level(await go([cx - 16.25, cz], [cx - 24.3, cz]), deckY + 0.035, '西侧玻璃栈道');
  await aim(Math.PI / 2);
  await photo('north-skywalk');
  await go([cx - 16.6, cz], polar(14), polar(12), polar(10));
  await aim(0);
  level(await go(polar(8), [cx, -118.63], [cx, -115.62]), deckY, '返回南平台');
  level(await go([cx, -108], [cx, -98.22]), 0.264, '原路下到北岸');
}

async function swing({ go, aim, photo }) {
  const tip = await go([-29.83, -90], [-31.89, -90], [-34.58, -90]);
  assert.ok(!tip.swim && Math.abs(tip.y + 0.35) < 0.045, '经坡道到秋千栈台');
  await photo('swing-seat');
  await aim(Math.PI / 2);
  const sand = await go([-32.24, -90], [-28.04, -90], [-26.66, -90]);
  assert.ok(!sand.swim && Math.abs(sand.y - 0.26) < 0.052, '秋千上岸');
}

async function east({ go, aim, photo }) {
  await go([18.84, 4], [19.08, 0.07], [22.66, 0.02]);
  await aim(0);
  const bay = await go([22.91, 1.98]);
  assert.ok(!bay.swim && Math.abs(bay.y - 0.52) < 0.045, '东岸卡座入口');
  await photo('east-inside');
  await go([22.66, 0.04], [19.02, 0.04], [16.36, 3.93]);
}

async function street({ go, photo, aim, keys, wait, pos }) {
  await go(
    [0.52, 2.81],
    [1.6, -0.31],
    [3.09, -2.99],
    [5.24, -3.11],
    [5.27, 0.96],
    [9.1, 1.19],
    [9.79, -1.9],
    [12.28, -1.9]
  );
  await go(
    [9.79, -1.9],
    [9.1, 1.19],
    [5.27, 0.96],
    [5.24, -3.11],
    [1, -2.96],
    [-3.67, -3.21],
    [-4.81, -4.5],
    [-4.81, -7.88],
    [-6.49, -8.65],
    [-6.62, -12.26],
    [-9.52, -9.45],
    [-12.21, -8.97]
  );
  await go(
    [-9.52, -9.45],
    [-6.62, -12.26],
    [-6.49, -8.65],
    [-4.81, -7.88],
    [-4.81, -4.5],
    [-3.67, -3.21],
    [1.8, -3.21],
    [1.82, -12.5],
    [1.71, -15],
    [1.71, -16.2],
    [5.63, -16.2]
  );
  const [west, east] = POOL_TABLES;
  const middle = (west.lx + east.lx) / 2;
  // (5.63, -15.03) is now inside the west table. Walk towards it, verify
  // the solid rail, then traverse the centre aisle and test the other end.
  async function bump(table, key, side) {
    await aim(Math.PI);
    await keys([key]);
    await wait(810);
    await keys();
    await wait(120);
    const p = await pos();
    const stop = side * (p.z - table.lz);
    assert.ok(Math.abs(p.x - table.lx) < 0.82 && stop > 1.76 && stop < 2.12,
      table.name + ' 应在实体桌沿前停下，实际位置 ' + JSON.stringify(p));
    assert.ok(!p.swim && Math.abs(p.y - table.ly) < 0.05, '不能爬上球桌或落入水里');
  }
  await bump(west, 's', -1);
  await go([5.63, -16.2], [middle, -16.2], [middle, west.lz]);
  await photo('billiards-aisle');
  await go([middle, -11.16], [5.63, -11.16], [9.44, -11.23]);
  await bump(east, 'w', 1);
  await go([9.44, -11.1], [12.16, -11.11]);
  await photo('night-street');
}
async function villas({ go, photo }) {
  const axis = (id, u, v = 0) => {
    const s = VILLA_SPECS[id - 1],
      [x, z] = houseAxis(s, u);
    return [x + v * Math.sin(s.yaw), z + v * Math.cos(s.yaw)];
  };
  const pass = (id, back = false) => {
    const p = [-4.14, -1.52, 0.3, 3.64, 6.12, 9.58].map((u) => axis(id, u));
    return back ? p.reverse() : p;
  };
  async function roof(id) {
    const side = id === 3 ? 1 : -1;
    const top = await go(
      axis(id, -5.38),
      axis(id, -5.38, side * 4.84),
      axis(id, 3.07, side * 4.85),
      axis(id, 3.08, side * 2.33)
    );
    assert.ok(top.y > 3.12, '水屋天台 ' + id);
    await photo('house-' + id);
    await go(axis(id, 3.08, side * 4.87), axis(id, -5.24, side * 4.85), axis(id, -5.24));
  }
  await go(
    [37.8, -12],
    [44, -11.5],
    [46.8, -5.2],
    [48.5, 1.5],
    ...pass(1),
    [68, -0.91],
    OUTER_SPINE[1],
    ...pass(2, true),
    ...MAIN_JETTY_SPINE.slice(2, 5)
  );
  await roof(3);
  await go(
    ...pass(3),
    [83.67, -27.43],
    [79.15, -27.55],
    [78.41, -35.61],
    OUTER_SPINE[3],
    ...pass(4, true),
    ...MAIN_JETTY_SPINE.slice(6, 9),
    ...pass(5),
    OUTER_SPINE[5],
    ...pass(6, true)
  );
  await roof(6);
  await go([58, -66.5]);
  const end = await go(...MOON_SPINE.slice(1));
  assert.ok(end.x < 26 && end.y > 0.17, '月弯桥北岸');
  await photo('north');
  const home = await go(...MOON_SPINE.slice(1).reverse(), ...MAIN_JETTY_SPINE.slice().reverse(), [32.4, -12]);
  assert.ok(home.x < 33 && home.y >= -0.05, '水屋入口');
}
async function slide({ keys, wait, pos, photo, go, aim }) {
  await keys(['w']);
  await wait(1470);
  await keys();
  await wait(2350);
  const landed = await pos();
  assert.ok(landed.swim && landed.x < -18 && landed.z > 35, '弯滑道落水');
  await keys(['c']);
  await wait(650);
  assert.ok((await pos()).dive > 1.4, '自由下潜');
  await photo('diving');
  await keys();
  await wait(720);
  assert.ok((await pos()).dive < 0.08, '松开后上浮');
  await photo('slide-exit');
  await aim(-Math.PI / 2);
  const shore = await go([-22.6, 39.63], [-26.4, 39.63], [-29.85, 39.63]);
  assert.ok(!shore.swim && shore.y >= 0.15, '西侧水梯出池');
  await aim(Math.PI / 2);
  await photo('west-steps');
}

export function walkIsland() {
  const trails = { pier: club, street, villas, slide, quay, west, swing, east, beacon };
  return walkPreviews(trails, process.env.ISLAND_TRAILS?.split(',') || Object.keys(trails));
}

// The same isolated preview service and key driver also cover the city entrances.
export async function walkPreviews(runs, names, city = false) {
  const host = await startIslandHost();
  let browser;
  try {
    if (artifacts) await mkdir(artifacts, { recursive: true });
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
    });
    for (const entry of names) {
      assert.ok(Object.hasOwn(runs, entry));
      const page = await browser.newPage({ viewport: { width: 1024, height: 580 } });
      const errors = [];
      page.on('pageerror', (err) => errors.push(err.message));
      page.on('console', (msg) => {
        if (/shader error|invalid_operation|webgl context lost/i.test(msg.text())) errors.push(msg.text());
      });
      await page.goto(previewUrl(host.origin, entry) + '&view=first', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(
        () => window.__MAP_STUDIO__?.ready && window.__MAP_STUDIO__.luobozhouSunsetBar,
        null,
        { timeout: 90000 }
      );
      await page.waitForTimeout(920);
      const counts = await page.evaluate(async () => {
        const { measureAsset } = await import('/src/player/ProceduralAssetUtils.js');
        const m = window.__MAP_STUDIO__;
        return measureAsset(m.luobozhouSunsetBar.group);
      });
      assert.equal(counts.lights, 0, '岛上没有新增实时光');
      if (!city && entry === names[0]) {
        const scan = await page.evaluate(inspectIslandSurfaces);
        assert.ok(scan.count > 3000);
        assert.deepEqual(scan.conflicts.slice(0, 6), [], '合批后岛内的水平路面重叠');
        console.log('[通过] 合批后检查', scan.count, '个可走顶面三角形，无面积超过一平方毫米的共面交叠');
      }
      const input = driver(page, city);
      const started = Date.now();
      console.log('出发', entry, await input.pos());
      await input.photo(entry);
      await runs[entry](input);
      assert.deepEqual(errors, []);
      console.log('[通过]', entry, Math.round((Date.now() - started) / 1000) + ' 秒', await input.pos());
      await page.close();
    }
  } finally {
    await browser?.close();
    await host.close();
  }
}
