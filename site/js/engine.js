// Generation pipeline: interpret -> retrieve -> strategy and concepts -> draft -> check -> critique -> improve.
// The model is reached through one small provider object {text(prompt, opts), json(prompt, opts)}, so the
// provider can be replaced without touching prompts or callers. In the page the provider is the platform's
// "sample" capability; nothing here is specific to it.
import { TYPES, AUDIENCES, SERVICES, DIMENSIONS, audienceLabel, serviceLabel } from './types.js';
import { retrieve } from './retrieval.js';
import { lintAsset, newClaims, assetText } from './governance.js';
import { VDIMS, STYLES, CATEGORIES, PLATFORMS } from './visual.js';

let provider = null;
export const setProvider = (p) => { provider = p; };
export const hasProvider = () => !!provider;
export function sampleProvider(sample) {
  return {
    name: 'claude-sample',
    text: async (prompt, o = {}) => (await sample(prompt, { modelTier: o.tier || 'default', onText: o.onText, signal: o.signal, cache: false, fn: o.fn })).text,
    json: (prompt, o = {}) => sample.json(prompt, { modelTier: o.tier || 'default', signal: o.signal, cache: false, fn: o.fn }),
    search: async (prompt, o = {}) => sample(prompt, { modelTier: 'default', webSearch: true, signal: o.signal, cache: false, onText: o.onText, fn: o.fn }),
  };
}

export const ERR = {
  not_granted: 'Claude is not allowed for this page in this view, so generation is off. Everything else still works.',
  rate_limited: 'Too many requests or a usage limit was reached. Wait a little, then try again.',
  session_expired: 'Your session has expired. Sign in again and retry.',
  refused: 'The request was declined. Change what it asks for and try again.',
  invalid_json: 'The reply could not be read as structured data. Try again.',
  cancelled: 'Stopped.',
  sampling_disabled: 'Claude is not available for this account.',
  empty_completion: 'No text came back. Ask for less at once and try again.',
};
export const errText = (e) => ERR[e && e.code] || (e && e.message) || 'Something went wrong while generating. Try again.';

const HARD = `HARD RULES. An automatic checker rejects any draft that breaks them.
1. Use only company facts from KNOWLEDGE below. If a needed fact is missing, write a bracketed placeholder such as [Insert verified project example] instead of inventing it.
2. Never state or imply: any warranty or guarantee; years in business, project counts, ratings or percentages; certifications or manufacturer status; named customers, testimonials or case studies; prices, discounts or financing; response-time or schedule promises ("within 24 hours", "same day"); service territory beyond "based in Palatine, Illinois" and "Illinois".
3. Supreme Roofing is the roofing contractor. Never give insurance, policy or claim advice, never predict what a carrier will do, never say or imply a property has storm damage. If insurance must be mentioned, use only the approved sister-company language in KNOWLEDGE.
4. No manufactured urgency or scarcity, no fear framing, no pressure.
5. No empty claims of excellence ("best", "premier", "top-rated", "quality and customer service") and no stock phrases ("peace of mind", "look no further", "reach out", "in today's world", "how are you today").
6. Write for the one reader named in the brief, in the voice profile given. A phone script is spoken English. An executive piece leads with the decision. A facility piece is operational.
7. Use plain hyphens and commas, never em dashes. No emoji.`;

const preamble = (ctx) => `You are the writing engine inside the Supreme Roofing Sales and Marketing Studio. You write for Supreme Roofing, a roofing contractor based in Palatine, Illinois, United States.

${HARD}

KNOWLEDGE. Each item has an id and an evidence class. VERIFIED and PUBLIC items may be stated. REQUIREMENT and CURRENT items describe the intended or described process and may be used to explain how things work, without adding promises. PROPOSED and GENERAL items inform your thinking and are never presented as Supreme's track record. UNKNOWN items tell you what must not be claimed.

${ctx}`;

const briefText = (b) => `BRIEF
Material: ${TYPES[b.type] ? TYPES[b.type].label : b.type}${b.variant ? ' (' + b.variant + ')' : ''}
Reader: ${audienceLabel(b.audience)}
Subject: ${serviceLabel(b.service)}
Request in the user's words: ${b.request || '(none given)'}${b.objective ? '\nObjective: ' + b.objective : ''}${b.action ? '\nDesired action: ' + b.action : ''}`;

