// 验证旧存档里的 tnt_* id（图鉴/花园/待种队列）在新版本能迁移到 fairy_*
import path from 'node:path';

const root = path.resolve(process.argv[2] || 'app');
const M = await import(new URL('file://' + path.join(root, 'core/model.js').replace(/\\/g, '/')).href);

const oldId = 'tnt_蓝花楹精灵';
const data = M.defaultData ? M.defaultData() : {};
const raw = {
  ...data,
  garden: {
    ...(data.garden || {}),
    collection: [{ speciesId: oldId, firstAt: 1, lastAt: 1, totalMin: 100, count: 2 }],
    harvests: [{ speciesId: oldId, at: 1, minutes: 60, count: 1 }],
    layout: { [oldId + '#1']: { x: 1, y: 2, type: 'flower' } },
    restSpeciesId: oldId,
    pending: [{ id: 'p1', speciesId: oldId, kind: 'plant', giftCount: 0, createdAt: 1 }],
    challenges: { pending: [{ id: 'p1', speciesId: oldId, kind: 'plant', giftCount: 0, createdAt: 1 }] },
  },
};
const out = M.normalizeData(raw).data;
const g = out.garden || {};
const report = {
  collection: (g.collection || []).map((c) => c.speciesId),
  harvests: (g.harvests || []).map((h) => h.speciesId),
  layoutKeys: Object.keys(g.layout || {}),
  restSpeciesId: g.restSpeciesId,
  pending: ((g.challenges && g.challenges.pending) || []).map((p) => p.speciesId),
};
console.log(JSON.stringify(report, null, 1));
const allOk = [
  report.collection[0],
  report.harvests[0],
  report.layoutKeys[0] && report.layoutKeys[0].split('#')[0],
  report.restSpeciesId,
  report.pending[0],
].every((v) => v === 'fairy_蓝花楹精灵');
console.log('迁移结果:', allOk ? 'OK' : 'FAIL');



