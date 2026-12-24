import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PLANTS, PLANT_BY_ID, CHALLENGE_PLANTS, CHALLENGE_DAYS_PER_MONTH,
  challengeDaysForMonth, drawSeed,
} from '../app/data/plants.js';
import { focusDayCount } from '../app/core/selectors.js';
import { challengeOverview } from '../app/core/challenge.js';
import { giftPools } from '../app/core/daily-gift.js';
import { defaultData, normalizeData } from '../app/core/model.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checks = [];
const check = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail });

const NEW_IDS = [
  'autumn_青提马卡龙', 'summer_西瓜屋', 'winter_雪滴花', 'winter_银叶菊',
  'spring_樱桃起士蛋糕花', 'special_羽翼精灵', 'special_Luminie', 'autumn_斑点秋海棠',
  'winter_草莓马卡龙', 'winter_草莓纸杯蛋糕', 'special_橙碎行星', 'autumn_橙子马卡龙',
  'summer_凤梨屋', 'spring_鸡蛋花', 'autumn_咖啡豆马卡龙', 'summer_可可碎纸杯蛋糕',
  'summer_辣椒丛', 'autumn_蓝莓马卡龙', 'autumn_蓝莓纸杯蛋糕', 'winter_绿萝',
  'spring_木槿', 'summer_柠檬纸杯蛋糕',
];

check('plants-total-162', PLANTS.length === 162, PLANTS.length);
check('plants-unique-ids', new Set(PLANTS.map(p => p.id)).size === PLANTS.length);
check('plants-unique-names', new Set(PLANTS.map(p => p.name)).size === PLANTS.length);
check('plants-new-22', NEW_IDS.every(id => PLANT_BY_ID.has(id)), NEW_IDS.filter(id => !PLANT_BY_ID.has(id)));
check('plants-challenge-8', CHALLENGE_PLANTS.length === 8, CHALLENGE_PLANTS.length);

const moved = [
  ['special_梨树屋', 'autumn', 'tree', 510, 3],
  ['special_银杏树', 'autumn', 'tree', 660, 4],
  ['special_紫簇木', 'spring', 'tree', 420, 3],
];
for (const [id, season, type, growMin, days] of moved) {
  const p = PLANT_BY_ID.get(id);
  check('moved-' + id, p && p.season === season && p.type === type && p.growMin === growMin && p.days === days,
    p && [p.season, p.type, p.growMin, p.days]);
}
const zic = PLANT_BY_ID.get('special_紫簇木');
check('zic-spring-art', zic && zic.art === 'assets/plants/spring/紫簇木.webp'
  && fs.existsSync(path.join(ROOT, 'app', zic.art)), zic && zic.art);
const wisteria = PLANT_BY_ID.get('spring_紫藤萝');
check('wisteria-grow-480', wisteria && wisteria.growMin === 480 && wisteria.type === 'tree', wisteria);
const chili = PLANT_BY_ID.get('summer_辣椒丛');
check('chili-summer-flower', chili && chili.season === 'summer' && chili.type === 'flower' && chili.growMin === 300
  && chili.art === 'assets/plants/summer/辣椒丛.webp', chili);

const cherryCake = PLANT_BY_ID.get('special_樱桃蛋糕树');
check('cherry-cake-flower-rename', cherryCake && cherryCake.name === '樱桃蛋糕花'
  && cherryCake.season === 'special' && cherryCake.type === 'flower'
  && cherryCake.art === 'assets/plants/special/樱桃蛋糕花.webp', cherryCake);

for (let i = 0; i < CHALLENGE_PLANTS.length; i++) {
  const p = CHALLENGE_PLANTS[i];
  const month = 5 + i;
  check('challenge-month-' + month,
    p.challengeMonth === month && p.challengeOnly === true && p.season === 'special' && p.type === 'tree'
      && p.growMin === 720 + i * 60 && p.days === (i < 3 ? 4 : 5),
    p);
  check('challenge-required-' + month, challengeDaysForMonth(month) === month * CHALLENGE_DAYS_PER_MONTH,
    challengeDaysForMonth(month));
}

const wantArt = (p) => 'assets/plants/' + p.season + '/' + p.name + '.webp';
check('all-art-paths', PLANTS.every(p => p.art === wantArt(p)), PLANTS.filter(p => p.art !== wantArt(p)).map(p => [p.id, p.art]));
check('all-art-files', PLANTS.every(p => fs.existsSync(path.join(ROOT, 'app', p.art))),
  PLANTS.filter(p => !fs.existsSync(path.join(ROOT, 'app', p.art))).map(p => p.art));
