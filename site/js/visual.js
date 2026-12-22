// Visual prompt engineering. Pure functions and data: runs in the page and in Node tests.
// A creative is stored as a model-agnostic scene specification. compile() turns that one specification into the
// prompt and parameters each image model actually accepts. Nothing here is sent to an image provider.

// Model facts were read from each vendor's documentation on the date shown. Only documented parameters are emitted.
export const MODELS = {
  openai: { label: 'OpenAI GPT Image', checked: '2026-12-17', source: 'https://developers.openai.com/api/reference/resources/images/methods/generate', negative: 'none',
    facts: ['Images API, POST /images/generations. Models named in the reference: gpt-image-2, gpt-image-2.5-sunburst, gpt-image-2.5-flare, gpt-image-2.6-sunburst, gpt-image-2.6-flare, gpt-image-1.5, gpt-image-1-mini.', 'Prompt up to 32,000 characters, natural language.', 'size: auto, 1024x1024, 1536x1024, 1024x1536. Flexible WIDTHxHEIGHT is documented for gpt-image-2 and gpt-image-2.5: both sides divisible by 16, ratio between 1:3 and 3:1, up to 3840x2160.', 'quality: low, medium, high, auto. n: 1 to 10. output_format: png, webp, jpeg.', 'There is no negative-prompt parameter: exclusions are written into the prompt.', 'Up to 16 input images on the edits endpoint for reference or editing.'],
    unverified: ['Whether gpt-image-2.6 accepts flexible sizes (the reference names only 2 and 2.5).'], strengths: 'Follows long structured instructions and layout constraints closely.', weaknesses: 'Improvises lettering and logos if asked for them; exact text belongs in the layout stage.' },
  midjourney: { label: 'Midjourney', checked: '2026-12-17', source: 'https://docs.midjourney.com/docs/parameter-list', negative: 'param',
    facts: ['Parameters go at the end of the prompt, after all text, each with a space before the dashes. Text after a parameter is invalid.', 'Listed on the parameter page: --ar, --no, --raw, --stylize, --chaos, --seed, --sref, --sw, --sv, --iw, --version, --draft, --sd, --hd, --profile, --quality, --tile, --edit.', '--raw gives Raw mode: less of the default aesthetic, closer to the words.', '--sref takes a style reference image and --sw its strength; useful for holding one look across a series.', '--oref (Omni Reference) is described as replaced by the Edit Model in V8.x and V9.'],
    unverified: ['The default model version: the page does not state it, so no --version is emitted.', 'Numeric ranges for --stylize and --chaos: not on the page, so neither is emitted.', 'The list form of --no: the flag is confirmed; comma-separated terms follow Midjourney\'s long-standing usage.'], strengths: 'Photographic atmosphere and art direction from compact prompts.', weaknesses: 'Loose with exact architecture and counts; cannot be trusted with lettering.' },
  flux: { label: 'FLUX (Black Forest Labs)', checked: '2026-12-17', source: 'https://docs.bfl.ai/guides/prompting_summary', negative: 'positive',
    facts: ['FLUX 3 Image takes aspect_ratio as one of 15 fixed ratios from 21:9 to 9:21, or width and height together (256 to 6256 pixels a side), which override it.', 'No negative_prompt, seed, prompt_upsampling or guidance fields on FLUX 3 Image; unknown fields are rejected.', 'FLUX.2 does not support negative prompts either: describe what should be visible.', 'Natural-language prompts; the FLUX.2 guide gives the order subject, action, style, context.', 'Exact text goes in quotation marks and brand colours can be given as HEX codes. Reference images are supported for editing.'],
    unverified: ['Which 15 ratios are accepted: the compiler sends exact width and height instead.'], strengths: 'Material realism and prompt adherence in plain prose.', weaknesses: 'No exclusion mechanism: anything not described may still appear.' },
  imagen: { label: 'Google Imagen', checked: '2026-12-17', source: 'https://ai.google.dev/gemini-api/docs/imagen', negative: 'positive',
    facts: ['Gemini API models: imagen-4.0-generate-001, imagen-4.0-fast-generate-001, imagen-4.0-ultra-generate-001.', 'aspectRatio: 1:1, 3:4, 4:3, 9:16, 16:9. imageSize: 1K or 2K on Standard and Ultra. numberOfImages: 1 to 4.', 'English prompts. The prompt guide builds a prompt from subject, context and style.', 'negative_prompt is not supported by imagen-3.0-generate-002 and newer models.'],
    unverified: ['Reference-image handling: not covered on the page read.'], strengths: 'Clean photographic rendering from descriptive sentences.', weaknesses: 'Five aspect ratios only, so 4:5 and 1.91:1 are generated wider or taller and cropped.' },
};

