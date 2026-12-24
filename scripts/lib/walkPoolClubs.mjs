// Optional walk-through for verify:tables. Spawn outside each front door.
// The only position changes are walking, sitting and using the in-game portal.
import assert from 'node:assert/strict';
import { CLUB_Y, POOL_HALLS, fromWall } from '../../src/map/billiards/PoolPlan.js';
import { walkPreviews } from './walkIsland.mjs';

async function visit(h, { page, aim, pos, go, wait, press, photo }) {
  const to = (x, z, tolerance = 0.31) => [h.bx + x, h.bz + z, tolerance];
  const name = h.slug + '-';
  const face = async (yaw) => {
    await aim(yaw);
    await wait(240);
  };
  const door = fromWall(h, 0, 2.85);
  await face(h.yaw);
  const outside = await pos();
  assert(Math.hypot(outside.x - h.bx, outside.z - h.bz) > 5 && Math.abs(outside.y - h.y) < 0.5);
  await go([door.x, door.z, 0.35]);
  await wait(250);
  assert((await pos()).hint.includes(h.name), h.name + ' 门口提示');
  await photo(name + 'entrance');
  await press('f');
  await wait(1050);
  await press('v');
  await face(Math.PI);
  const inside = await pos();
  assert.equal(inside.view, 'first');
  assert(Math.abs(inside.y - CLUB_Y) < 0.04 && inside.far <= 68, '进店后的高度和视距');
  const { room, fronts } = await page.evaluate(() => window.__MAP_STUDIO__.poolClubs.stats());
  assert(room.meshes < 20 && !room.lights && fronts.every((f) => !f.lights));
  await photo(name + 'hall');
  const numbers = new Set();
  for (let row = 0; row < 5; row++) {
    const tables = h.tables.slice(row * 4, row * 4 + 4);
    const front = tables[0].lz + 2.39;
    if (row % 2) tables.reverse();
    if (!row) await go(to(0, front));
    for (const t of tables) {
      const p = await go(to(t.lx, front, 0.28));
      if (Math.hypot(p.x - t.x, p.z - h.bz - front) > 0.34) await go(to(t.lx, front, 0.21));
      await wait(230);
      const hint = (await pos()).hint;
      assert(hint.includes(t.n + ' 号桌'), t.name + ' 桌边提示不符 ' + hint);
      numbers.add(t.n);
      if (t.n === '08') {
        await face(0);
        assert(!(await pos()).hint.includes('08 号桌'), '背后球桌不应挡住正前方互动');
        await face(Math.PI);
        assert((await pos()).hint.includes('08 号桌'));
      }
      if (t.n === '11') await photo(name + 'rail');
    }
    const x = row % 2 ? -10.84 : 10.84;
    await go(to(x, front));
    if (!row) {
      await go(to(x, 12.2));
      await face(Math.PI / 2);
      assert((await pos()).hint.includes('球房沙发'));
      await press('f');
      await wait(570);
      assert((await pos()).external);
      await photo(name + 'seat');
      await press('e');
      await wait(610);
      assert(!(await pos()).external);
      await face(Math.PI);
    }
    if (row < 4) await go(to(x, front - 6.1));
  }
  assert.equal(numbers.size, 20);
  await go(to(10.84, -15.32), to(0, -15.32));
  await face(0);
  await photo(name + 'panorama');
  await go(to(0, 16.84));
  await face(0);
  await press('f');
  await wait(1050);
  const back = await pos();
  assert.equal(back.view, outside.view);
  assert(Math.hypot(back.x - h.exit.x, back.z - h.exit.z) < 1 && Math.abs(back.y - h.y) < 0.4);
  assert(back.far > 1000, '离店后应恢复城市视距');
  console.log('[通过]', h.name, '实走 20 张桌、沙发坐起、还原门外视角与视距');
}

export function walkPoolClubs() {
  const routes = Object.fromEntries(POOL_HALLS.map((h) => [h.id, (input) => visit(h, input)]));
  return walkPreviews(routes, process.env.POOL_TRAILS?.split(',') || Object.keys(routes), true);
}
