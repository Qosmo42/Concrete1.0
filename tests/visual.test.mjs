// Logic tests for the Creative Cognition Engine: prompt compilers, visual claim rules, seeded concepts, series, memory binding.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, PLATFORMS, CATEGORIES, FORMATS, STYLES, VDIMS, NEGATIVES, PIXELS, compile, compileAll, specOf, promptSheet, frameSpec, ratioOf } from '../site/js/visual.js';
import { lint, lintAsset, contentHash } from '../site/js/governance.js';
import { retrieve, similarity } from '../site/js/retrieval.js';
import { TYPES, VREVISIONS } from '../site/js/types.js';
import { KB, PROOFS, SOURCES } from '../seed/kb.mjs';
import { VISUAL_SOURCES, VISUAL_BRAND, VISUAL_KB, VISUAL_ASSETS, VISUAL_SERIES } from '../seed/visual.mjs';

const NOW = new Date('2026-12-17'); const ALL_KB = [...SOURCES, ...KB, ...PROOFS, ...VISUAL_SOURCES, ...VISUAL_BRAND, ...VISUAL_KB];
const specs = VISUAL_ASSETS.map(specOf); const sec = (a, k) => a.sections.find((s) => s.key === k).value;
const scene = (s) => [s.subject, s.environment, s.composition, s.camera].join(' ');
const withSec = (a, k, v) => ({ ...a, sections: a.sections.map((s) => (s.key === k ? { ...s, value: v } : s)) });

