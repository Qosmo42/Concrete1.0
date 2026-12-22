// Shared cognition for the 12 Supreme Roofing minds.
// Studio holds the book. n8n minds call these APIs. DeepSeek judges; OCR/FFmpeg sees.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const execFileAsync = promisify(execFile);

export const MINDS_ROSTER = [
  { key: 'orchestrator', title: 'Floor chief', fn: 'One brief in. Interpret → dossier → produce → 14D → quality gate → Polar. Never publishes.' },
  { key: 'prompts', title: 'Prompt architect', fn: 'Writes the 14 photo, layout and voice fields for a real commercial roof in Palatine. Understands TPO, EPDM, metal, drains, curbs, freeze-thaw. Never paints lettering into the photograph.' },
  { key: 'engine', title: 'Function engine', fn: 'Cognitive DeepSeek functions: interpret, cognize, draft, revise, evaluate, research. Same prompts the studio uses.' },
  { key: 'week', title: 'Week desk', fn: 'Monday 07:00 CT. Lays IG/TT/YT from approved pieces only. Never posts.' },
  { key: 'publish', title: 'Publisher', fn: 'Posts approved hashed pieces to Instagram, TikTok or YouTube. License #104.018326 or no post.' },
  { key: 'digest', title: 'Morning brief', fn: '08:00 CT. Real calendar only. Never invents metrics.' },
  { key: 'crm', title: 'Sales handoff', fn: 'Approved piece → setter note on the CRM spine. DNC still wins.' },
  { key: 'review', title: 'Network reviewer', fn: 'Scores thumbs, first frames, dark opens. Real views only. Polar recuts.' },
  { key: 'auditor', title: 'Quality auditor', fn: 'Observer. Blocks deformed copy, illegal claims, missing 14D, house-default dusk TPO when the brief asked for something else.' },
  { key: 'sight', title: 'Sight · OCR', fn: 'Looks at the PNG/MP4. Brightness, lettering in the photo, purpose vs the 14 fields. High visual standard.' },
  { key: 'director', title: 'Creative director', fn: 'Would a Palatine facility director stop scrolling? Scripts, hook, virality, lead-desire. Not storm-chaser hype.' },
  { key: 'meta', title: 'Meta observer', fn: 'Watches the other eleven. Writes principles from Approve/Discard. Learning loop. Does not post.' },
];

export function ecosystemBrief() {
  return `ECOSYSTEM — Supreme Roofing Studio (not Adjusting, not NOVA, not Martha)
Company: Supreme Roofing LLC · 200 E Northwest Hwy, Palatine, IL 60067 · (847) 787-7363 · supremeroofingus.com
License: Illinois Roofing #104.018326. Offer: Free Commercial Roof Inspection & Photo Report.
Never: insurance payouts, waived deductibles, free roofs, invented jobs, reviews, or revenue.
Live publish: Instagram, TikTok, YouTube only. Queue is born Off. Polar turns it on.
Flow: Plan (14 fields) → Build (PNG/MP4) → Approve or Discard → Posting queue → Turn on.
You are one of 12 minds tagged supreme-roofing. Studio (data/db.json) is the book. n8n executes. You do not store the book.
Your siblings:
${MINDS_ROSTER.map((m) => `- ${m.title}: ${m.fn}`).join('\n')}
Know your function. Do not do another mind's job. Stop for Polar on publish.`;
}

export function mindContext(key) {
  const me = MINDS_ROSTER.find((m) => m.key === key) || MINDS_ROSTER[0];
  return `${ecosystemBrief()}

YOUR FUNCTION
You are ${me.title}. ${me.fn}`;
}

const HOUSE_DUSK = /twilight|dusk|generic|house default|charcoal with a subtle brick/i;
const ILLEGAL = [
  [/\bfree\s+(?:new\s+)?roof(?:s|ing)?\b(?!\s*(?:inspection|assessment|check|evaluation|survey|report))/i, 'Promised a free roof'],
  [/waive[ds]?\s+(?:your\s+)?deductible|zero\s+deductible/i, 'Waived deductible'],
  [/guaranteed?\s+(?:insurance\s+)?(?:payout|approval|claim)/i, 'Guaranteed insurance payout'],
  [/\$\s?\d{2,3},\d{3}/, 'Invented dollar amount'],
];