const schemaText = (type) => {
  const t = TYPES[type];
  return t.sections.map((s) => `=== ${s.key} ===\n(${s.label}${s.hint ? ': ' + s.hint : ''}${s.fmt === 'dialogue' ? ' Lines begin with REP:, CUSTOMER: or NOTE:' : s.fmt === 'list' ? ' One item per line, each starting with "- "' : s.fmt === 'slides' ? ' Each slide starts with "## N. Title", then bullet lines, then "NOTES:" and what the presenter says' : ''})`).join('\n');
};
const formatRule = (type) => `OUTPUT FORMAT. Plain text only. Start with a line "=== title ===" followed by a short working title. Then every section below, in this order, each introduced by its exact "=== key ===" line. No commentary before, between or after. Finish with "=== memorable ===" and one sentence naming the single thing in this piece a reader would remember tomorrow.
${schemaText(type)}
=== memorable ===`;

// Parse the delimiter format back into sections. Tolerant of missing sections so a truncated reply still yields a usable draft.
export function parseSections(type, text) {
  const t = TYPES[type]; const got = {};
  const re = /^===\s*([a-z_]+)\s*===\s*$/gim; let m, last = null, lastIdx = 0;
  while ((m = re.exec(text))) { if (last) got[last] = text.slice(lastIdx, m.index).trim(); last = m[1].toLowerCase(); lastIdx = re.lastIndex; }
  if (last) got[last] = text.slice(lastIdx).trim();
  const sections = t.sections.map((s) => ({ key: s.key, value: (got[s.key] || '').replace(/\u2014/g, ', ').replace(/\u2013/g, '-') }));
  const missing = sections.filter((s) => !s.value).map((s) => s.key);
  return { title: (got.title || '').split('\n')[0].trim(), sections, memorable: (got.memorable || '').trim(), missing };
}

export function context(kb, brief) { return retrieve(kb, brief, { limit: brief.type === 'campaign' || brief.type === 'presentation' ? 20 : 16 }); }

// 1. Understand a plain-language request.
export async function interpret(request, o = {}) {
  const types = Object.entries(TYPES).map(([k, v]) => `${k} (${v.label}; variants: ${v.variants.slice(0, 8).join(', ')})`).join('\n');
  const v = await provider.json(`Classify this request for a roofing company's sales and marketing studio. Reply with only a JSON object:
{"type": one of [${Object.keys(TYPES).join(', ')}], "variant": string from that type's variants or "", "audience": one of [${AUDIENCES.map((a) => a[0]).join(', ')}], "service": one of [${SERVICES.map((a) => a[0]).join(', ')}], "objective": one sentence, "action": the one thing the reader should do, "package": array of additional types if the user asked for a package of several materials else [], "missing": array of up to 3 facts you would need from the company that the request assumes}

TYPES
${types}

REQUEST
${request}`, { tier: 'quick', signal: o.signal, fn: 'interpret' });
  const type = TYPES[v.type] ? v.type : 'onepager';
  return { request, type, variant: TYPES[type].variants.includes(v.variant) ? v.variant : TYPES[type].variants[0], audience: AUDIENCES.some((a) => a[0] === v.audience) ? v.audience : 'commercial_owner', service: SERVICES.some((a) => a[0] === v.service) ? v.service : 'inspection', channel: TYPES[type].channel, objective: String(v.objective || ''), action: String(v.action || ''), package: (v.package || []).filter((x) => TYPES[x] && x !== type), missing: (v.missing || []).map(String).slice(0, 3) };
}

// 2. Strategy and three genuinely different concepts.
export async function concepts(brief, ctx, o = {}) {
  const v = await provider.json(`${preamble(ctx.context)}

${briefText(brief)}

TASK. Before any copy is written, set the strategy and propose three creative concepts that differ in strategic angle, not in adjectives. Choose three different angles from: educational, problem-aware, financial, operational, technical, relationship-driven, preventive, convenience-oriented, authority through evidence, experience-driven.
Reply with only a JSON object:
{"reader": what this reader cares about and currently believes, in two sentences, "insight": the one observation the piece is built on, "positioning": one sentence, "coreMessage": one sentence, "concepts": [{"name": short name, "angle": which angle, "hook": the opening line or headline as it would actually appear, "why": why it may resonate with this reader, "risk": how it could go wrong}, three of these]}`, { signal: o.signal, fn: 'concepts' });
  v.concepts = (v.concepts || []).slice(0, 3).map((c) => ({ name: String(c.name || ''), angle: String(c.angle || ''), hook: String(c.hook || ''), why: String(c.why || ''), risk: String(c.risk || '') }));
  return v;
}

