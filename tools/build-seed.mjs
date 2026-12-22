// Turns the seed modules into one JSON file per database document, plus a manifest for db_write_files.
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { KB, SOURCES, PROOFS } from '../seed/kb.mjs';
import { SALES_ASSETS } from '../seed/assets-sales.mjs';
import { MARKETING_ASSETS, CAMPAIGNS } from '../seed/assets-marketing.mjs';
import { VISUAL_SOURCES, VISUAL_BRAND, VISUAL_KB, VISUAL_ASSETS, VISUAL_SERIES } from '../seed/visual.mjs';
const out = new URL('../seed/out/', import.meta.url).pathname;
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const docs = [];
const put = (path, data) => { const f = out + path.replace(/\//g, '__') + '.json'; writeFileSync(f, JSON.stringify(data)); docs.push({ op: 'set', path, file_path: f }); };
for (const it of [...SOURCES, ...KB, ...PROOFS, ...VISUAL_SOURCES, ...VISUAL_BRAND, ...VISUAL_KB]) put('kb/' + it.id, it);
for (const a of [...SALES_ASSETS, ...MARKETING_ASSETS, ...VISUAL_ASSETS]) {
  const { priorVersions = [], ...asset } = a;
  put('assets/' + a.id, asset);
  for (const v of priorVersions) put(`assets/${a.id}/versions/v${v.version}`, { assetId: a.id, ...v });
  put(`assets/${a.id}/versions/v${a.version}`, { assetId: a.id, version: a.version, savedAt: a.updatedAt, by: a.owner, note: a.revisionNote || 'Authored during the build', title: a.title, sections: a.sections });
}
for (const c of [...CAMPAIGNS, ...VISUAL_SERIES]) put('campaigns/' + c.id, c);
put('settings/meta', { seededAt: new Date().toISOString(), seedVersion: 2, counts: { kb: KB.length + VISUAL_BRAND.length + VISUAL_KB.length, sources: SOURCES.length + VISUAL_SOURCES.length, proofs: PROOFS.length, assets: SALES_ASSETS.length + MARKETING_ASSETS.length + VISUAL_ASSETS.length, visualConcepts: VISUAL_ASSETS.length, campaigns: CAMPAIGNS.length, series: VISUAL_SERIES.length }, nextAssetNumber: 13, nextCampaignNumber: 2 });
// what the Creative Engine added, for updating a database that already holds the first seed
writeFileSync(out + '_manifest_visual.json', JSON.stringify(docs.filter((d) => /kb\/(SRC-CCE|SRC-IMG-DOCS|KB-VBR|KB-VIS|KB-VPSY)|assets\/AST-V|campaigns\/CMP-V|settings\/meta/.test(d.path)), null, 1));
writeFileSync(out + '_manifest.json', JSON.stringify(docs, null, 1));
console.log(docs.length, 'documents;', 'largest', Math.max(...docs.map((d) => JSON.stringify(d).length)));