export const PIXELS = { '4:5': [1080, 1350], '1:1': [1080, 1080], '3:4': [1080, 1440], '9:16': [1080, 1920], '16:9': [1920, 1080], '1.91:1': [1200, 628], '4:3': [1440, 1080] };
// General practice, not read from platform documentation in this build: check each platform's current specification before a campaign.
export const PLATFORMS = {
  instagram: { label: 'Instagram', formats: [['4:5', 'Feed, vertical', 'Keep the focal point in the central square for the profile grid.'], ['3:4', 'Feed, tall', 'Matches the taller profile grid; keep text inside the central 4:5.'], ['1:1', 'Feed, square', ''], ['9:16', 'Reel cover or story', 'Keep the subject and any text out of the top and bottom fifth: interface controls cover them.']], text: 'Image first. Text on the image only if it is the idea; the caption carries the rest.', carousel: 'Up to a sequence of same-ratio frames; each must stand alone and pull to the next.' },
  tiktok: { label: 'TikTok', formats: [['9:16', 'Video or photo', 'Full-screen vertical. Keep the subject out of the top and bottom fifth: interface controls cover them.'], ['1:1', 'Photo carousel', 'Safer if the piece is a still, not a Reel.']], text: 'Spoken pace. One concrete roofing action, then the next. No brochure sentences.', carousel: 'Same-ratio frames; each must stand alone.' },
  youtube: { label: 'YouTube', formats: [['9:16', 'Short', 'Vertical Shorts. Subject in the centre third.'], ['16:9', 'Landscape', 'Only for longer explainers, not Shorts.']], text: 'Title is the hook. Description can teach. No first-comment CTA games.', carousel: 'Not used; one video per post.' },
};
export const CATEGORIES = ['Commercial roofing', 'Industrial roofing', 'Residential roofing', 'Roof inspections', 'Preventive maintenance', 'Roof replacement', 'Roof restoration', 'TPO roofing', 'EPDM roofing', 'Metal roofing', 'Roof coatings', 'Storm education', 'Hail damage education', 'Wind damage education', 'Roof lifecycle education', 'Roofing technology', 'Construction quality', 'Roofing materials', 'Industry insights', 'Seasonal maintenance', 'Property management education', 'Facility management education', 'Brand awareness', 'Company culture', 'Sales education', 'Customer education', 'Frequently asked questions', 'Myth versus fact', 'Behind the scenes', 'Commercial property ownership'];
export const FORMATS = ['Single-image advertisement', 'Editorial photography', 'Educational graphic', 'Infographic', 'Comparison graphic', 'Multi-image carousel', 'Before-and-after (verified project photography only)', 'Technical illustration', 'Architectural rendering', 'Cinematic advertising', 'Conceptual artwork', 'Quote graphic', 'Short-form video storyboard', 'Reel or video cover', 'Seasonal campaign artwork'];
export const STYLES = [
  ['Premium architectural', 'High-end architectural photography: controlled light, strong perspective, clean frames.', 'When the building itself is the argument: owners, investors, brand.'],
  ['Cinematic industrial', 'Large facilities, atmosphere, long perspective, weather in the sky.', 'When scale and operations matter: facility directors, industrial owners.'],
  ['Technical editorial', 'Roof assemblies and details shown precisely, with room for callouts added in layout.', 'When the reader wants to understand how something works.'],
  ['Minimalist commercial', 'One object, a lot of space, one line of type.', 'When the idea is verbal and the image should get out of its way.'],
  ['Documentary realism', 'Tools, materials and real working conditions, unposed.', 'When trust is the goal. Shown without identifiable faces unless real photography exists.'],
  ['Conceptual advertising', 'A visual metaphor that states a business idea.', 'When the point is a reframe, such as who picks the replacement date.'],
  ['Modern infographic', 'Diagrammatic explanation: sections, exploded views, sequences.', 'Education, carousels, saved posts.'],
  ['Bold social advertising', 'One strong focal point, high contrast, built for a phone.', 'Seasonal reminders and direct calls to action.'],
];
export const VDIMS = [['attention', 'Attention', 'Will someone stop scrolling?'], ['originality', 'Originality', 'Is the concept distinctive?'], ['relevance', 'Relevance', 'Does it matter to this audience?'], ['visual', 'Visual quality', 'Does it resemble premium advertising?'], ['composition', 'Composition', 'Is the focal point clear?'], ['technical', 'Technical accuracy', 'Is the roofing realistic?'], ['brand', 'Brand identity', 'Does it feel like Supreme Roofing?'], ['psychology', 'Psychology', 'Does it create the intended response?'], ['platform', 'Platform suitability', 'Will it work on a phone?'], ['memorability', 'Memorability', 'Will someone remember it?']];