// 2b. Cognitive Dossier: prepares buyer psychology, sharpens the brief, sets camera/scene direction,
// and proposes 3 distinct strategic lenses before full production begins.
export async function prepareBrief(brief, kb, memory = '', o = {}) {
  const ctx = context(kb, brief);
  const langRule = o.lang === 'es'
    ? 'Write buyerMindset, sharpBrief, angles[].name, and angles[].rationale in natural executive Spanish for the director. CRITICAL: Write angles[].hook STRICTLY in ' + (o.outLang === 'es' ? 'executive Spanish' : 'crisp American English (target Illinois buyer language)') + ', and write visualDirection in precise English for architectural photography engines.'
    : 'Write all fields in crisp executive American English.';
  const v = await provider.json(`${preamble(ctx.context)}
${memory ? '\nCREATIVE MEMORY (what this team approved or rejected previously)\n' + memory + '\n' : ''}

${briefText(brief)}

TASK. Act as Chief Strategist & Architectural Creative Director for Supreme Roofing (Palatine, Illinois · License #104.018326). Prepare a cognitive intelligence dossier before production.
${langRule}
Reply with ONLY a JSON object:
{
  "buyerMindset": "2 sharp sentences on what this specific commercial/industrial buyer worries about operationally, financially, and why generic contractor pitches fail them",
  "sharpBrief": "An elevated, concrete 2-3 sentence production brief expanding the user's request with real roofing physics (drains, seams, curbs, flashing, Illinois freeze-thaw) and zero unverified promises",
  "visualDirection": "2 sentences of architectural camera direction: exact commercial roof assembly, lighting hour, focal detail, lens feel, clean negative space, no faces, no text, no stock cliches",
  "angles": [
    {
      "name": "2-4 word strategic title",
      "lens": "Diagnostic | CapEx Control | Operational Continuity | Preventive Forensics | Executive Clarity",
      "hook": "Exact opening line or headline under 11 words, zero cliches, zero unverified claims",
      "rationale": "1 sentence explaining why this angle earns trust immediately"
    }
  ],
  "recommended": 0,
  "guardrails": ["3 short active compliance & brand rules governing this piece"]
}
Provide exactly 3 genuinely different angles.`, { signal: o.signal, fn: 'prepareBrief' });
  const angles = (v.angles || []).slice(0, 3).map((a, i) => ({
    idx: i,
    name: String(a.name || `Angle ${i + 1}`),
    lens: String(a.lens || 'Strategic'),
    hook: String(a.hook || ''),
    rationale: String(a.rationale || ''),
  }));
  const rec = Math.max(0, Math.min(Math.max(0, angles.length - 1), Number(v.recommended) || 0));
  return {
    buyerMindset: String(v.buyerMindset || ''),
    sharpBrief: String(v.sharpBrief || brief.request || ''),
    visualDirection: String(v.visualDirection || ''),
    angles,
    selectedAngle: rec,
    guardrails: (v.guardrails || []).map(String).slice(0, 4),
    kbRefs: ctx.ids,
    kbTitles: ctx.items.slice(0, 8).map((x) => ({ id: x.item.id, title: x.item.title, kind: x.item.kind, evidence: x.item.evidence || 'VERIFIED' })),
    at: new Date().toISOString(),
  };
}

// 3. Draft.
export async function draft(brief, ctx, strategy, concept, o = {}) {
  const t = TYPES[brief.type];
  const sib = (o.siblings || []).length ? `\nSIBLING MATERIALS in the same campaign already use these lines. Do not reuse their sentences; adapt the idea to this medium.\n${o.siblings.map((s) => '- ' + s).join('\n')}\n` : '';
  const strat = strategy ? `\nSTRATEGY\nReader: ${strategy.reader || ''}\nInsight: ${strategy.insight || ''}\nPositioning: ${strategy.positioning || ''}\nCore message: ${strategy.coreMessage || ''}${concept ? `\nChosen concept: ${concept.name} (${concept.angle}). Hook: ${concept.hook}` : ''}\n` : '';
  const text = await provider.text(`${preamble(ctx.context)}

${briefText(brief)}
${strat}${sib}${o.extra ? '\n' + o.extra + '\n' : ''}
RULES FOR THIS MATERIAL
${t.rules.map((r) => '- ' + r).join('\n')}

${formatRule(brief.type)}`, { tier: o.tier || 'default', onText: o.onText, signal: o.signal, fn: 'draft' });
  return parseSections(brief.type, text);
}

