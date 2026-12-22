import test from 'node:test';
import assert from 'node:assert/strict';
import { lint, lintAsset, newClaims, contentHash, assetText, RULES } from '../site/js/governance.js';
import { retrieve, search, similarity, diffLines, abVerdict, expand } from '../site/js/retrieval.js';
import { TYPES, DIMENSIONS } from '../site/js/types.js';
import { KB, SOURCES, PROOFS } from '../seed/kb.mjs';
import { SALES_ASSETS } from '../seed/assets-sales.mjs';
import { MARKETING_ASSETS, CAMPAIGNS } from '../seed/assets-marketing.mjs';

const proofs = PROOFS.map((p) => ({ id: p.id, kind: p.kindOf, status: p.status, phrases: p.phrases, expires: p.expires }));
const ALL = [...SALES_ASSETS, ...MARKETING_ASSETS];
const ids = (fs) => fs.map((f) => f.ruleId);

test('GOV-01 scenario 7: unsupported warranty and unverified geography are blocked with a request for evidence', () => {
  const text = 'Every roof we install comes with a 25-year no-leak warranty. Now serving all of Texas and the Midwest.';
  const fs = lint(text, proofs);
  const w = fs.find((f) => f.ruleId === 'G-WARRANTY');
  assert.equal(w.severity, 'block'); assert.match(w.match, /25-year no-leak warranty/i); assert.match(w.ask, /warranty terms/i);
  const tx = fs.find((f) => f.ruleId === 'G-GEO' && /Texas/.test(f.match)); assert.equal(tx.severity, 'block'); assert.match(tx.ask, /service territory/i);
  const mw = fs.find((f) => f.ruleId === 'G-GEO' && /Midwest/.test(f.match)); assert.equal(mw.severity, 'warn'); assert.equal(mw.proofId, 'PRF-GEO-02');
});

test('GOV-02 scenario 7: approved evidence in the proof register clears the same claims', () => {
  const text = 'Every roof we install comes with a 25-year no-leak warranty. Now serving all of Texas.';
  const withProof = [...proofs, { id: 'PRF-W', kind: 'warranty', status: 'approved', phrases: ['25-year no-leak warranty'] }, { id: 'PRF-T', kind: 'geography', status: 'approved', phrases: ['Texas'] }];
  assert.deepEqual(lint(text, withProof).filter((f) => f.severity === 'block'), []);
});

test('GOV-03 an expired proof no longer clears a claim', () => {
  const p = [{ id: 'PRF-W', kind: 'warranty', status: 'approved', phrases: ['2-year workmanship warranty'], expires: '2026-01-01' }];
  assert.equal(lint('Backed by a 2-year workmanship warranty.', p, new Date('2026-12-17'))[0].severity, 'block');
  assert.deepEqual(lint('Backed by a 2-year workmanship warranty.', [{ ...p[0], expires: '2027-06-01' }], new Date('2026-12-17')), []);
});

test('GOV-04 insurance promises, adjuster positioning, asserted damage and urgency cannot be unlocked', () => {
  const cases = { 'G-INSURANCE': ['Your insurance will pay for the whole thing.', 'We will handle your claim from start to finish.', 'It is basically a free roof.', 'We can cover your deductible.'], 'G-ADJUSTER': ['Our adjusters meet with your carrier.', 'We negotiate with your insurance company.'], 'G-DAMAGE': ['Your roof was damaged in the June storm.', 'You probably have hail damage.'], 'G-URGENCY': ['Act now, only 3 spots left this week.', "Don't wait until it's too late."] };
  const everything = Object.values(RULES).map((r) => ({ id: 'X', kind: r.unlock || 'none', status: 'approved', phrases: ['insurance', 'claim', 'roof', 'adjusters', 'storm', 'spots'] }));
  for (const [rule, texts] of Object.entries(cases)) for (const t of texts) {
    const f = lint(t, everything).find((x) => x.ruleId === rule);
    assert.ok(f, `${rule} should fire on: ${t}`); assert.equal(f.severity, 'block'); assert.equal(f.unlock, null);
  }
});

test('GOV-05 published facts pass as information, not as blocks', () => {
  const fs = lint('Supreme Roofing, based in Palatine, Illinois. Fully Licensed & Insured. License# 104.018326. Free inspections with a detailed report.', proofs);
  assert.deepEqual(fs.filter((f) => f.severity === 'block' || f.severity === 'warn'), []);
  assert.ok(fs.some((f) => f.ruleId === 'G-GEO' && f.severity === 'info' && f.proofId === 'PRF-GEO-01'));
  assert.ok(fs.some((f) => f.ruleId === 'G-LICENSE' && f.severity === 'info'));
});