// Reusable exclusions. Each has the short term Midjourney's --no wants and the positive statement that models without exclusions need.
export const NEGATIVES = [
  { id: 'geometry', group: 'Architecture', re: /geometr|impossible|structur|architect/i, text: 'No distorted roof geometry or impossible building structures', mj: 'distorted architecture, warped perspective', pos: 'The building is structurally plausible, with straight, continuous roof edges and walls.' },
  { id: 'equipment', group: 'Equipment', re: /float|duplicat\w* (?:rooftop|equipment|unit)|equipment/i, text: 'No floating, duplicated or unrealistic rooftop equipment', mj: 'floating objects, duplicated machinery', pos: 'Each rooftop unit sits on its own curb, correctly scaled, and no two are identical copies.' },
  { id: 'seams', group: 'Roofing', re: /seam|\brib|incorrect roofing|wrong material/i, text: 'No inconsistent membrane seams or incorrect roofing materials', mj: 'warped seams', pos: 'Seams and ribs run straight, parallel and evenly spaced.' },
  { id: 'nopeople', group: 'People', re: /^no\s+(people|persons?|humans?|figures?|workers?)\b(?!.*\b(malformed|duplicated|distorted)\b)/i, text: 'No people', mj: 'people, hands', pos: 'The scene is unoccupied: only the building, its equipment and its surroundings.' },
  { id: 'people', group: 'People', re: /hand|worker|face|people|person|finger/i, text: 'No duplicated workers, malformed hands or distorted faces', mj: 'deformed hands, extra fingers, duplicate people', pos: 'Any hands are anatomically natural with five fingers, and no face is visible.' },
  { id: 'text', group: 'Brand', re: /letter|logo|\btext|watermark|\bsign|number|\bword|typograph|writing/i, text: 'No generated lettering, signage, logos, phone numbers or watermarks', mj: 'text, lettering, logo, watermark, signage', pos: 'Every wall, sign panel, vehicle and equipment surface is blank and unmarked.' },
  { id: 'badge', group: 'Brand', re: /badge|seal|certif|award/i, text: 'No certification badges, seals or award graphics', mj: 'badges, seals, stickers', pos: 'The image is a plain picture with nothing overlaid on it.' },
  { id: 'texture', group: 'Quality', re: /texture|plastic|artificial|smooth|cgi|render look/i, text: 'No artificial, plastic or over-smoothed textures', mj: 'plastic texture, cgi, oversmoothed', pos: 'Materials show real surface texture, light weathering and small natural imperfections.' },
  { id: 'drama', group: 'Claims', re: /disaster|flood|dramati|catastroph|debris|destruction/i, text: 'No dramatized damage, flooding or disaster imagery', mj: 'disaster, flooding, debris', pos: 'The scene is calm, orderly and undamaged.' },
  { id: 'damage', group: 'Claims', re: /dent|punctur|broken|crack|torn|damage/i, text: 'No dents, punctures or broken roofing', mj: 'damage, dents, cracks', pos: 'Every roofing surface is intact and undamaged.' },
  { id: 'fasteners', group: 'Roofing', re: /screw|fastener/i, text: 'No visible screws or exposed fasteners on standing-seam panels', mj: 'screws, exposed fasteners', pos: 'Panel faces are smooth, with concealed fasteners.' },
];

export const ratioOf = (formatText) => { const m = String(formatText || '').match(/\b(\d+(?:\.\d+)?)\s*[:x×]\s*(\d+(?:\.\d+)?)\b/); if (!m) return '4:5'; const r = `${+m[1]}:${+m[2]}`; return PIXELS[r] ? r : (+m[1] > 100 ? nearest(+m[1] / +m[2], Object.keys(PIXELS)) : r); };
const val = (r) => { const [a, b] = r.split(':').map(Number); return a / b; };
const nearest = (v, list) => list.slice().sort((a, b) => Math.abs(Math.log(val(a) / v)) - Math.abs(Math.log(val(b) / v)))[0];
const intRatio = (r) => { let [a, b] = r.split(':').map(Number); let k = 1; while ((a * k) % 1 > 1e-9 || (b * k) % 1 > 1e-9) k *= 10; a = Math.round(a * k); b = Math.round(b * k); const g = (x, y) => (y ? g(y, x % y) : x); const d = g(a, b); return `${a / d}:${b / d}`; };
const sixteen = (n) => Math.round(n / 16) * 16;
const one = (s) => String(s || '').replace(/\s*\n+\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
const sentence = (s) => { const t = one(s); return t && !/[.!?]$/.test(t) ? t + '.' : t; };
export const negLines = (text) => String(text || '').split('\n').map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean);
const matchNeg = (line) => NEGATIVES.find((n) => n.re.test(line));