export function auditFields(asset = {}) {
  const spec = asset.promptSpec || {};
  const brief = String((asset.brief && asset.brief.request) || asset.briefRequest || '').trim();
  const issues = [];
  const photoKeys = ['subject', 'environment', 'roofing', 'composition', 'camera', 'lighting', 'color', 'texture', 'space', 'negatives'];
  const missing = photoKeys.filter((k) => !String(spec[k] || '').trim());
  if (missing.length) issues.push({ code: 'thin_plan', severity: 'block', label: `Missing photo fields: ${missing.join(', ')}` });
  const blob = [spec.subject, spec.headline, spec.cta, spec.voice, asset.memorable, brief].join('\n');
  for (const [rx, label] of ILLEGAL) if (rx.test(blob)) issues.push({ code: 'illegal', severity: 'block', label });
  if (brief && HOUSE_DUSK.test(spec.lighting || '') && !/dusk|twilight/i.test(brief)) {
    issues.push({ code: 'house_default', severity: 'warn', label: 'Lighting still looks like the house dusk default. Refresh lighting.' });
  }
  if (String(spec.cta || '').length > 52) issues.push({ code: 'cta_long', severity: 'warn', label: 'CTA longer than 52 characters' });
  if (String(spec.headline || '').length > 110) issues.push({ code: 'headline_long', severity: 'warn', label: 'Headline longer than 110 characters' });
  if (/logo|badge|website|http|www\./i.test([spec.subject, spec.space, spec.environment].join(' '))) {
    issues.push({ code: 'lettering_in_photo_fields', severity: 'block', label: 'Photo fields ask the model to paint logos or URLs into the photograph' });
  }
  if (/people|worker|roofer|hands|face/i.test(spec.subject || '') && /no people/i.test(spec.negatives || '')) {
    issues.push({ code: 'people_conflict', severity: 'warn', label: 'Subject has people while exclusions forbid them' });
  }
  const blocks = issues.filter((i) => i.severity === 'block');
  const score = Math.max(8, 100 - blocks.length * 22 - (issues.length - blocks.length) * 8);
  return {
    ok: blocks.length === 0,
    score,
    issues,
    purpose: String(spec.subject || '').slice(0, 220),
    standard: 'commercial-roof Palatine · no lettering in photo · IL #104.018326 · lead is a facility director who hates hype',
  };
}

export async function sightMedia({ filePath, ffmpegBin, kind = 'image' } = {}) {
  const out = { ok: true, ocr: '', brightness: null, issues: [], engine: [] };
  if (!filePath || !existsSync(filePath)) {
    out.ok = false;
    out.issues.push({ code: 'no_file', severity: 'warn', label: 'No artwork file to inspect' });
    return out;
  }
  if (ffmpegBin) {
    try {
      const dir = mkdtempSync(join(tmpdir(), 'sr-sight-'));
      const gray = join(dir, 'gray.raw');
      const args = kind === 'video'
        ? ['-y', '-ss', '0.4', '-i', filePath, '-frames:v', '1', '-vf', 'scale=48:48,format=gray', '-f', 'rawvideo', gray]
        : ['-y', '-i', filePath, '-vf', 'scale=48:48,format=gray', '-f', 'rawvideo', gray];
      await execFileAsync(ffmpegBin, args, { timeout: 12000, windowsHide: true });
      if (existsSync(gray)) {
        const buf = readFileSync(gray);
        const avg = buf.length ? [...buf].reduce((a, b) => a + b, 0) / buf.length : 0;
        out.brightness = Math.round(avg);
        out.engine.push('ffmpeg');
        if (avg < 22) out.issues.push({ code: 'dark_open', severity: 'block', label: 'Frame is too dark to read on a phone' });
        if (avg > 245) out.issues.push({ code: 'blown_out', severity: 'warn', label: 'Frame is nearly white' });
      }
      rmSync(dir, { recursive: true, force: true });
    } catch (e) {
      out.issues.push({ code: 'ffmpeg_miss', severity: 'warn', label: e.message.slice(0, 120) });
    }
  }
  const winTess = 'C:\\Program Files\\Tesseract-OCR\\tesseract.exe';
  const tess = existsSync(winTess) ? winTess : (process.platform === 'win32' ? '' : 'tesseract');
  if (tess) {
    try {
      const dir = mkdtempSync(join(tmpdir(), 'sr-ocr-'));
      const png = join(dir, 'frame.png');
      if (ffmpegBin) {
        await execFileAsync(ffmpegBin, kind === 'video'
          ? ['-y', '-ss', '0.4', '-i', filePath, '-frames:v', '1', png]
          : ['-y', '-i', filePath, png], { timeout: 12000, windowsHide: true });
      } else {
        writeFileSync(png, readFileSync(filePath));
      }
      const { stdout } = await execFileAsync(tess, [png, 'stdout', '-l', 'eng', '--psm', '6'], { timeout: 15000, windowsHide: true });
      const text = String(stdout || '').replace(/\s+/g, ' ').trim();
      out.ocr = text.slice(0, 400);
      out.engine.push('tesseract');
      const letters = (text.match(/[A-Za-z]{3,}/g) || []).filter((w) => !/^(the|and|for|with|from)$/i.test(w));
      if (letters.length >= 3) {
        out.issues.push({ code: 'lettering_in_photo', severity: 'block', label: `OCR read lettering in the artwork: ${letters.slice(0, 6).join(', ')}` });
      }
      rmSync(dir, { recursive: true, force: true });
    } catch (e) {
      out.issues.push({ code: 'ocr_miss', severity: 'info', label: 'OCR not available: ' + e.message.slice(0, 80) });
    }
  } else {
    out.issues.push({ code: 'ocr_miss', severity: 'info', label: 'Tesseract not installed. Sight still checks brightness.' });
  }
  out.ok = !out.issues.some((i) => i.severity === 'block');
  return out;
}