test('GOV-06 unverified statistics, credentials, testimonials, prices and response times are blocked', () => {
  const t = { 'G-STAT': 'With over 20 years of experience and 500+ roofs installed, we are #1.', 'G-CREDENTIAL': 'We are a GAF Master Elite certified contractor with an A+ rating.', 'G-TESTIMONIAL': '"They did a great job on our warehouse" - John Smith, of Acme Logistics', 'G-PRICE': 'Roofs from $4.50 per square foot with 0% financing.', 'G-SLA': 'Your report arrives within 24 hours, with same-day service available.' };
  for (const [rule, text] of Object.entries(t)) assert.ok(lint(text, proofs).some((f) => f.ruleId === rule && f.severity === 'block'), rule);
});

test('GOV-07 anti-generic language is flagged as a warning', () => {
  const fs = lint("Hi, how are you today? We are the premier roofing company offering top-notch quality and customer service for total peace of mind.", proofs);
  assert.ok(ids(fs).includes('G-SUPERLATIVE')); assert.ok(ids(fs).includes('G-CLICHE'));
  assert.ok(fs.every((f) => f.severity !== 'block'));
});

test('GOV-08 the approved Roofing and Adjusting sentence passes with an information note only', () => {
  const s = KB.find((k) => k.id === 'KB-BND-03').body.split('\n')[0];
  const fs = lint(s, proofs);
  assert.deepEqual(fs.filter((f) => f.severity === 'block'), []);
  assert.ok(fs.some((f) => f.ruleId === 'G-ADJ-REF' && f.severity === 'info'));
});

test('GOV-09 every seeded asset passes governance with zero blocking findings', () => {
  for (const a of ALL) {
    const r = lintAsset(a, proofs);
    assert.equal(r.blocks, 0, `${a.id} blocked: ` + r.findings.filter((f) => f.severity === 'block').map((f) => `${f.section}/${f.ruleId}/"${f.match}"`).join('; '));
  }
});

test('GOV-10 seeded assets carry no anti-generic warnings in customer-facing sections', () => {
  for (const a of ALL) {
    const w = lintAsset(a, proofs).findings.filter((f) => f.severity === 'warn');
    assert.deepEqual(w.map((f) => `${a.id}/${f.section}/${f.ruleId}/"${f.match}"`), []);
  }
});