// Creative review for a visual: ten categories, each answered in words. A number alone is not accepted.
async function evaluateVisual(asset, brief, findings, o = {}) {
  const v = await provider.json(`You are a creative director reviewing a social media visual concept and its image-generation brief for Supreme Roofing, a roofing contractor in Palatine, Illinois. You did not write it. Reject generic, repetitive or visually weak ideas: a stock-style photo of a roofer on a roof is a failure.

${briefText(brief)}

AUTOMATIC CHECKER FINDINGS
${findings.filter((f) => f.severity !== 'info').map((f) => `- ${f.severity.toUpperCase()} ${f.label}: "${f.match}" in ${f.section}`).join('\n') || '- none'}

CONCEPT AND BRIEF
${assetText(asset).slice(0, 12000)}

Judge each category from 1 (fails) to 5 (excellent) and explain in one specific sentence that points at the brief: ${VDIMS.map(([k, l, q]) => `${k} (${q})`).join('; ')}. For "technical", check that the roofing described could physically exist on that building. For "platform", imagine it two inches wide on a phone.
Reply with only a JSON object:
{"scores": {${VDIMS.map(([k]) => `"${k}"`).join(', ')} each as {"score": number, "note": sentence}}, "genericLines": up to 3 phrases in the brief that are vague adjectives instead of things a camera could record, "memorable": the one thing a viewer would remember, or "nothing", "verdict": "pass" or "revise", "fixes": up to 5 concrete changes to the scene, most important first}`, { signal: o.signal, fn: 'evaluateVisual' });
  const scores = {}; for (const [k] of VDIMS) { const s = (v.scores || {})[k] || {}; scores[k] = { score: typeof s.score === 'number' ? Math.max(1, Math.min(5, Math.round(s.score))) : null, note: String(s.note || '') }; }
  const nums = Object.values(scores).map((s) => s.score).filter((x) => x != null);
  return { kind: 'visual', scores, genericLines: (v.genericLines || []).map(String).slice(0, 3), memorable: String(v.memorable || ''), verdict: v.verdict === 'pass' && nums.length && Math.min(...nums) >= 3 ? 'pass' : 'revise', fixes: (v.fixes || []).map(String).slice(0, 5), average: nums.length ? +(nums.reduce((x, y) => x + y, 0) / nums.length).toFixed(2) : null, at: new Date().toISOString(), by: provider.name };
}

// 4. Independent critique. The critic is told it did not write the piece.
export async function evaluate(asset, brief, findings, o = {}) {
  if (asset.type === 'visual') return evaluateVisual(asset, brief, findings, o);
  const dims = DIMENSIONS.map(([k, l]) => `"${k}"`).join(', ');
  const v = await provider.json(`You are an independent reviewer for Supreme Roofing, a roofing contractor in Palatine, Illinois. You did not write the piece below and you are paid to find what is weak in it. A technically correct but forgettable piece fails.

${briefText(brief)}

AUTOMATIC CHECKER FINDINGS (already detected; weigh them under credibility and compliance)
${findings.filter((f) => f.severity !== 'info').map((f) => `- ${f.severity.toUpperCase()} ${f.label}: "${f.match}" in ${f.section}`).join('\n') || '- none'}

PIECE
${assetText(asset).slice(0, 14000)}

Score each dimension from 1 (fails) to 5 (excellent). Score "visual" as null unless the piece has a designed layout. Dimensions: strategy (achieves the business outcome), audience (speaks to the actual reader), differentiation (could a competitor's name be swapped in?), credibility (every claim supported), psychology (understands the buyer's motivation without manipulation), persuasion (a real reason to act), naturalness (sounds human; for scripts, speakable), clarity, visual, brand (confident, direct, practical, no superlatives), conversion (next step clear), compliance (no unauthorised promise).
Reply with only a JSON object:
{"scores": {${dims} each as {"score": number or null, "note": one specific sentence quoting or pointing at the text}}, "genericLines": up to 4 exact lines from the piece that any roofer could have written, "memorable": the one thing a reader would remember tomorrow, or "nothing" , "verdict": "pass" or "revise", "fixes": up to 5 concrete instructions for a rewrite, most important first}`, { signal: o.signal, fn: 'evaluate' });
  const scores = {};
  for (const [k] of DIMENSIONS) { const s = (v.scores || {})[k] || {}; scores[k] = { score: typeof s.score === 'number' ? Math.max(1, Math.min(5, Math.round(s.score))) : null, note: String(s.note || '') }; }
  const nums = Object.values(scores).map((s) => s.score).filter((x) => x != null);
  return { scores, genericLines: (v.genericLines || []).map(String).slice(0, 4), memorable: String(v.memorable || ''), verdict: v.verdict === 'pass' && Math.min(...nums) >= 3 ? 'pass' : 'revise', fixes: (v.fixes || []).map(String).slice(0, 5), average: nums.length ? +(nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2) : null, at: new Date().toISOString(), by: provider.name };
}