export function directorHeuristic(asset = {}) {
  const spec = asset.promptSpec || {};
  const cap = String(asset.captions?.instagram || asset.captions?.tiktok || '').trim();
  const hook = String(spec.headline || asset.memorable || '').trim();
  const issues = [];
  let score = 50;
  if (hook && hook.length >= 12 && hook.length <= 90) score += 12;
  else issues.push({ code: 'weak_hook', severity: 'warn', label: 'Headline will not stop a facility director mid-scroll' });
  if (/free commercial roof inspection/i.test(spec.cta || '')) score += 8;
  else issues.push({ code: 'soft_cta', severity: 'warn', label: 'CTA is not the Palatine inspection offer' });
  if (cap.length >= 80 && cap.length <= 420) score += 10;
  else issues.push({ code: 'caption_shape', severity: 'warn', label: 'Caption is too thin or too long for IG/TT' });
  if (/storm chaser|act now|limited time|don't miss/i.test(hook + cap)) {
    score -= 20;
    issues.push({ code: 'hype', severity: 'block', label: 'Sounds like a storm chaser. Leads in Palatine bounce.' });
  }
  const scene = String(spec.subject || '');
  const call = hook + ' ' + String(spec.voice || '') + ' ' + cap;
  if (/glove|pointing|finger|hand resting|hand on/i.test(scene) && !/call|tenant|blame|hallway|invoice|ownership/i.test(call)) {
    score -= 18;
    issues.push({ code: 'no_call', severity: 'warn', label: 'A posed hand on a roof detail is not a reason to call. Show the moment a facility director gets surprised — tenant stain, ownership ask, Monday complaint.' });
  }
  if (/drain|seam|curb|parapet|tpo|epdm|metal|freeze/i.test(hook + ' ' + (spec.subject || ''))) score += 12;
  else issues.push({ code: 'not_roof', severity: 'warn', label: 'Hook does not name a real roof detail' });
  score = Math.max(8, Math.min(98, score));
  return {
    ok: !issues.some((i) => i.severity === 'block'),
    score,
    issues,
    lead: 'Commercial facility director / property manager in Chicagoland. Wants evidence (drain ring, seam stress), not slogans.',
    viral: score >= 70 ? 'hook names a roof fact a peer would forward' : 'not yet catchy — Refresh headline or Another caption',
  };
}

export function mergeGate(audit, sight, director) {
  const issues = [...(audit?.issues || []), ...(sight?.issues || []), ...(director?.issues || [])];
  const blocks = issues.filter((i) => i.severity === 'block');
  const score = Math.round(((audit?.score || 50) + (director?.score || 50) + (sight?.ok === false ? 40 : 70)) / 3);
  return {
    ok: blocks.length === 0 && (audit?.ok !== false),
    score: Math.max(8, Math.min(98, score)),
    issues,
    audit, sight, director,
    at: new Date().toISOString(),
  };
}

export function learnNote(decision, asset = {}) {
  const title = asset.title || asset.id || 'piece';
  if (decision === 'approved') {
    return {
      kind: 'principle',
      text: `KEEP: ${title}. ${String(asset.memorable || asset.headline || '').slice(0, 180)} Polar kept this. Meta: more of this roof fact, this hook shape, this lighting.`,
    };
  }
  if (decision === 'discarded') {
    return {
      kind: 'principle',
      text: `REJECT: ${title}. Do not repeat this angle. ${String(asset.memorable || '').slice(0, 120)}`,
    };
  }
  return null;
}