test('V-01 OpenAI: only documented parameters, sizes the reference allows, exclusions inside the prompt', () => {
  for (const s of specs) { const c = compile(s, 'openai');
    assert.deepEqual(Object.keys(c.params).sort(), ['output_format', 'quality', 'size']); assert.ok(['low', 'medium', 'high', 'auto'].includes(c.params.quality)); assert.ok(['png', 'webp', 'jpeg'].includes(c.params.output_format));
    const [w, h] = c.params.size.split('x').map(Number); assert.equal(w % 16, 0); assert.equal(h % 16, 0); assert.ok(w / h >= 1 / 3 && w / h <= 3); assert.ok(w <= 3840 && h <= 3840 && w * h <= 3840 * 2160);
    assert.ok(Math.abs(w / h - c.pixels[0] / c.pixels[1]) < 0.02, 'flexible size keeps the platform ratio'); assert.ok(w >= c.pixels[0], 'not smaller than the final artwork');
    assert.ok(c.prompt.length <= 32000); assert.match(c.prompt, /Must not appear:/); assert.doesNotMatch(c.prompt, /(^|\s)--[a-z]/); assert.equal(c.negative, null);
    assert.ok(c.notes.some((n) => /1024x1024|1536x1024|1024x1536/.test(n)), 'names a fixed-size fallback'); }
});
test('V-02 Midjourney: parameters last, nothing after them, only flags found on the parameter page, no guessed version or ranges', () => {
  const allowed = ['--ar', '--raw', '--no'];
  for (const s of specs) { const c = compile(s, 'midjourney'); const i = c.prompt.indexOf(' --'); assert.ok(i > 0);
    const tail = c.prompt.slice(i); const flags = [...tail.matchAll(/--[a-z]+/g)].map((m) => m[0]); for (const f of flags) assert.ok(allowed.includes(f), f);
    assert.doesNotMatch(c.prompt.slice(0, i), /--/); assert.match(tail, /--ar \d+:\d+( |$)/); assert.doesNotMatch(tail, /--(v|version|stylize|s|chaos|c|seed|q)\b/);
    assert.match(tail, /--no [a-z ,-]+$/, 'the --no list is the last thing in the prompt'); assert.doesNotMatch(c.prompt, /\n/); }
  assert.equal(compile({ ...specs[0], format: '1.91:1 link image' }, 'midjourney').params['--ar'], '191:100', 'aspect ratios are whole numbers');
});
test('V-03 FLUX: width and height only, no exclusion syntax, every library exclusion becomes a description', () => {
  for (const s of specs) { const c = compile(s, 'flux'); assert.deepEqual(Object.keys(c.params).sort(), ['height', 'width']);
    assert.ok(c.params.width >= 256 && c.params.width <= 6256 && c.params.height >= 256 && c.params.height <= 6256); assert.deepEqual([c.params.width, c.params.height], c.pixels);
    assert.equal(c.negative, null); assert.doesNotMatch(c.prompt, /--|negative prompt|Must not appear/i); assert.equal(c.warnings.length, 0, 'seeded concepts use only library exclusions');
    assert.match(c.prompt, /Every wall, sign panel, vehicle and equipment surface is blank and unmarked/); }
  const odd = compile({ ...specs[0], negatives: '- No purple elephants' }, 'flux'); assert.equal(odd.warnings.length, 1); assert.match(odd.warnings[0], /purple elephants/);
});
test('V-04 Imagen: one of five documented ratios, documented sizes and counts, a crop note when the platform shape is unsupported', () => {
  for (const s of specs) { const c = compile(s, 'imagen'); assert.ok(['1:1', '3:4', '4:3', '9:16', '16:9'].includes(c.params.aspectRatio)); assert.ok(['1K', '2K'].includes(c.params.imageSize)); assert.ok(c.params.numberOfImages >= 1 && c.params.numberOfImages <= 4);
    assert.ok(!('negativePrompt' in c.params) && !('negative_prompt' in c.params)); if (c.ratio !== c.params.aspectRatio) assert.ok(c.notes.some((n) => n.includes('crop to ' + c.ratio))); }
  assert.equal(compile({ ...specs[0], format: '4:5' }, 'imagen').params.aspectRatio, '3:4'); assert.equal(compile({ ...specs[0], format: '1.91:1' }, 'imagen').params.aspectRatio, '16:9'); assert.equal(compile({ ...specs[0], format: '9:16 story' }, 'imagen').params.aspectRatio, '9:16');
});
test('V-05 no model is ever sent the company name, a web address, the headline or a caption', () => {
  for (const a of VISUAL_ASSETS) for (const c of compileAll(specOf(a))) { assert.doesNotMatch(c.prompt, /supreme roofing|supremeroofingus|https?:|\.com\b|\(\d{3}\)/i, `${a.id} ${c.model}`);
    for (const k of ['headline', 'caption_instagram', 'caption_tiktok', 'caption_youtube', 'cta', 'hashtags']) assert.ok(!c.prompt.includes(sec(a, k)), `${a.id} ${c.model} leaks ${k}`); }
});
test('V-06 one brief, four different prompts: the compilers adapt structure, not just size', () => {
  const [o, m, f, i] = compileAll(specs[0]); assert.match(o.prompt, /^Create one photographic image/); assert.match(o.prompt, /\nSubject: /); assert.ok(o.prompt.split('\n').length > 8, 'OpenAI gets labelled lines');
  assert.ok(!m.prompt.includes('Subject:'));
  assert.notEqual(f.prompt, m.prompt); assert.notEqual(f.prompt, i.prompt, 'FLUX and Imagen order their sentences differently'); assert.notDeepEqual(f.params, i.params); for (const c of [m, f, i]) assert.ok(c.prompt.startsWith(specs[0].subject.slice(0, 40)), c.model + ' leads with the subject');
  const v7 = specOf(VISUAL_ASSETS.find((a) => a.id === 'AST-V07')); assert.match(compile(v7, 'flux').prompt, /#8d1203/, 'FLUX keeps the brand HEX code'); for (const id of ['openai', 'midjourney', 'imagen']) { const c = compile(v7, id); assert.doesNotMatch(c.prompt, /#[0-9a-f]{6}/i, id + ' gets a colour name, not a code that could be drawn as text'); assert.match(c.prompt, /deep brick-red tone/); }
  assert.match(compile(specOf(VISUAL_ASSETS.find((a) => a.id === 'AST-V05')), 'openai').prompt, /^Create one illustrated image/, 'a rendering is not called a photograph');
  // the same concept on four platform shapes gives four different parameter sets per model
  for (const id of Object.keys(MODELS)) { const set = new Set(['4:5 vertical', '1:1 square', '9:16 story', '1.91:1 link'].map((fmt) => JSON.stringify(compile({ ...specs[0], format: fmt }, id).params))); assert.ok(set.size >= (id === 'imagen' ? 3 : 4), id); }
});
test('V-07 ten seeded concepts are genuinely different: styles, audiences, categories, scenes, headlines', () => {
  assert.equal(VISUAL_ASSETS.length, 10); assert.equal(new Set(VISUAL_ASSETS.map((a) => a.variant)).size, 8, 'all eight styles are used'); assert.ok(new Set(VISUAL_ASSETS.map((a) => a.audience)).size >= 4); assert.equal(new Set(VISUAL_ASSETS.map((a) => a.category)).size, 10);
  assert.equal(new Set(VISUAL_ASSETS.map((a) => sec(a, 'headline'))).size, 10); assert.ok(new Set(VISUAL_ASSETS.map((a) => a.creativeFormat)).size >= 6);
  for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) assert.ok(similarity(scene(specs[i]), scene(specs[j])) < 0.2, `${VISUAL_ASSETS[i].id} and ${VISUAL_ASSETS[j].id} describe similar scenes`);
  for (const a of VISUAL_ASSETS) { assert.deepEqual(a.sections.map((s) => s.key), TYPES.visual.sections.map((s) => s.key)); for (const s of a.sections) assert.ok(s.value.trim().length > 3, `${a.id} ${s.key} is empty`);
    assert.ok(STYLES.some((x) => x[0] === a.variant)); assert.ok(CATEGORIES.includes(a.category), a.category); assert.ok(FORMATS.includes(a.creativeFormat), a.creativeFormat); assert.ok(PIXELS[ratioOf(sec(a, 'format'))]); }
});
test('V-08 every seeded concept passes the claim checker and carries the illustration disclosure', () => {
  for (const a of VISUAL_ASSETS) { const g = lintAsset(a, PROOFS, NOW); assert.equal(g.blocks, 0, `${a.id}: ${JSON.stringify(g.findings.filter((f) => f.severity === 'block').map((f) => [f.ruleId, f.match]))}`); assert.equal(g.warns, 0, `${a.id}: ${JSON.stringify(g.findings.filter((f) => f.severity === 'warn').map((f) => [f.ruleId, f.match]))}`);
    assert.match(sec(a, 'publishing'), /Never caption, tag or present the image as a Supreme Roofing project/); assert.doesNotMatch(sec(a, 'subject') + sec(a, 'environment'), /\b(face|smil|handshake)/i);
    for (const k of ['caption_instagram', 'caption_tiktok', 'caption_youtube', 'headline']) assert.doesNotMatch(sec(a, k), /\d+\s?%|\bwarrant(?:y|ies)\b|guarantee|insurance|claim\b|\$\d/i, `${a.id} ${k}`); }
  const captions = VISUAL_ASSETS.map((a) => sec(a, 'caption_youtube')); const selling = captions.filter((c) => /free inspection|request|contact us|call us/i.test(c)).length; assert.ok(selling <= 3, 'most captions teach or build authority instead of selling');
});
test('V-09 visual claim rules: text and logos, real-work claims, badges, captions; exclusion lines are not findings', () => {
  const a = VISUAL_ASSETS[0]; const blocks = (x) => lintAsset(x, PROOFS, NOW).findings.filter((f) => f.severity === 'block').map((f) => f.ruleId);
  assert.deepEqual(blocks(withSec(a, 'subject', 'A warehouse with a sign that says Supreme Roofing on the wall.')).filter((r) => r === 'V-TEXT').length > 0, true);
  assert.ok(blocks(withSec(a, 'composition', 'The company logo sits in the top corner.')).includes('V-TEXT'));
  assert.ok(blocks(withSec(a, 'subject', 'Our crew finishing a completed project for a real customer.')).includes('V-PROJECT'));
  assert.ok(blocks(withSec(a, 'space', 'A certification badge in the lower right.')).includes('V-BADGE'));
  assert.ok(blocks(withSec(a, 'caption_youtube', 'Our latest project in Schaumburg, finished last week.')).includes('V-CAPTION'));
  assert.ok(blocks(withSec(a, 'caption_instagram', 'Before and after. What a difference.')).includes('V-CAPTION'));
  assert.ok(blocks(withSec(a, 'headline', 'Every roof comes with a 25-year warranty.')).includes('G-WARRANTY'), 'public text on a visual is checked like any other copy');
  assert.deepEqual(blocks(withSec(a, 'negatives', '- No signage, lettering or logo anywhere\n- Never a certification badge')), [], 'naming something in order to forbid it is not a finding');
  assert.deepEqual(lint('A sign that says Supreme Roofing.', PROOFS, NOW).filter((f) => f.ruleId.startsWith('V-')), [], 'visual rules never fire on ordinary copy');
  assert.deepEqual(blocks(withSec(VISUAL_ASSETS[7], 'subject', sec(VISUAL_ASSETS[7], 'subject'))), [], 'hail education concept describes ice, not damage');
});
test('V-10 series: one shared visual system in every frame, compositions that differ, clean compile for all four models', () => {
  const s = VISUAL_SERIES[0]; assert.equal(s.kind, 'series'); assert.equal(s.frames.length, 5); assert.deepEqual(s.frames.map((f) => f.n), [1, 2, 3, 4, 5]); assert.match(s.note, /No image has been generated/);
  for (const id of Object.keys(MODELS)) { const ps = s.frames.map((f) => compile(frameSpec(s, f), id));
    for (const p of ps) { assert.equal(p.warnings.length, 0); assert.ok(p.prompt.includes(s.system.lighting.replace(/\.$/, '')), `${id}: lighting is shared`); assert.ok(p.prompt.includes(s.system.color.split('.')[0]), `${id}: colour is shared`); assert.ok(p.prompt.includes(s.system.texture.replace(/\.$/, ''))); }
    assert.equal(new Set(ps.map((p) => JSON.stringify(p.params))).size, 1, `${id}: every frame has the same parameters`); assert.equal(new Set(ps.map((p) => p.prompt)).size, 5); }
  const comp = s.frames.map((f) => `${f.composition} ${f.camera} ${f.subject}`); for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) assert.ok(similarity(comp[i], comp[j]) < 0.5, `frames ${i + 1} and ${j + 1} are composed alike`);
  assert.equal(new Set(s.frames.map((f) => f.role)).size, 5); for (const f of s.frames) assert.deepEqual(lint(f.headline + '\n' + s.caption, PROOFS, NOW).filter((x) => x.severity === 'block'), []);
});
test('V-11 an approval covers the chosen picture: selecting a final image changes the content hash, a candidate does not', () => {
  const a = VISUAL_ASSETS[0]; const h0 = contentHash(a); assert.equal(contentHash({ ...a, images: [{ id: 'img1', status: 'candidate' }] }), h0);
  const h1 = contentHash({ ...a, images: [{ id: 'img1', status: 'final' }] }); assert.notEqual(h1, h0); assert.notEqual(contentHash({ ...a, images: [{ id: 'img2', status: 'final' }] }), h1); assert.equal(contentHash({ ...a, images: [{ id: 'img1', status: 'rejected' }] }), h0);
});
test('V-12 exclusion library: "No people" is not turned into a sentence about hands; Midjourney terms are deduplicated', () => {
  const c = compile({ ...specs[0], negatives: '- No people\n- No people\n- No generated lettering, signage, logos, phone numbers or watermarks' }, 'flux'); assert.match(c.prompt, /The scene is unoccupied/); assert.doesNotMatch(c.prompt, /five fingers/);
  const m = compile({ ...specs[0], negatives: '- No people\n- No people' }, 'midjourney'); assert.equal(m.params['--no'], 'people, hands');
  const h = compile({ ...specs[0], negatives: '- No duplicated workers, malformed hands or distorted faces' }, 'imagen'); assert.match(h.prompt, /five fingers/);
  for (const n of NEGATIVES) { assert.ok(n.re.test(n.text), n.id + ' matches its own wording'); assert.ok(n.pos.length > 10 && !/^(?:no|there (?:is|are) no)\b/i.test(n.pos), n.id + ' has a positive description'); }
});
test('V-13 format parsing and platform shapes', () => {
  assert.equal(ratioOf('4:5 vertical, 1080 x 1350.'), '4:5'); assert.equal(ratioOf('1080x1920'), '9:16'); assert.equal(ratioOf(''), '4:5'); assert.equal(ratioOf('1.91:1 link image'), '1.91:1'); assert.equal(ratioOf('1:1 square, 1080 x 1080'), '1:1');
  for (const p of Object.values(PLATFORMS)) for (const f of p.formats) assert.ok(PIXELS[f[0]], f[0]); assert.equal(CATEGORIES.length, 30); assert.equal(FORMATS.length, 15); assert.equal(STYLES.length, 8); assert.equal(VDIMS.length, 10); assert.equal(VREVISIONS.length, 6);
});
test('V-14 retrieval for a visual brief brings roofing reference and the image rules; visual reference stays out of scripts', () => {
  const r = retrieve(ALL_KB, { type: 'visual', request: 'aerial of an industrial distribution roof with TPO seams', audience: 'facility_director', service: 'industrial' }, { limit: 14 });
  for (const id of ['KB-RULE-01', 'KB-VBR-01', 'KB-VBR-02', 'KB-VBR-03', 'KB-VIS-07']) assert.ok(r.ids.includes(id), id + ' missing: ' + r.ids.join(','));
  assert.ok(r.ids.filter((x) => x.startsWith('KB-VIS')).length >= 2);
  const s = retrieve(ALL_KB, { type: 'script', request: 'appointment setter script for a property manager about a TPO roof inspection', audience: 'property_manager', service: 'inspection' }, { limit: 16 });
  assert.deepEqual(s.ids.filter((x) => /^KB-(VIS|VPSY|VBR)/.test(x)), []);
});
test('V-15 knowledge and model records are honest about their standing', () => {
  const ids = ALL_KB.map((k) => k.id); assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  for (const k of VISUAL_KB) assert.equal(k.evidence, 'GENERAL', k.id + ' is general knowledge, not a Supreme fact');
  for (const k of VISUAL_BRAND) { assert.ok(['REQUIREMENT', 'PROPOSED'].includes(k.evidence)); if (k.evidence === 'REQUIREMENT') assert.deepEqual(k.sources, ['SRC-CCE']); else assert.match(k.body, /^Proposed in this build, not approved\./); }
  for (const a of VISUAL_ASSETS) for (const ref of a.kbRefs) assert.ok(ids.includes(ref), `${a.id} cites ${ref}`);
  for (const [id, m] of Object.entries(MODELS)) { assert.match(m.checked, /^2026-12-\d\d$/); assert.match(m.source, /^https:\/\//); assert.ok(m.facts.length >= 3 && m.unverified.length >= 1, id + ' lists what was and was not found'); }
});
test('V-16 prompt sheet export covers all four models and keeps exact text for the layout stage', () => {
  const md = promptSheet(VISUAL_ASSETS[0]); for (const m of Object.values(MODELS)) assert.ok(md.includes('## ' + m.label)); assert.match(md, /Prompts only: no image has been generated/); assert.ok(md.includes('## Exact text for the layout stage')); assert.ok(md.trim().endsWith(sec(VISUAL_ASSETS[0], 'headline')));
});