test('GOV-11 scenario 8: the weak original is blocked on many rules; the revision is clean and adds no claims', () => {
  const a = SALES_ASSETS.find((x) => x.id === 'AST-0012');
  const v1 = { title: a.title, sections: a.priorVersions[0].sections };
  const r1 = lintAsset(v1, proofs);
  const rules = new Set(r1.findings.filter((f) => f.severity === 'block').map((f) => f.ruleId));
  for (const need of ['G-WARRANTY', 'G-INSURANCE', 'G-DAMAGE', 'G-URGENCY', 'G-STAT', 'G-SLA']) assert.ok(rules.has(need), 'v1 should trip ' + need);
  assert.ok(r1.findings.some((f) => f.ruleId === 'G-GEO' && /Midwest/.test(f.match)));
  assert.ok(r1.findings.some((f) => f.ruleId === 'G-CLICHE' && /how are you today/i.test(f.match)));
  assert.equal(lintAsset(a, proofs).blocks, 0);
  const kbText = KB.map((k) => k.body).join('\n');
  const added = newClaims(assetText(v1), assetText(a), kbText).filter((x) => !/^\[|^(REP|CUSTOMER|NOTE|NEVER)$/.test(x));
  assert.deepEqual(added.filter((x) => /\d/.test(x)), [], 'no new numbers');
});

test('GOV-12 newClaims reports numbers and names introduced by a revision', () => {
  const added = newClaims('We inspect roofs for free.', 'We inspect roofs for free and have served 400 buildings with Carlisle systems.', '');
  assert.ok(added.includes('400')); assert.ok(added.includes('Carlisle'));
});

test('GOV-13 an approval binds to exact content: the hash changes when one character changes', () => {
  const a = ALL[0]; const b = structuredClone(a); b.sections[3].value += '.';
  assert.notEqual(contentHash(a), contentHash(b)); assert.equal(contentHash(a), contentHash(structuredClone(a)));
});

test('GOV-14 staff guidance sections (what not to say) do not block, and quoted counter-examples are skipped', () => {
  const a = { title: 't', sections: [{ key: 'do_not_say', value: '- NEVER: "insurance will pay for it"\n- NEVER: any warranty' }, { key: 'opening', value: 'NEVER: Your roof was damaged.\nREP: Hello.' }] };
  assert.equal(lintAsset(a, proofs).blocks, 0);
});

test('KB-01 the knowledge base is well formed and every item names its evidence class', () => {
  const classes = new Set(['VERIFIED', 'PUBLIC', 'REQUIREMENT', 'CURRENT', 'DECISION', 'PROPOSED', 'GENERAL', 'UNKNOWN']);
  const seen = new Set();
  for (const it of [...SOURCES, ...KB, ...PROOFS]) { assert.ok(classes.has(it.evidence), it.id); assert.ok(!seen.has(it.id), 'duplicate ' + it.id); seen.add(it.id); assert.ok(it.title && it.body, it.id); }
  for (const it of KB) for (const s of it.sources || []) assert.ok(seen.has(s), `${it.id} cites missing ${s}`);
  for (const a of ALL) for (const r of a.kbRefs) assert.ok(seen.has(r), `${a.id} cites missing ${r}`);
  for (const a of ALL) { const t = TYPES[a.type]; assert.ok(t, a.type); assert.deepEqual(a.sections.map((s) => s.key), t.sections.map((s) => s.key), a.id + ' section order'); }
  assert.equal(DIMENSIONS.length, 12);
});

test('KB-02 no knowledge item of class GENERAL or PROPOSED is phrased as a Supreme track record', () => {
  for (const it of KB.filter((k) => ['GENERAL', 'PROPOSED'].includes(k.evidence) && k.kind !== 'objection')) assert.ok(!/\bwe have (installed|completed|served)\b|\bour customers say\b/i.test(it.body), it.id);
});

test('RET-01 a setter script for a property manager retrieves the persona, the insurance boundary, the conversion rule and the phone voice', () => {
  const r = retrieve(KB, { type: 'script', audience: 'property_manager', service: 'inspection', channel: 'phone', request: 'appointment setter script for a property management company commercial roofing' });
  for (const id of ['KB-PER-01', 'KB-BND-02', 'KB-PROC-01', 'KB-VOICE-05', 'KB-RULE-01', 'KB-ID-01']) assert.ok(r.ids.includes(id), 'missing ' + id + ' in ' + r.ids.join(','));
  assert.ok(!r.ids.includes('KB-PER-08'), 'homeowner persona should not be retrieved');
  assert.ok(r.context.includes('[KB-PER-01]'));
});

test('RET-02 an industrial presentation retrieves the facility persona and site-coordination knowledge', () => {
  const r = retrieve(KB, { type: 'presentation', audience: 'facility_director', service: 'industrial', request: 'presentation for an industrial facility director about operational continuity, maintenance and capital planning' });
  for (const id of ['KB-PER-04', 'KB-IND-09', 'KB-IND-06', 'KB-SVC-02', 'KB-BND-01']) assert.ok(r.ids.includes(id), 'missing ' + id);
});

test('RET-03 search finds assets by synonym, and near-duplicates score high', () => {
  const recs = ALL.map((a) => ({ id: a.id, title: a.title, text: assetText(a), tags: a.tags }));
  assert.equal(search(recs, 'PM already has a vendor')[0].record.id, 'AST-0002');
  assert.ok(search(recs, 'deck for plant uptime').slice(0, 2).some((x) => x.record.id === 'AST-0010'));
  assert.ok(expand('tpo').has('membrane'));
  const t = assetText(ALL[0]);
  assert.ok(similarity(t, t + ' One more sentence.') > 0.95); assert.ok(similarity(t, assetText(ALL[5])) < 0.2);
});

test('RET-04 version diff marks added and removed lines', () => {
  const d = diffLines('a\nb\nc', 'a\nB\nc\nd');
  assert.deepEqual(d.map((x) => x.t + x.s), ['=a', '-b', '+B', '=c', '+d']);
});

test('EXP-01 no winner is declared from an insufficient sample', () => {
  assert.equal(abVerdict({ n: 40, x: 6 }, { n: 38, x: 2 }).verdict, 'insufficient');
  assert.equal(abVerdict({ n: 400, x: 40 }, { n: 400, x: 38 }).verdict, 'no_difference');
  assert.equal(abVerdict({ n: 1000, x: 90 }, { n: 1000, x: 50 }).verdict, 'a');
});

test('SEED-01 the campaign family covers email, social, landing page, phone, print and presentation with no shared sentences', () => {
  const fam = ALL.filter((a) => a.campaignId === CAMPAIGNS[0].id && a.type !== 'campaign');
  assert.deepEqual([...new Set(fam.map((a) => a.type))].sort(), ['directmail', 'email', 'landing', 'presentation', 'script', 'social']);
  for (let i = 0; i < fam.length; i++) for (let j = i + 1; j < fam.length; j++) {
    const s = similarity(assetText(fam[i]), assetText(fam[j]));
    assert.ok(s < 0.12, `${fam[i].id} and ${fam[j].id} overlap ${s.toFixed(2)}`);
  }
});