// 5. Rewrite from the critique and the checker findings, with a materially different approach where it was weak.
export async function improve(asset, brief, ctx, evaluation, findings, o = {}) {
  const text = await provider.text(`${preamble(ctx.context)}

${briefText(brief)}

A reviewer rejected the draft below. Rewrite it. Where the reviewer called a part generic or weak, take a materially different approach to that part; do not polish the same idea. Keep every factual claim that is supported by KNOWLEDGE and add none.

REVIEWER FIXES
${(evaluation.fixes || []).map((f) => '- ' + f).join('\n') || '- none'}
LINES CALLED GENERIC
${(evaluation.genericLines || []).map((f) => '- ' + f).join('\n') || '- none'}
CHECKER FINDINGS TO REMOVE
${findings.filter((f) => f.severity === 'block' || f.severity === 'warn').map((f) => `- ${f.label}: "${f.match}" in ${f.section}. ${f.ask}`).join('\n') || '- none'}

DRAFT
${asset.sections.map((s) => `=== ${s.key} ===\n${s.value}`).join('\n')}

${formatRule(asset.type)}`, { tier: o.tier || 'default', onText: o.onText, signal: o.signal, fn: 'improve' });
  return parseSections(asset.type, text);
}

// The full generate-check-critique-improve cycle used by every studio.
export async function produce(kb, proofs, brief, { strategy, concept, dossier, siblings, extra, onStep = () => {}, onText, signal, critique = true } = {}) {
  onStep('context');
  const effectiveBrief = dossier && dossier.sharpBrief
    ? { ...brief, request: `${brief.request}\n\nREFINED STRATEGIC BRIEF: ${dossier.sharpBrief}` }
    : brief;
  const ctx = context(kb, effectiveBrief);
  const chosenAngle = dossier && Array.isArray(dossier.angles) ? dossier.angles[dossier.selectedAngle || 0] : null;
  const effStrategy = strategy || (dossier ? {
    reader: dossier.buyerMindset,
    insight: chosenAngle ? chosenAngle.rationale : '',
    positioning: 'Supreme Roofing — Commercial & Industrial Roofing Systems, Palatine, Illinois (License #104.018326)',
    coreMessage: dossier.sharpBrief,
  } : null);
  const effConcept = concept || (chosenAngle ? {
    name: chosenAngle.name,
    angle: chosenAngle.lens,
    hook: chosenAngle.hook,
  } : null);
  const dossierExtra = [
    extra,
    dossier && dossier.visualDirection ? `ARCHITECTURAL VISUAL DIRECTION:\n${dossier.visualDirection}` : '',
  ].filter(Boolean).join('\n\n');

  onStep('draft');
  let d = await draft(effectiveBrief, ctx, effStrategy, effConcept, { siblings, extra: dossierExtra, onText, signal });
  let asset = { type: brief.type, title: d.title || `${TYPES[brief.type].label}: ${brief.variant || ''}`, sections: d.sections };
  let gov = lintAsset(asset, proofs);
  let evaluation = null; const passes = [{ pass: 1, blocks: gov.blocks, warns: gov.warns }];
  if (critique) {
    onStep('evaluate');
    evaluation = await evaluate(asset, effectiveBrief, gov.findings, { signal });
    if (evaluation.verdict === 'revise' || gov.blocks > 0) {
      onStep('improve');
      const first = { evaluation, blocks: gov.blocks };
      const d2 = await improve(asset, effectiveBrief, ctx, evaluation, gov.findings, { onText, signal });
      if (!d2.missing.length || d2.missing.length <= d.missing.length) {
        asset = { ...asset, title: d2.title || asset.title, sections: d2.sections.map((s, i) => (s.value ? s : asset.sections[i])) }; d = { ...d2 };
        gov = lintAsset(asset, proofs);
        passes.push({ pass: 2, blocks: gov.blocks, warns: gov.warns });
        evaluation = { ...evaluation, improved: true, firstPass: { average: first.evaluation.average, verdict: first.evaluation.verdict, blocks: first.blocks }, note: 'Pass 2 rewrite applied every council fix automatically.' };
      }
    }
  }
  onStep('done');
  return { asset, memorable: d.memorable, missing: d.missing, evaluation, kbRefs: ctx.ids, passes, generatedBy: provider.name };
}