// spec: {idea, subject, environment, roofing, composition, camera, lighting, color, texture, space, format, negatives}
const HEXNAMES = { '8d1203': 'a deep brick-red tone', '660000': 'a dark maroon tone', '700000': 'a dark maroon tone', '1a1b1f': 'a near-black charcoal tone', 'f4f4f4': 'an off-white tone' };
const hexOut = (t) => String(t || '').replace(/\b(?:close to|near|approximately|about)?\s*#([0-9a-f]{6})\b/gi, (x, h) => (HEXNAMES[h.toLowerCase()] ? ' in ' + HEXNAMES[h.toLowerCase()] : ''));
export function compile(spec, modelId) {
  const m = MODELS[modelId]; if (!m) throw new Error('Unknown model: ' + modelId);
  // HEX colour codes are documented for FLUX only. Elsewhere a code may be drawn as lettering, so it becomes a colour name.
  const hadHex = /#[0-9a-f]{6}\b/i.test(Object.values(spec).join(' ')); if (modelId !== 'flux' && hadHex) spec = Object.fromEntries(Object.entries(spec).map(([k, v]) => [k, typeof v === 'string' && k !== 'format' ? hexOut(v) : v]));
  const ratio = ratioOf(spec.format); const [pw, ph] = PIXELS[ratio] || [1080, Math.round(1080 / val(ratio))];
  const lines = negLines(spec.negatives); const notes = [], warnings = [];
  const scene = [spec.subject, spec.environment, spec.roofing, spec.composition, spec.camera, spec.lighting, spec.color, spec.texture, spec.space].map(sentence).filter(Boolean);
  const positives = []; const custom = [];
  for (const l of lines) { const n = matchNeg(l); if (n) { if (!positives.includes(n.pos)) positives.push(n.pos); } else custom.push(l); }
  let prompt = '', negative = null; const params = {};
  if (modelId === 'openai') {
    const L = (k, v) => (one(v) ? `${k}: ${sentence(v)}` : null);
    const medium = /illustrat|diagram|render|vector|isometric|infographic|drawing/i.test(String(spec.texture)) ? 'illustrated image' : 'photographic image';
    prompt = [`Create one ${medium} for a social media advertisement.`, L('Purpose (context only, never shown as words in the image)', spec.idea), L('Subject', spec.subject), L('Setting', spec.environment), L('Roofing and construction detail', spec.roofing), L('Composition', spec.composition), L('Camera', spec.camera), L('Lighting', spec.lighting), L('Colour and atmosphere', spec.color), L('Materials and realism', spec.texture), L('Space for type', spec.space), lines.length ? `Must not appear: ${lines.map((l) => l.replace(/^no\s+/i, '')).join('; ')}.` : null, 'Do not render any words, numbers, logos or watermarks.'].filter(Boolean).join('\n');
    const [ra, rb] = intRatio(ratio).split(':').map(Number); const mlt = Math.ceil(pw / (16 * ra)); const exact = 16 * ra * mlt <= 2048 && 16 * rb * mlt <= 2048; const fw = exact ? 16 * ra * mlt : sixteen(pw), fh = exact ? 16 * rb * mlt : sixteen(ph); params.size = `${fw}x${fh}`; params.quality = 'high'; params.output_format = 'png';
    const fixed = nearest(val(ratio), ['1:1', '3:2', '2:3']); const fixedSize = { '1:1': '1024x1024', '3:2': '1536x1024', '2:3': '1024x1536' }[fixed];
    notes.push(`size ${params.size} is a flexible size (documented for gpt-image-2 and gpt-image-2.5). On a model without flexible sizes use ${fixedSize} and crop to ${ratio}.`);
    notes.push('No negative-prompt parameter exists; exclusions are written into the prompt.');
  } else if (modelId === 'midjourney') {
    prompt = scene.join(' ');
    const terms = [...new Set([...lines.map((l) => (matchNeg(l) || {}).mj).filter(Boolean).flatMap((t) => t.split(', ')), ...custom.map((l) => l.replace(/^no\s+/i, '').replace(/[.,;:]+/g, '').toLowerCase().split(' ').slice(0, 4).join(' '))])];
    params['--ar'] = intRatio(ratio); if (/photo|documentary|architect|cinematic|editorial|macro/i.test([spec.texture, spec.camera].join(' '))) params['--raw'] = true; if (terms.length) params['--no'] = terms.join(', ');
    negative = terms.join(', ') || null;
    prompt += ' ' + Object.entries(params).map(([k, v]) => (v === true ? k : `${k} ${v}`)).join(' ');
    notes.push('Parameters are last; nothing may follow them.', 'No --version, --stylize or --chaos is set: the documentation read did not give a default version or numeric ranges.', 'To hold one look across a series, add --sref with the approved first image.');
  } else {
    // FLUX and Imagen have no exclusion field: every constraint is stated as what is visible.
    // Each vendor's prompt guide gives an order: FLUX.2 subject, action, style, context; Imagen subject, context, style.
    const order = modelId === 'flux' ? ['subject', 'roofing', 'composition', 'camera', 'texture', 'lighting', 'color', 'environment', 'space'] : ['subject', 'environment', 'roofing', 'texture', 'camera', 'lighting', 'color', 'composition', 'space'];
    const lead = order.map((k) => sentence(spec[k])).filter(Boolean); prompt = [...lead, ...positives].join(' ');
    notes.push(modelId === 'flux' ? 'Sentence order follows the FLUX.2 guide: subject, action, style, context.' : 'Sentence order follows the Imagen prompt guide: subject, context, style.');
    if (custom.length) { prompt += ' ' + custom.map((l) => sentence('The image is free of ' + l.replace(/^no\s+/i, ''))).join(' '); warnings.push(`${custom.length} custom exclusion(s) could not be turned into a positive description. Rewrite as what should be visible: ${custom.join('; ')}`); }
    if (modelId === 'flux') { params.width = pw; params.height = ph; notes.push('width and height are sent together and override aspect_ratio (FLUX 3 Image).', 'No negative_prompt field exists; exclusions were rewritten as descriptions.'); }
    else { const ar = PIXELS[ratio] && ['1:1', '3:4', '4:3', '9:16', '16:9'].includes(ratio) ? ratio : nearest(val(ratio), ['1:1', '3:4', '4:3', '9:16', '16:9']); params.aspectRatio = ar; params.imageSize = '2K'; params.numberOfImages = 4; if (ar !== ratio) notes.push(`Imagen has no ${ratio}. Generate ${ar} and crop to ${ratio} in layout; the composition keeps the subject inside the central ${ratio} area.`); notes.push('negative_prompt is not supported on current Imagen models; exclusions were rewritten as descriptions.'); }
  }
  if (hadHex) notes.push(modelId === 'flux' ? 'HEX colour codes are kept: the FLUX guide documents them for brand colours.' : 'HEX colour codes were replaced with colour names: HEX input is documented for FLUX only.');
  notes.push(`Final artwork: ${pw} x ${ph} px (${ratio}). Exact headline and the real logo are added in the layout stage, never by the model.`);
  return { model: modelId, label: m.label, prompt, negative, params, ratio, pixels: [pw, ph], notes, warnings, words: prompt.split(/\s+/).length };
}
export const specOf = (asset) => Object.fromEntries((asset.sections || []).map((s) => [s.key, s.value]));
export const compileAll = (spec) => Object.keys(MODELS).map((id) => compile(spec, id));
export function promptSheet(asset) {
  const spec = specOf(asset);
  return `# ${asset.title}\n\n${asset.id} v${asset.version || 1}. Prompts only: no image has been generated by the Studio.\n\n` + compileAll(spec).map((c) => `## ${c.label}\n\n\`\`\`\n${c.prompt}\n\`\`\`\n\nParameters: ${Object.entries(c.params).map(([k, v]) => (v === true ? k : `${k}=${v}`)).join(', ') || 'in prompt'}\n\n${[...c.notes, ...c.warnings].map((n) => '- ' + n).join('\n')}\n`).join('\n') + `\n## Exact text for the layout stage\n\n${spec.headline || ''}\n`;
}

// A series shares one visual system; each frame changes only subject and composition. Consistency is structural, not hoped for.
export const frameSpec = (series, frame) => ({ ...series.system, ...frame, idea: `${series.objective} Frame ${frame.n} of ${series.frames.length}: ${frame.role}.` });