const artFiles = [];
for (const season of ['spring', 'summer', 'autumn', 'winter', 'special']) {
  const dir = path.join(ROOT, 'app', 'assets', 'plants', season);
  for (const name of fs.readdirSync(dir)) if (name.endsWith('.webp')) artFiles.push(season + '/' + name);
}
check('art-file-count-162', artFiles.length === 162, artFiles.length);
check('art-unreferenced-zero', artFiles.every(rel => PLANTS.some(p => p.art === 'assets/plants/' + rel)),
  artFiles.filter(rel => !PLANTS.some(p => p.art === 'assets/plants/' + rel)));

const rand = (() => {
  let s = 0x9e3779b9;
  return () => {
    s += 0x6d2b79f5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();
const drawn = new Set();
let challengeDrawn = 0;
for (const season of ['spring', 'summer', 'autumn', 'winter']) {
  for (let i = 0; i < 30000; i++) {
    const p = drawSeed(season, rand);
    drawn.add(p.id);
    if (p.challengeOnly) challengeDrawn++;
  }
}
check('draw-no-challenge', challengeDrawn === 0, challengeDrawn);
check('draw-contains-new', NEW_IDS.filter(id => !id.startsWith('special_')).every(id => drawn.has(id)),
  NEW_IDS.filter(id => !id.startsWith('special_') && !drawn.has(id)));

/** 用固定首轮随机数枚举某个概率档的完整候选池，验证实际 drawSeed 分桶，而不只是看数据字段 */
function bucketIds(season, firstRoll, typeRoll = null) {
  const ids = new Set();
  for (let i = 0; i < 6000; i++) {
    const pick = (i + 0.5) / 6000;
    let calls = 0;
    const p = drawSeed(season, () => {
      calls += 1;
      if (calls === 1) return firstRoll;
      if (calls === 2 && typeRoll != null) return typeRoll;
      return pick;
    });
    ids.add(p.id);
  }
  return [...ids].sort();
}
const sameIds = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);
const wantPool = (season, type) => PLANTS
  .filter(p => p.season === season && p.type === type && !p.challengeOnly)
  .map(p => p.id).sort();

const springTree = bucketIds('spring', 0.70);
const springFlower = bucketIds('spring', 0.20);
const autumnTree = bucketIds('autumn', 0.70);
const summerFlower = bucketIds('summer', 0.20);
const specialTree = bucketIds('special', 0.995, 0.90);
const specialFlower = bucketIds('special', 0.995, 0.10);

check('seed-spring-tree-pool', sameIds(springTree, wantPool('spring', 'tree')), springTree);
check('seed-spring-flower-pool', sameIds(springFlower, wantPool('spring', 'flower')), springFlower);
check('seed-spring-tree-zic', springTree.includes('special_紫簇木'), springTree.filter(id => id.includes('紫簇')));
check('seed-spring-no-autumn-moved', !springTree.includes('special_梨树屋') && !springTree.includes('special_银杏树'),
  springTree.filter(id => id.includes('梨树屋') || id.includes('银杏树')));
check('seed-autumn-tree-pool', sameIds(autumnTree, wantPool('autumn', 'tree')), autumnTree);
check('seed-autumn-tree-previous-moved', autumnTree.includes('special_梨树屋') && autumnTree.includes('special_银杏树'),
  autumnTree.filter(id => id.includes('梨树屋') || id.includes('银杏树')));
check('seed-summer-flower-chili', sameIds(summerFlower, wantPool('summer', 'flower')) && summerFlower.includes('summer_辣椒丛'), summerFlower);
check('seed-special-tree-pool', sameIds(specialTree, wantPool('special', 'tree')) && !specialTree.includes('special_紫簇木'), specialTree);
check('seed-special-flower-pool', sameIds(specialFlower, wantPool('special', 'flower')), specialFlower);

const allCollection = PLANTS.map(p => ({ speciesId: p.id, count: 1, firstAt: 1, lastAt: 1, totalMin: 1 }));
const pools = giftPools(allCollection, 'autumn');
const giftIds = new Set([...pools.flower, ...pools.tree].map(p => p.id));
check('gift-contains-new-autumn', ['autumn_青提马卡龙', 'autumn_斑点秋海棠', 'autumn_橙子马卡龙', 'autumn_咖啡豆马卡龙', 'autumn_蓝莓马卡龙', 'autumn_蓝莓纸杯蛋糕'].every(id => giftIds.has(id)),
  [...giftIds].filter(id => id.startsWith('autumn_')));
check('gift-excludes-special-and-challenge', ![...giftIds].some(id => {
  const p = PLANT_BY_ID.get(id);
  return p && (p.season === 'special' || p.challengeOnly);
}), [...giftIds].filter(id => PLANT_BY_ID.get(id).season === 'special'));
const summerGift = new Set([...giftPools(allCollection, 'summer').flower, ...giftPools(allCollection, 'summer').tree].map(p => p.id));
check('gift-contains-chili-summer', summerGift.has('summer_辣椒丛'), [...summerGift].filter(id => id.includes('辣椒')));
const springGift = giftPools(allCollection, 'spring');
const springGiftIds = new Set([...springGift.flower, ...springGift.tree].map(p => p.id));
check('gift-spring-tree-zic', springGift.tree.length === 11 && springGiftIds.has('special_紫簇木'),
  springGift.tree.map(p => p.name));
const autumnGift = giftPools(allCollection, 'autumn');
const autumnGiftIds = new Set([...autumnGift.flower, ...autumnGift.tree].map(p => p.id));
check('gift-autumn-previous-moved', autumnGiftIds.has('special_梨树屋') && autumnGiftIds.has('special_银杏树')
  && autumnGift.tree.length === 12, autumnGift.tree.map(p => p.name));
check('gift-special-excludes-zic', giftPools(allCollection, 'special').flower.length + giftPools(allCollection, 'special').tree.length === 0);

const keptZic = normalizeData({
  version: 5,
  garden: {
    collection: [{ speciesId: 'special_紫簇木', count: 2, firstAt: 1, lastAt: 1, totalMin: 420 }],
    decor: ['special_紫簇木#0'],
    slots: { flower: {}, tree: { 'special_紫簇木#0': 3 } },
  },
}).data;
check('zic-old-save-kept', keptZic.garden.collection.some(x => x.speciesId === 'special_紫簇木' && x.count === 2)
  && keptZic.garden.decor.includes('special_紫簇木#0')
  && !!keptZic.garden.slots.tree['special_紫簇木#0'], {
  collection: keptZic.garden.collection, decor: keptZic.garden.decor, slots: keptZic.garden.slots,
});

const migratedChili = normalizeData({
  version: 5,
  garden: {
    collection: [{ speciesId: 'special_辣椒丛', count: 2, firstAt: 1, lastAt: 1, totalMin: 300 }],
    decor: ['special_辣椒丛#0', 'special_辣椒丛#1'],
    slots: { flower: { 'special_辣椒丛#0': 3 }, tree: {} },
    layout: { 'special_辣椒丛#0': { x: 12, y: 80, z: 2 } },
  },
}).data;
const upgradedChili = migratedChili.garden.collection.find(x => x.speciesId === 'summer_辣椒丛');
check('migrate-chili-id', upgradedChili && upgradedChili.count === 2, migratedChili.garden.collection);
check('migrate-chili-garden', migratedChili.garden.decor.includes('summer_辣椒丛#0')
  && !!migratedChili.garden.slots.flower['summer_辣椒丛#0']
  && !!migratedChili.garden.layout['summer_辣椒丛#0'], {
  decor: migratedChili.garden.decor, slots: migratedChili.garden.slots, layout: migratedChili.garden.layout,
});

function dataWithDays(n) {
  const base = new Date(2026, 10, 20).getTime();
  return {
    ...defaultData(),
    sessions: Array.from({ length: n }, (_, i) => ({
      kind: 'focus', start: base - i * 86400000, min: 25, completed: true,
    })),
  };
}
check('focus-days-distinct', focusDayCount({
  sessions: [
    { kind: 'focus', start: new Date(2026, 10, 20, 9).getTime(), min: 25 },
    { kind: 'focus', start: new Date(2026, 10, 20, 15).getTime(), min: 25 },
    { kind: 'break', start: new Date(2026, 10, 19).getTime(), min: 5 },
  ],
}) === 1);

const at154 = challengeOverview(dataWithDays(154));
const at155 = challengeOverview(dataWithDays(155));
check('challenge-154-locked', at154.days === 154 && at154.items[0].unlocked === false && at154.items[0].remaining === 1);
check('challenge-155-unlocked', at155.days === 155 && at155.items[0].unlocked === true && at155.items[0].canPlant === true);
check('challenge-186-june', challengeOverview(dataWithDays(186)).items[1].unlocked === true);
check('challenge-completed-map', (() => {
  const d = dataWithDays(200);
  d.garden.challenges.completed['special_五月蛋糕树'] = 123;
  return challengeOverview(d).items[0].completed === true;
})());

const old = normalizeData({
  version: 5,
  garden: {
    current: { speciesId: 'special_五月蛋糕树', mode: 'challenge', plantedAt: 1, minutes: 0, growMin: 720, deadlineAt: 2 },
    collection: [],
  },
});
check('normalize-mode-challenge', old.data.garden.current && old.data.garden.current.mode === 'challenge', old.data.garden.current);
check('normalize-challenges', old.data.garden.challenges && typeof old.data.garden.challenges.completed === 'object');
check('schema-v8', old.data.version === 8, old.data.version);
check('normalize-harvests', Array.isArray(old.data.garden.harvests));

const fails = checks.filter(c => !c.pass);
console.log(JSON.stringify({ ok: fails.length === 0, passed: checks.length - fails.length, total: checks.length, fails }, null, 2));
process.exitCode = fails.length ? 1 : 0;