// Rewrite one section without touching the others.
export async function reviseSection(asset, key, instruction, kb, brief, o = {}) {
  const ctx = context(kb, brief); const t = TYPES[asset.type]; const s = t.sections.find((x) => x.key === key);
  const text = await provider.text(`${preamble(ctx.context)}

${briefText(brief)}

Below is one section of a ${t.label.toLowerCase()} and, for reference, the rest of the piece. Rewrite only the section "${s.label}". Instruction from the user: ${instruction || 'Improve it.'}
Keep every factual claim supported by KNOWLEDGE and add none. Keep the format of the section${s.fmt === 'dialogue' ? ' (lines begin with REP:, CUSTOMER: or NOTE:)' : ''}. Reply with only the rewritten section text, no heading, no commentary.

SECTION TO REWRITE
${asset.sections.find((x) => x.key === key).value}

REST OF THE PIECE (do not rewrite)
${asset.sections.filter((x) => x.key !== key).map((x) => `[${x.key}] ${x.value}`).join('\n').slice(0, 6000)}`, { onText: o.onText, signal: o.signal, fn: 'reviseSection' });
  return text.trim().replace(/\u2014/g, ', ');
}

const REVISE = {
  persuasive: 'Make it more persuasive by giving the reader a clearer reason to act that is true for them. Do not add claims, urgency or pressure.',
  conversational: 'Make it sound like a person talking: contractions, shorter sentences, natural turns. Remove anything that sounds written.',
  technical: 'Make it more technically credible using only GENERAL industry knowledge in KNOWLEDGE, labelled as general where it is customer-facing. Explain mechanisms, do not add credentials.',
  industrial: 'Adapt it for an industrial facility director: operations, shutdown windows, site rules, accountability. Use the industrial facility voice.',
  shorter: 'Cut the length by about a third without losing any fact, step or required section.',
  opening: 'Rewrite only the opening so it earns attention through relevance to this reader. Leave everything else exactly as it is.',
  cta: 'Rewrite only the call to action or next-step so it is one clear, low-effort step. Leave everything else exactly as it is.',
  v_detail: 'Increase visual detail in the scene sections: name more of what a camera would record (counts, positions, materials, surface condition). Keep the concept, headline and captions exactly as they are.',
  v_photo: 'Make the image more photorealistic: specify lens, depth of field, real surface imperfection and one physically consistent light source. Keep the concept and all text sections exactly as they are.',
  v_camera: 'Change only the camera position and perspective to a clearly different viewpoint that still serves the concept. Adjust composition and space for type to match. Leave everything else as it is.',
  v_light: 'Change only the lighting and the colour and atmosphere to a clearly different time of day or weather that still serves the concept. Leave everything else as it is.',
  v_compose: 'Keep the concept, subject and message. Recompose the frame: different placement of the focal point, different use of space, a different crop logic. Update the space for type.',
  v_alt: 'Keep the strategic objective and audience. Replace the picture with a genuinely different image that makes the same point: use the alternative image direction as the starting point, and write a new alternative.',
};
// Whole-piece revision that must preserve approved factual claims. Returns the new sections and any claims the rewrite introduced.
export async function revise(asset, op, kb, brief, o = {}) {
  const ctx = context(kb, op === 'industrial' ? { ...brief, audience: 'facility_director', service: 'industrial' } : brief);
  const text = await provider.text(`${preamble(ctx.context)}

${briefText(brief)}

REVISION. ${REVISE[op] || op}
Preserve every factual claim in the original exactly. Do not introduce any number, name, place, credential or promise that is not already in the original.

ORIGINAL
${asset.sections.map((s) => `=== ${s.key} ===\n${s.value}`).join('\n')}

${formatRule(asset.type)}`, { onText: o.onText, signal: o.signal, fn: 'revise' });
  const d = parseSections(asset.type, text);
  const sections = d.sections.map((s, i) => (s.value ? s : asset.sections[i]));
  const kbText = kb.map((k) => k.body).join('\n');
  const introduced = newClaims(assetText(asset), assetText({ title: asset.title, sections }), kbText).filter((x) => !/^(REP|CUSTOMER|NOTE|NEVER|NOTES)$/.test(x));
  return { sections, introduced, kbRefs: ctx.ids };
}

