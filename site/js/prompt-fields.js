// Prompt direction fields shared by the Studio page and the server API. Pure data and functions: no DOM, no fetch.
// An asset keeps its overrides in `promptSpec`; anything not overridden falls back to the house default below.
// Overrides steer media rendering only: they are not part of the approved copy and never change version or approval.

import { serviceLabel, audienceLabel } from './types.js';
import { compile } from './visual.js';

export const PROMPT_GROUPS = [
  ['photo', 'Fotografía (motor de imagen)', 'Photography (image engine)'],
  ['layout', 'Maquetación sobre el arte', 'Layout over the artwork'],
  ['voice', 'Voz del reel', 'Reel voice'],
];

export const PROMPT_FIELDS = [
  { key: 'subject', group: 'photo', wide: true, rows: 3,
    es: ['Sujeto', 'Lo que ocupa el centro de la foto: el detalle de la cubierta que el ojo ve primero.'],
    en: ['Subject', 'What fills the centre of the frame: the roof detail the eye lands on first.'] },
  { key: 'environment', group: 'photo', rows: 2,
    es: ['Entorno', 'El edificio, el barrio y el cielo alrededor. Cambia el contexto, no el foco.'],
    en: ['Setting', 'Building, neighbourhood and sky around it. Changes context, not focus.'] },
  { key: 'roofing', group: 'photo', rows: 2,
    es: ['Detalle técnico', 'Membrana, costuras, drenajes y tapajuntas: la precisión que juzgaría un experto.'],
    en: ['Roofing detail', 'Membrane, seams, drains and flashing: the accuracy an expert would judge.'] },
  { key: 'composition', group: 'photo', rows: 2,
    es: ['Composición', 'Encuadre, punto focal y dónde queda el aire. Decide cómo se lee en un teléfono.'],
    en: ['Composition', 'Framing, focal point and breathing room. Decides how it reads on a phone.'] },
  { key: 'camera', group: 'photo', rows: 2,
    es: ['Cámara', 'Lente, altura y perspectiva: dron, a ras de cubierta o macro.'],
    en: ['Camera', 'Lens, height and perspective: drone, roof level or macro.'] },
  { key: 'lighting', group: 'photo', rows: 2,
    es: ['Luz', 'Hora, dirección y contraste. Cambia la emoción: calma al amanecer, urgencia al anochecer.'],
    en: ['Lighting', 'Hour, direction and contrast. Shifts the mood: calm at dawn, urgency at dusk.'] },
  { key: 'color', group: 'photo', rows: 2,
    es: ['Color y atmósfera', 'Paleta y temperatura. Mantiene la marca: carbón, gris y un acento ladrillo.'],
    en: ['Colour & mood', 'Palette and temperature. Holds the brand: charcoal, grey, a brick accent.'] },
  { key: 'texture', group: 'photo', rows: 2,
    es: ['Realismo', 'Foto real o ilustración, textura del material y desgaste natural.'],
    en: ['Realism', 'Photo or illustration, material texture and natural weathering.'] },
  { key: 'space', group: 'photo', rows: 2,
    es: ['Espacio para el texto', 'Zona que queda limpia para colocar titular y logo sin tapar el sujeto.'],
    en: ['Space for type', 'Area kept clean so headline and logo never cover the subject.'] },
  { key: 'negatives', group: 'photo', wide: true, rows: 4,
    es: ['Exclusiones', 'Una por línea. Lo que nunca debe aparecer en la imagen.'],
    en: ['Exclusions', 'One per line. What must never appear in the image.'] },
  { key: 'headline', group: 'layout', wide: true, rows: 2, max: 110,
    es: ['Titular sobre el arte', 'La frase grande compuesta sobre la foto del .PNG y que abre el reel.'],
    en: ['Headline on the art', 'The large line set over the .PNG photo and opening the reel.'] },
  { key: 'cta', group: 'layout', rows: 1, max: 52,
    es: ['Llamada a la acción', 'La píldora blanca del .PNG y el cierre del reel.'],
    en: ['Call to action', 'The white pill on the .PNG and the reel closer.'] },
  { key: 'kicker', group: 'layout', rows: 1, max: 40,
    es: ['Etiqueta superior', 'La línea pequeña en mayúsculas que encabeza el arte.'],
    en: ['Kicker', 'The small uppercase line heading the artwork.'] },
  { key: 'voice', group: 'voice', wide: true, rows: 5, max: 620,
    es: ['Guion de locución', 'El texto exacto que dice la voz del reel .MP4.'],
    en: ['Voiceover script', 'The exact words spoken in the .MP4 reel.'] },
];

export const PROMPT_KEYS = PROMPT_FIELDS.map((f) => f.key);
export const PHOTO_KEYS = PROMPT_FIELDS.filter((f) => f.group === 'photo').map((f) => f.key);