// Convert an existing piece into another material type, carrying its facts.
export async function convert(asset, toType, kb, brief, o = {}) {
  const b2 = { ...brief, type: toType, variant: TYPES[toType].variants[0], channel: TYPES[toType].channel };
  const ctx = context(kb, b2);
  const text = await provider.text(`${preamble(ctx.context)}

${briefText(b2)}

SOURCE MATERIAL. Convert this ${TYPES[asset.type].label.toLowerCase()} into a ${TYPES[toType].label.toLowerCase()}. Keep its strategy and facts; rewrite for the new medium instead of pasting sentences across. Add no new claims.
${assetText(asset).slice(0, 12000)}

RULES FOR THIS MATERIAL
${TYPES[toType].rules.map((r) => '- ' + r).join('\n')}

${formatRule(toType)}`, { onText: o.onText, signal: o.signal, fn: 'convert' });
  return { brief: b2, ...parseSections(toType, text), kbRefs: ctx.ids };
}

// Web research. Results are sourced notes for a person to review; they never become company facts on their own.
export async function research(topic, o = {}) {
  const r = await provider.search(`Research for a commercial and industrial roofing contractor in Illinois. Topic: ${topic}
Use current, authoritative sources: industry associations, manufacturer documentation, government and standards bodies, established trade publications. Do not use contractor marketing pages as evidence for technical facts.
Write, in plain text:
FINDINGS: up to 6 short findings, each one sentence, each ending with the source name and year in brackets.
OBSERVATIONS: up to 3 things that are your interpretation, clearly worded as interpretation.
OPEN QUESTIONS: what could not be established.
Do not recommend actions and do not make any claim about Supreme Roofing.`, { signal: o.signal, onText: o.onText, fn: 'research' });
  return { text: r.text, sources: (r.sources || []).filter((s) => /^https?:\/\//.test(s.url || '')).slice(0, 12), at: new Date().toISOString() };
}


// Creative cognition, stages 1 to 3: intent, audience, and five concepts that differ in visual idea. Nothing is engineered yet.
export async function cognize(request, kb, memory, o = {}) {
  const ctx = retrieve(kb, { type: 'visual', request, audience: o.audience, service: o.service }, { limit: 14 });
  const v = await provider.json(`${preamble(ctx.context)}
${memory ? '\nCREATIVE MEMORY. What this team has kept and rejected. Apply the principle behind each entry; do not copy old work.\n' + memory + '\n' : ''}
You are the creative director. Think before any prompt is written.

REQUEST
${request}${o.refine ? '\nREFINEMENT FROM THE USER: ' + o.refine : ''}

Work through three stages and reply with only a JSON object:
{"intent": {"objective": what the user is trying to accomplish, "outcome": the business outcome, "mode": one of "educate", "build authority", "generate leads", "entertain", "brand"},
 "audience": {"who": one of [${AUDIENCES.map((a) => a[0]).join(', ')}], "portrait": two sentences on their job, property and what they worry about, "awareness": how aware they are of the problem, "trigger": what would make them act},
 "category": one of [${CATEGORIES.join(' | ')}], "service": one of [${SERVICES.map((a) => a[0]).join(', ')}], "platform": one of [${Object.keys(PLATFORMS).join(', ')}], "ratio": "4:5" or "1:1" or "9:16" or "1.91:1",
 "concepts": five objects, each a different VISUAL IDEA (not a different colour or wording) and each in a different style from [${STYLES.map((x) => x[0]).join(' | ')}]: {"title": short, "style": one style, "rationale": why this image should exist for this audience, "emotion": the emotional objective, "metaphor": the visual idea or metaphor in one sentence, "visual": what is in the frame, concretely, "composition": camera position and focal point, "headline": seven words or fewer, placed in layout later, "promptPreview": two sentences an image model could act on},
 "recommended": index 0 to 4 of the strongest concept, "why": one sentence, "rejected": one sentence naming the generic image you deliberately did not propose}
At most one concept may show a person, and none may show a face. No concept may depend on rendered text, a logo, a badge, a named project or dramatized damage.`, { signal: o.signal, fn: 'cognize' });
  const c = (v.concepts || []).slice(0, 5).map((x) => ({ title: String(x.title || ''), style: STYLES.some((sx) => sx[0] === x.style) ? x.style : STYLES[0][0], rationale: String(x.rationale || ''), emotion: String(x.emotion || ''), metaphor: String(x.metaphor || ''), visual: String(x.visual || ''), composition: String(x.composition || ''), headline: String(x.headline || ''), promptPreview: String(x.promptPreview || '') }));
  const a = v.audience || {}, i = v.intent || {};
  return { request, intent: { objective: String(i.objective || ''), outcome: String(i.outcome || ''), mode: String(i.mode || '') }, audience: { who: AUDIENCES.some((x) => x[0] === a.who) ? a.who : 'commercial_owner', portrait: String(a.portrait || ''), awareness: String(a.awareness || ''), trigger: String(a.trigger || '') },
    category: CATEGORIES.includes(v.category) ? v.category : CATEGORIES[0], service: SERVICES.some((x) => x[0] === v.service) ? v.service : 'commercial', platform: PLATFORMS[v.platform] ? v.platform : 'instagram', ratio: ['4:5', '1:1', '9:16', '1.91:1'].includes(v.ratio) ? v.ratio : '4:5',
    concepts: c, recommended: Math.max(0, Math.min(c.length - 1, v.recommended | 0)), why: String(v.why || ''), rejected: String(v.rejected || ''), kbRefs: ctx.ids, usedMemory: !!memory };
}

// A multi-image campaign: one shared visual system and a deliberate sequence of frames.
export async function planSeries(brief, kb, memory, o = {}) {
  const ctx = retrieve(kb, { type: 'visual', request: brief.objective + ' ' + brief.name, audience: brief.audience, service: brief.service }, { limit: 12 });
  const v = await provider.json(`${preamble(ctx.context)}
${memory ? '\nCREATIVE MEMORY\n' + memory + '\n' : ''}
Plan a ${brief.count}-image social carousel for Supreme Roofing. Name: ${brief.name}. Objective: ${brief.objective}. Audience: ${audienceLabel(brief.audience)}. Platform: ${brief.platform}.
The frames must progress as a narrative and must look like one campaign: one shared lighting, colour treatment, material treatment and format, with deliberately different subjects and compositions. Five unrelated pictures is a failure.
Reply with only a JSON object:
{"system": {"lighting": one physically consistent light described once for every frame, "color": the shared grade, "texture": the shared photographic treatment, "space": where every frame stays clean for type, "format": aspect ratio and pixel size, "negatives": exclusions, one per line, each starting "No"},
 "frames": ${brief.count} objects in order: {"n": number, "role": the frame's job in the sequence in two or three words, "title": short, "headline": seven words or fewer, "subject": what is in the frame, "environment": where, "roofing": accurate roofing detail, "composition": framing and focal point, clearly different from the other frames, "camera": position and lens},
 "caption": the carousel caption, natural, no statistics or promises}
No rendered text, logos, badges, faces, named projects or dramatized damage in any frame.`, { signal: o.signal, fn: 'planSeries' });
  const sy = v.system || {}; const str = (x) => String(x || '');
  return { system: { lighting: str(sy.lighting), color: str(sy.color), texture: str(sy.texture), space: str(sy.space), format: str(sy.format) || '4:5 vertical, 1080 x 1350', negatives: str(sy.negatives) }, frames: (v.frames || []).slice(0, brief.count).map((f, i) => ({ n: i + 1, role: str(f.role), title: str(f.title), headline: str(f.headline), subject: str(f.subject), environment: str(f.environment), roofing: str(f.roofing), composition: str(f.composition), camera: str(f.camera) })), caption: str(v.caption), kbRefs: ctx.ids };
}