export const HOUSE_SPEC = {
  environment: 'Suburban Chicago commercial building in Palatine, Illinois, open winter sky, no neighbouring signage',
  roofing: 'Clean welded TPO membrane seams, parapet coping, rooftop drain and flashing curb in tack-sharp focus with visible dirt ring and fine grit',
  composition: 'One clear focal point on the rule of thirds, generous negative space in the upper third for type',
  camera: 'Full-frame 85mm look, chest height along the roof plane, shallow depth of field on the drain detail',
  lighting: 'Overcast Illinois daylight with soft directional side light, gentle contrast, no flat phone wash',
  color: 'Cool documentary greys and charcoal, honest white membrane, subtle brick-red only in real materials',
  texture: 'Ultra-detailed photorealism: membrane grain, water beads on metal, leaf edges, cold vapor, 8K clarity, no CGI, no plastic HDR',
  space: 'Upper third kept clean and uncluttered for the headline',
  negatives: 'No generated lettering, signage, logos or watermarks\nNo people\nNo dramatized damage, flooding or disaster imagery\nNo distorted roof geometry\nNo soft blurry phone look\nNo illustration or over-smoothed textures',
};

// Keeps only known keys, trims strings, clips to each field's limit. A null or empty value removes the override.
export function sanitizePromptPatch(patch) {
  const out = {};
  for (const f of PROMPT_FIELDS) {
    if (!(f.key in (patch || {}))) continue;
    const v = patch[f.key];
    out[f.key] = v === null || v === undefined ? null : String(v).slice(0, f.max || 1200).trim() || null;
  }
  return out;
}

export function mergePromptSpec(current, patch) {
  const next = { ...(current || {}) };
  for (const [k, v] of Object.entries(sanitizePromptPatch(patch))) { if (v === null) delete next[k]; else next[k] = v; }
  return next;
}

const secVal = (asset, key) => ((asset?.sections || []).find((s) => s.key === key) || {}).value || '';
export const clipWords = (s, n) => { const t = String(s || '').trim(); if (t.length <= n) return t; const cut = t.slice(0, n + 1); const sp = cut.lastIndexOf(' '); return (sp > n * 0.6 ? cut.slice(0, sp) : t.slice(0, n)).replace(/[\s,;:–—-]+$/, ''); };

export function promptDefaults(asset) {
  const headline = clipWords(secVal(asset, 'headline') || asset.memorable || asset.title || '', 110);
  const dossierVis = asset.dossier && asset.dossier.visualDirection ? asset.dossier.visualDirection : '';
  const d = {
    subject: secVal(asset, 'subject') || secVal(asset, 'visual_direction') || dossierVis || `${asset.title}. Commercial roofing photograph of a real Chicagoland building; technically accurate assembly; no generated text or logos.`,
    headline,
    cta: (secVal(asset, 'cta') || 'Free Roof Inspection & Written Report').split('\n')[0].slice(0, 52),
    kicker: serviceLabel(asset.service).toUpperCase(),
    voice: (secVal(asset, 'voiceover') || secVal(asset, 'script') || `${headline}. ${asset.memorable || ''}`).slice(0, 620),
  };
  for (const k of PHOTO_KEYS) if (!d[k]) d[k] = secVal(asset, k) || HOUSE_SPEC[k] || '';
  return d;
}

export const effectivePromptSpec = (asset) => ({ ...promptDefaults(asset), ...(asset.promptSpec || {}) });

// Compile the 14 photography fields (FLUX order) whenever the piece has a real visual brief.
// House dusk-TPO is only the last fallback when nothing was written.
export function mediaPromptOf(asset) {
  const ps = asset.promptSpec || {};
  const fromSections = PHOTO_KEYS.some((k) => secVal(asset, k));
  if (PHOTO_KEYS.some((k) => ps[k]) || asset.type === 'visual' || fromSections) {
    return compile(effectivePromptSpec(asset), 'flux').prompt;
  }
  const dossierVis = asset.dossier && asset.dossier.visualDirection ? asset.dossier.visualDirection : '';
  const visualDir = secVal(asset, 'visual_direction');
  return visualDir || dossierVis || promptDefaults(asset).subject;
}

// The exact payloads the Studio sends to /api/media/generate ('png') and /api/video/generate ('mp4').
export function mediaPayloadOf(asset, kind, opts = {}) {
  const eff = effectivePromptSpec(asset);
  const headline = clipWords(opts.headline || eff.headline, 110);
  const cta = eff.cta.split('\n')[0].slice(0, 52);
  const prompt = mediaPromptOf(asset);
  if (kind === 'mp4') {
    const lines = (secVal(asset, 'shotlist') || secVal(asset, 'script') || '').split('\n').map((x) => x.replace(/^[-*•\d.)\s]+/, '').trim()).filter(Boolean);
    return {
      assetId: asset.id,
      ratio: opts.ratio === '16:9' ? '16:9' : '9:16',
      headline,
      beat2: (lines[0] || 'Drains, HVAC Curbs & Flashing Seams Documented With Photos').slice(0, 96),
      beat3: cta,
      voiceText: eff.voice.slice(0, 620),
      prompt,
      referenceFileId: opts.referenceFileId || '',
    };
  }
  return {
    assetId: asset.id,
    provider: opts.imageProvider || 'photoreal_ai',
    ratio: opts.ratio || (asset.type === 'video' ? '9:16' : '4:5'),
    kicker: eff.kicker,
    headline,
    subtitle: clipWords(asset.memorable || secVal(asset, 'subject') || '', 110),
    cta,
    prompt,
    referenceFileId: opts.referenceFileId || '',
  };
}
