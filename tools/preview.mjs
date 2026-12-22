// Supreme Roofing Studio — Live Multi-Modal Production Server (Port 9920)
// Powers:
// - Live Multi-Provider AI Text & Structured JSON (DeepSeek, OpenAI, xAI Grok, Anthropic, Perplexity)
// - Photorealistic AI Roof Photography + Headless Chromium Agency Ad Compositor (.png 1080x1350 / 1080x1920 / 1920x1080)
// - Real Spoken Voiceover Synthesis (.mp3 via ElevenLabs, OpenAI TTS, or Built-In Studio Voice + FFmpeg mastering)
// - Real H.264 Video Reel Producer (.mp4 via FFmpeg Ken Burns multi-scene + synced voiceover audio)
// - Persistent Disk Database (data/db.json + data/files/) with HTTP 206 Range streaming for smooth video/audio
// - Post-Approval Execution (Instagram, TikTok, YouTube via n8n Publish Router + GoHighLevel CRM) + Auto-Scheduler

import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KB, SOURCES, PROOFS } from '../seed/kb.mjs';
import { SALES_ASSETS } from '../seed/assets-sales.mjs';
import { MARKETING_ASSETS, CAMPAIGNS } from '../seed/assets-marketing.mjs';
import { VISUAL_SOURCES, VISUAL_BRAND, VISUAL_KB, VISUAL_ASSETS, VISUAL_SERIES } from '../seed/visual.mjs';
import { contentHash, lintAsset } from '../site/js/governance.js';
import * as ENGINE from '../site/js/engine.js';
import { TYPES } from '../site/js/types.js';
import { PROMPT_FIELDS, PROMPT_KEYS, PHOTO_KEYS, HOUSE_SPEC, sanitizePromptPatch, mergePromptSpec, effectivePromptSpec, mediaPromptOf, mediaPayloadOf } from '../site/js/prompt-fields.js';
import * as N8N from './n8n-bridge.mjs';
import * as CRM from './crm.mjs';
import { MINDS_ROSTER, ecosystemBrief, mindContext, auditFields, sightMedia, directorHeuristic, mergeGate, learnNote } from './cognition.mjs';
import * as NET from './network-review.mjs';
import * as LEADS from './leads.mjs';
import * as REPORT from './photo-report.mjs';
import QRCode from 'qrcode';

const SITE_URL = 'https://supremeroofingus.com';
const SITE_QR = await QRCode.toDataURL(SITE_URL, {
  margin: 2,
  width: 420,
  errorCorrectionLevel: 'H',
  color: { dark: '#161513', light: '#FFFFFF' },
});

const execFileAsync = promisify(execFile);
const root = fileURLToPath(new URL('..', import.meta.url));
const site = join(root, 'site');
const dataDir = join(root, 'data');
const filesDir = join(dataDir, 'files');
const tmpDir = join(dataDir, 'tmp');
const dbFile = join(dataDir, 'db.json');
const envFile = join(root, '.env');
const port = Number(process.env.PORT || 9920);
const isMock = process.env.MOCK === '1';

mkdirSync(filesDir, { recursive: true });
mkdirSync(tmpDir, { recursive: true });

// Locate FFmpeg & Headless Edge for real PNG compositing & MP4 video rendering
const FFMPEG_BIN = [
  process.env.FFMPEG_PATH,
  'C:\\Users\\polar\\ffmpeg\\bin\\ffmpeg.exe',
  'ffmpeg',
].find((p) => p && (p === 'ffmpeg' || existsSync(p)));

const EDGE_BIN = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find((p) => existsSync(p)) || '';

const LOGO_JPG_PATH = join(site, 'brand', 'sr-logo-official-800.jpg');
const LOGO_DATA_URI = existsSync(LOGO_JPG_PATH)
  ? 'data:image/jpeg;base64,' + readFileSync(LOGO_JPG_PATH).toString('base64')
  : '';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

// ───────── Environment & API Key Management
const ENV_KEYS = [
  'DEFAULT_TEXT_PROVIDER',
  'DEEPSEEK_API_KEY', 'DEEPSEEK_BASE_URL', 'DEEPSEEK_MODEL',
  'OPENAI_API_KEY', 'OPENAI_MODEL',
  'XAI_API_KEY', 'XAI_MODEL',
  'ANTHROPIC_API_KEY', 'ANTHROPIC_MODEL',
  'PERPLEXITY_API_KEY',
  'HIGGSFIELD_API_KEY', 'HIGGSFIELD_API_URL',
  'RUNWAY_API_KEY',
  'SEEDANCE_API_KEY', 'SEEDANCE_API_URL',
  'FAL_KEY', 'FAL_IMAGE_MODEL',
  'ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_ID',
  'PUBLISH_WEBHOOK_URL', 'CRM_WEBHOOK_URL', 'PROMPT_WEBHOOK_URL', 'ENGINE_WEBHOOK_URL', 'ORCHESTRATOR_WEBHOOK_URL', 'WEEK_WEBHOOK_URL', 'REVIEW_WEBHOOK_URL',
  'AUDITOR_WEBHOOK_URL', 'SIGHT_WEBHOOK_URL', 'DIRECTOR_WEBHOOK_URL', 'META_WEBHOOK_URL', 'ENGINE_VIA_N8N',
  'META_ACCESS_TOKEN', 'IG_USER_ID',
  'TIKTOK_ACCESS_TOKEN',
  'YOUTUBE_API_KEY',
  'N8N_API_URL', 'N8N_API_KEY', 'N8N_OWNER_TAG', 'STUDIO_PUBLIC_URL',
];

function bootstrapEnv() {
  if (!existsSync(envFile)) {
    const siblingEnv = join(root, '..', '..', 'Supreme Adjusting', 'marketing-ai', '.env');
    let dsKey = '';
    if (existsSync(siblingEnv)) {
      for (const line of readFileSync(siblingEnv, 'utf8').split(/\r?\n/)) {
        const m = line.match(/^DEEPSEEK_API_KEY=(.+)$/);
        if (m) dsKey = m[1].trim();
      }
    }
    const initial = [
      'DEFAULT_TEXT_PROVIDER=deepseek',
      `DEEPSEEK_API_KEY=${dsKey}`,
      'DEEPSEEK_BASE_URL=https://api.deepseek.com',
      'DEEPSEEK_MODEL=deepseek-chat',
      'OPENAI_API_KEY=',
      'OPENAI_MODEL=gpt-4o',
      'XAI_API_KEY=',
      'XAI_MODEL=grok-3-mini',
      'ANTHROPIC_API_KEY=',
      'ANTHROPIC_MODEL=claude-sonnet-4-20250514',
      'PERPLEXITY_API_KEY=',
      'HIGGSFIELD_API_KEY=',
      'HIGGSFIELD_API_URL=',
      'RUNWAY_API_KEY=',
      'SEEDANCE_API_KEY=',
      'SEEDANCE_API_URL=',
      'ELEVENLABS_API_KEY=',
      'ELEVENLABS_VOICE_ID=JBFqnCBsd6RMkjVDRZzb',
      'PUBLISH_WEBHOOK_URL=',
      'CRM_WEBHOOK_URL=',
      'META_ACCESS_TOKEN=',
      'IG_USER_ID=',
      'TIKTOK_ACCESS_TOKEN=',
    ].join('\n') + '\n';
    writeFileSync(envFile, initial, 'utf8');
  }
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) process.env[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '');
  }
  if (!process.env.FAL_KEY) {
    const falTxt = join(process.env.USERPROFILE || '', 'OneDrive', 'Desktop', 'falai.txt');
    if (existsSync(falTxt)) {
      const raw = readFileSync(falTxt, 'utf8');
      const cleaned = String(
        (raw.match(/fal_sk_[A-Za-z0-9_:\-]+/) || [])[0]
        || (raw.match(/^\s*FAL_KEY\s*=\s*(\S+)/im) || [])[1]
        || '',
      ).trim();
      if (cleaned.startsWith('fal_sk_')) {
        process.env.FAL_KEY = cleaned;
        try {
          const map = new Map();
          for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
            const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
            if (m) map.set(m[1], m[2]);
          }
          map.set('FAL_KEY', cleaned);
          if (!map.get('FAL_IMAGE_MODEL')) map.set('FAL_IMAGE_MODEL', 'fal-ai/flux/dev');
          const lines = [];
          for (const k of ENV_KEYS) lines.push(`${k}=${map.get(k) ?? process.env[k] ?? ''}`);
          writeFileSync(envFile, lines.join('\n') + '\n', 'utf8');
        } catch { /* keep process.env only */ }
      }
    }
  }
  if (!process.env.FAL_IMAGE_MODEL) process.env.FAL_IMAGE_MODEL = 'fal-ai/flux/dev';
}
bootstrapEnv();

function saveEnvUpdates(updates) {
  const map = new Map();
  if (existsSync(envFile)) {
    for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) map.set(m[1], m[2]);
    }
  }
  for (const [k, v] of Object.entries(updates || {})) {
    if (!ENV_KEYS.includes(k)) continue;
    const val = String(v ?? '').trim();
    map.set(k, val);
    process.env[k] = val;
  }
  const lines = [];
  for (const k of ENV_KEYS) lines.push(`${k}=${map.get(k) ?? process.env[k] ?? ''}`);
  writeFileSync(envFile, lines.join('\n') + '\n', 'utf8');
}

const mask = (s) => {
  const v = String(s || '').trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v.length > 42 ? v.slice(0, 34) + '…' : v;
  if (v.length <= 8) return '••••••••';
  return v.slice(0, 5) + '••••' + v.slice(-4);
};

// ───────── Seed & Persistent Disk Database
function buildSeed() {
  const seed = {};
  for (const it of [...SOURCES, ...KB, ...PROOFS, ...VISUAL_SOURCES, ...VISUAL_BRAND, ...VISUAL_KB]) seed['kb/' + it.id] = it;
  for (const a of [...SALES_ASSETS, ...MARKETING_ASSETS, ...VISUAL_ASSETS]) {
    const { priorVersions = [], ...asset } = a;
    seed['assets/' + a.id] = asset;
  }
  for (const c of [...CAMPAIGNS, ...VISUAL_SERIES]) seed['campaigns/' + c.id] = c;
  seed['settings/meta'] = { seededAt: new Date().toISOString(), seedVersion: 3, nextAssetNumber: 13, nextCampaignNumber: 2 };
  return seed;
}

let dbState = { docs: {}, files: {} };
if (!isMock) {
  if (existsSync(dbFile)) {
    try {
      dbState = JSON.parse(readFileSync(dbFile, 'utf8'));
      dbState.docs ||= {};
      dbState.files ||= {};
    } catch {
      dbState = { docs: buildSeed(), files: {} };
    }
  } else {
    dbState = { docs: buildSeed(), files: {} };
    writeFileSync(dbFile, JSON.stringify(dbState, null, 2), 'utf8');
  }
}

let flushTimer = null;
function saveDbNow() {
  if (isMock) return;
  clearTimeout(flushTimer);
  writeFileSync(dbFile, JSON.stringify(dbState, null, 2), 'utf8');
}
function saveDbSoon() {
  if (isMock) return;
  clearTimeout(flushTimer);
  flushTimer = setTimeout(saveDbNow, 150);
}

if (!isMock) {
  const seeded = CRM.ensureSeed(dbState);
  const keyed = CRM.ensureApiKey(dbState);
  if (seeded || keyed) saveDbNow();
}

// ───────── HTTP Helpers
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, X-API-Key, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  });
  res.end(body);
}

async function readJsonBody(req, limit = 80_000_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += b.length;
    if (size > limit) throw new Error('Payload too large');
    chunks.push(b);
  }
  if (!size) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

// ───────── Multi-Provider AI Text & JSON Engine
function listCustomApis() {
  const raw = dbState?.docs?.['config/customApis'];
  return Array.isArray(raw) ? raw.map((a) => NET.normalizeConnector(a, a)) : [];
}
function customApiOf(id) {
  return listCustomApis().find((a) => a.id === id) || null;
}
function saveCustomApis(list) {
  dbState.docs['config/customApis'] = list;
  saveDbNow();
}

function pickTextProvider(requested) {
  const order = [
    requested,
    process.env.DEFAULT_TEXT_PROVIDER,
    'deepseek',
    'openai',
    'xai',
    'anthropic',
  ].filter(Boolean);
  for (const p of order) {
    const custom = customApiOf(p);
    if (custom && custom.kind === 'openai_compatible' && custom.url && (custom.auth === 'none' || custom.key)) return custom.id;
    if (p === 'deepseek' && process.env.DEEPSEEK_API_KEY) return 'deepseek';
    if (p === 'openai' && process.env.OPENAI_API_KEY) return 'openai';
    if (p === 'xai' && process.env.XAI_API_KEY) return 'xai';
    if (p === 'anthropic' && process.env.ANTHROPIC_API_KEY) return 'anthropic';
    if (p === 'perplexity' && process.env.PERPLEXITY_API_KEY) return 'perplexity';
  }
  return null;
}

function openAiCompatibleSpec(provider) {
  const custom = customApiOf(provider);
  if (custom && custom.kind === 'openai_compatible') {
    let base = String(custom.url || '').trim().replace(/\/+$/, '');
    if (!base) return null;
    const url = /\/chat\/completions$/i.test(base) ? base : `${base.replace(/\/v1$/i, '')}/v1/chat/completions`;
    return { url, key: custom.key || 'local', model: custom.model || 'gpt-4o', headers: NET.connectorHeaders(custom) };
  }
  if (provider === 'deepseek') {
    const base = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');
    return { url: `${base}/chat/completions`, key: process.env.DEEPSEEK_API_KEY, model: process.env.DEEPSEEK_MODEL || 'deepseek-chat' };
  }
  if (provider === 'openai') {
    return { url: 'https://api.openai.com/v1/chat/completions', key: process.env.OPENAI_API_KEY, model: process.env.OPENAI_MODEL || 'gpt-4o' };
  }
  if (provider === 'xai') {
    return { url: 'https://api.x.ai/v1/chat/completions', key: process.env.XAI_API_KEY, model: process.env.XAI_MODEL || 'grok-3-mini' };
  }
  if (provider === 'perplexity') {
    return { url: 'https://api.perplexity.ai/chat/completions', key: process.env.PERPLEXITY_API_KEY, model: 'sonar' };
  }
  return null;
}

function specAuthHeaders(spec) {
  return { 'Content-Type': 'application/json', ...(spec?.headers || { Authorization: `Bearer ${spec?.key}` }) };
}

async function callAnthropic(prompt, jsonOnly = false) {
  const model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514';
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      temperature: jsonOnly ? 0.2 : 0.4,
      messages: [{ role: 'user', content: jsonOnly ? `${prompt}\n\nReturn ONLY valid JSON with no markdown fences or extra text.` : prompt }],
    }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error?.message || `Anthropic HTTP ${r.status}`);
  const text = (data.content || []).map((c) => c.text || '').join('');
  return { text, model };
}

// Every Studio engine prompt (interpret, draft, critique, revise...) is executed by the n8n
// "Motor de Funciones IA" workflow when it is wired. Any n8n failure falls back to the direct provider.
const engineStats = { calls: 0, viaN8n: 0, fallbacks: 0, lastError: '', lastAt: '', byFn: {} };
function engineHookUrl() {
  if (String(process.env.ENGINE_VIA_N8N || '').toLowerCase() === 'off') return '';
  return String(process.env.ENGINE_WEBHOOK_URL || '').trim();
}
async function callEngineWorkflow(mode, body) {
  const url = engineHookUrl();
  if (!url || (body.search && process.env.PERPLEXITY_API_KEY)) return null;
  const prov = pickTextProvider(body.provider);
  if (prov && prov !== 'deepseek') return null;
  const fn = String(body.fn || 'libre').slice(0, 40);
  engineStats.calls++;
  engineStats.lastAt = new Date().toISOString();
  const slot = (engineStats.byFn[fn] ||= { n8n: 0, fallback: 0, lastMs: 0 });
  const t0 = Date.now();
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fn, mode, prompt: String(body.prompt || ''), tier: body.tier || 'default', source: body.source || 'studio' }),
      signal: AbortSignal.timeout(260000),
    });
    const text = await r.text();
    let j = {};
    try { j = text ? JSON.parse(text) : {}; } catch { j = {}; }
    if (Array.isArray(j)) j = j[0] || {};
    const usable = r.ok && j.ok !== false && (mode === 'json' ? j.data && typeof j.data === 'object' : typeof j.text === 'string' && j.text.trim());
    if (!usable) throw new Error(j.error || `n8n HTTP ${r.status}`);
    engineStats.viaN8n++; slot.n8n++; slot.lastMs = Date.now() - t0;
    return j;
  } catch (e) {
    engineStats.fallbacks++; slot.fallback++;
    engineStats.lastError = `${fn}: ${e.cause?.code || e.message}`.slice(0, 240);
    console.warn('[engine→n8n] fallback directo:', engineStats.lastError);
    return null;
  }
}

async function handleAiText(req, res, body) {
  const routed = await callEngineWorkflow('text', body);
  if (routed) {
    const meta = { model: routed.model || 'deepseek-chat', provider: 'n8n', fn: routed.fn, flags: routed.flags || [] };
    if (body.stream) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify({ delta: routed.text })}\n\n`);
      res.write('data: [DONE]\n\n');
      return res.end();
    }
    return sendJson(res, 200, { text: routed.text, ...meta });
  }
  const useSearch = !!body.search && !!process.env.PERPLEXITY_API_KEY;
  const prov = useSearch ? 'perplexity' : pickTextProvider(body.provider);
  if (!prov) {
    return sendJson(res, 400, { error: 'No AI connector configured yet. Open Connectors to paste a key or add a local chat API.' });
  }

  if (prov === 'anthropic') {
    const out = await callAnthropic(body.prompt || '', false);
    if (body.stream) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify({ delta: out.text })}\n\n`);
      res.write('data: [DONE]\n\n');
      return res.end();
    }
    return sendJson(res, 200, { text: out.text, model: out.model, provider: prov });
  }

  const spec = openAiCompatibleSpec(prov);
  if (body.stream && prov !== 'perplexity') {
    const upstream = await fetch(spec.url, {
      method: 'POST',
      headers: specAuthHeaders(spec),
      body: JSON.stringify({
        model: spec.model,
        stream: true,
        temperature: 0.4,
        max_tokens: 4096,
        messages: [{ role: 'user', content: String(body.prompt || '') }],
      }),
    });
    if (!upstream.ok) {
      const err = await upstream.json().catch(() => ({}));
      return sendJson(res, upstream.status, { error: err.error?.message || `${prov} API HTTP ${upstream.status}` });
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    const reader = upstream.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const l of lines) {
        const trimmed = l.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload);
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) res.write(`data: ${JSON.stringify({ delta })}\n\n`);
        } catch {}
      }
    }
    res.write('data: [DONE]\n\n');
    return res.end();
  }

  const upstream = await fetch(spec.url, {
    method: 'POST',
    headers: specAuthHeaders(spec),
    body: JSON.stringify({
      model: spec.model,
      temperature: 0.4,
      max_tokens: 4096,
      messages: [{ role: 'user', content: String(body.prompt || '') }],
    }),
  });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) return sendJson(res, upstream.status, { error: data.error?.message || `${prov} API HTTP ${upstream.status}` });
  const text = data.choices?.[0]?.message?.content || '';
  const sources = Array.isArray(data.citations) ? data.citations.map((u) => ({ url: u, title: u })) : undefined;
  return sendJson(res, 200, { text, model: spec.model, provider: prov, sources });
}

function extractJsonObject(raw) {
  const fenced = String(raw || '').match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : String(raw || '');
  const s = candidate.indexOf('{');
  const e = candidate.lastIndexOf('}');
  if (s < 0 || e <= s) throw new Error('Model did not return a JSON object');
  return JSON.parse(candidate.slice(s, e + 1));
}

async function handleAiJson(req, res, body) {
  const routed = await callEngineWorkflow('json', body);
  if (routed) return sendJson(res, 200, { data: routed.data, provider: 'n8n', fn: routed.fn, flags: routed.flags || [] });
  const prov = pickTextProvider(body.provider);
  if (!prov) return sendJson(res, 400, { error: 'No AI connector configured. Open Connectors to connect an engine or a local API.' });

  const prompt = String(body.prompt || '') + '\n\nIMPORTANT: Output ONLY a single valid JSON object. Do not wrap in commentary.';
  if (prov === 'anthropic') {
    const out = await callAnthropic(prompt, true);
    return sendJson(res, 200, { data: extractJsonObject(out.text), provider: prov });
  }
  const spec = openAiCompatibleSpec(prov);
  const payload = {
    model: spec.model,
    temperature: Number.isFinite(Number(body.temperature)) ? Math.min(1.2, Math.max(0, Number(body.temperature))) : 0.2,
    max_tokens: 3400,
    messages: [
      { role: 'system', content: 'You reply strictly with one valid JSON object and nothing else.' },
      { role: 'user', content: prompt },
    ],
  };
  if (prov === 'deepseek' || prov === 'openai') payload.response_format = { type: 'json_object' };
  const upstream = await fetch(spec.url, {
    method: 'POST',
    headers: specAuthHeaders(spec),
    body: JSON.stringify(payload),
  });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) return sendJson(res, upstream.status, { error: data.error?.message || `${prov} JSON HTTP ${upstream.status}` });
  const text = data.choices?.[0]?.message?.content || '{}';
  return sendJson(res, 200, { data: extractJsonObject(text), provider: prov });
}

// ───────── File Store Helper
function saveFileBuffer(buf, mime, origName = 'file') {
  const ext = mime === 'image/svg+xml' ? '.svg'
    : mime === 'image/jpeg' ? '.jpg'
    : mime === 'image/webp' ? '.webp'
    : mime === 'video/mp4' ? '.mp4'
    : mime === 'audio/mpeg' ? '.mp3'
    : mime === 'audio/wav' ? '.wav'
    : '.png';
  const id = 'FILE_' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
  const filename = id + ext;
  writeFileSync(join(filesDir, filename), buf);
  const kind = mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : 'image';
  const meta = { id, filename, name: String(origName).slice(0, 120), mime, sizeBytes: buf.length, kind, createdAt: new Date().toISOString() };
  dbState.files[id] = meta;
  saveDbSoon();
  return { ...meta, url: '/_blob/' + id };
}

function getStoredFileBuffer(fileId) {
  if (!fileId) return null;
  const cleanId = String(fileId).replace(/^\/_blob\//, '').trim();
  const meta = dbState.files?.[cleanId];
  if (!meta) return null;
  const p = join(filesDir, meta.filename);
  if (!existsSync(p)) return null;
  return { meta, buffer: readFileSync(p), path: p };
}

function deleteStoredFile(fileId) {
  const cleanId = String(fileId || '').replace(/^\/_blob\//, '').trim();
  const meta = dbState.files?.[cleanId];
  if (!meta) return false;
  const p = join(filesDir, meta.filename);
  try { if (existsSync(p)) unlinkSync(p); } catch { /* keep going */ }
  delete dbState.files[cleanId];
  return true;
}

function fileUsedByOtherAsset(fileId, exceptAssetId) {
  for (const [k, d] of Object.entries(dbState.docs || {})) {
    if (!/^assets\/[^/]+$/.test(k)) continue;
    const aid = k.slice('assets/'.length);
    if (aid === exceptAssetId) continue;
    if ((d.images || []).some((i) => i.id === fileId)) return true;
    if ([d.videoUrl, d.audioUrl, d.referenceFileId].some((u) => String(u || '').includes(fileId))) return true;
  }
  return false;
}

function deleteAssetDoc(id) {
  const key = `assets/${id}`;
  const doc = dbState.docs[key];
  if (!doc) return false;
  const ids = new Set();
  for (const i of doc.images || []) if (i?.id) ids.add(i.id);
  for (const u of [doc.videoUrl, doc.audioUrl, doc.referenceFileId]) {
    const s = String(u || '');
    const blob = s.match(/_blob\/([^/?#]+)/);
    const file = s.match(/FILE_[A-Z0-9]+/);
    if (blob) ids.add(blob[1]);
    else if (file) ids.add(file[0]);
    else if (s.startsWith('FILE_')) ids.add(s);
  }
  delete dbState.docs[key];
  delete dbState.docs[`approvals/${id}`];
  for (const k of Object.keys(dbState.docs)) {
    if (k.startsWith('distribution/') && dbState.docs[k]?.assetId === id) delete dbState.docs[k];
  }
  for (const fid of ids) {
    if (!fileUsedByOtherAsset(fid, id)) deleteStoredFile(fid);
  }
  saveDbNow();
  return true;
}

// ───────── Photoreal AI Roof Photography + Headless Chromium Agency Ad Compositor (.png)
const escHtml = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function boostPhotorealPrompt(promptText) {
  const core = String(promptText || '').trim();
  const quality = [
    'ultra-detailed photorealistic commercial roofing photograph',
    'shot on full-frame 85mm f/1.8, tack-sharp focus on the drain grate and membrane grain',
    'visible micro-texture on TPO, fine grit, wet leaf edges, subtle cold vapor in breath air',
    'tiny water beads on metal coping, natural frost bloom near the drain ring',
    '8K clarity, high dynamic range without plastic HDR, cinematic but documentary',
    'no text, no watermark, no logos, no painted lettering, no illustration, no CGI look',
  ].join(', ');
  if (/8[kK]|tack-sharp|water beads|photorealistic commercial roofing photograph/i.test(core)) {
    return core.slice(0, 11000);
  }
  return `${core} ${quality}`.replace(/\s+/g, ' ').trim().slice(0, 11000);
}

async function fetchCleanPhotorealRoofBuffer(promptText, W = 1080, H = 1350, seedOffset = 0) {
  const core = boostPhotorealPrompt(promptText || 'Modern commercial industrial flat TPO roof in suburban Chicago Illinois, crisp welded membrane seams, clean metal parapet flashing and roof drain in sharp foreground focus');
  const extras = /no text|no watermark/i.test(core) ? '' : ', no text, no watermark, no logos';
  const cleanPrompt = (core + extras).slice(0, 1800);

  const seed = Math.floor((Date.now() / 1000) % 90000) + seedOffset;
  const reqH = Math.min(1600, Math.round(H * 1.1));
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}?width=${W}&height=${reqH}&nologo=true&seed=${seed}`;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(18000) });
    if (r.ok && (r.headers.get('content-type') || '').startsWith('image/')) {
      const rawBuf = Buffer.from(await r.arrayBuffer());
      if (rawBuf.length > 8000) {
        // Crop bottom 9% via FFmpeg so zero external watermark ever appears
        if (FFMPEG_BIN) {
          const inTmp = join(tmpDir, `raw_${Date.now()}_${seedOffset}.jpg`);
          const outTmp = join(tmpDir, `crop_${Date.now()}_${seedOffset}.jpg`);
          try {
            writeFileSync(inTmp, rawBuf);
            await execFileAsync(FFMPEG_BIN, ['-y', '-i', inTmp, '-vf', 'crop=iw:ih*0.90:0:0', '-q:v', '2', outTmp], { timeout: 12000, windowsHide: true });
            const cropped = readFileSync(outTmp);
            try { unlinkSync(inTmp); unlinkSync(outTmp); } catch {}
            return { buffer: cropped, mime: 'image/jpeg' };
          } catch {
            try { unlinkSync(inTmp); unlinkSync(outTmp); } catch {}
          }
        }
        return { buffer: rawBuf, mime: 'image/jpeg' };
      }
    }
  } catch {}

  // Fallback to local fixture roof photo if offline
  const fallbackPath = join(root, 'tests', 'fixture-roof.png');
  if (existsSync(fallbackPath)) {
    return { buffer: readFileSync(fallbackPath), mime: 'image/png' };
  }
  return null;
}

function buildAdCardHtml({ W, H, headline, subhead, kicker, cta, bgDataUri }) {
  const headText = String(headline || '').trim();
  const hSize = headText.length > 42 ? 40 : 52;
  const line = String(cta || 'Free Roof Inspection & Photo Report').replace(/\s*→\s*$/, '');
  const note = String(subhead || '').replace(/industrial facility director\s*[·•\-]\s*/i, '').replace(/^commercial & industrial roofs\s*[·•\-]\s*palatine,?\s*il\.?$/i, '').trim();
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Syne:wght@700;800&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${W}px; height: ${H}px; overflow: hidden;
    background: #ffffff;
    font-family: 'Plus Jakarta Sans', 'Segoe UI', sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .canvas { position: relative; width: ${W}px; height: ${H}px; overflow: hidden; }
  .bg-photo {
    position: absolute; left: 0; right: 0; top: 0;
    width: 100%; height: 100%;
    object-fit: cover; object-position: center 40%;
  }
  .bg-fallback { position: absolute; inset: 0; background: #1c1916; }
  .plate {
    position: absolute; left: 0; right: 0; bottom: 0; z-index: 4;
    height: auto;
    background: #ffffff;
    color: #161513;
    border-top: 6px solid #8d1203;
    padding: 16px 32px 18px;
    display: grid; grid-template-columns: 1fr 300px; column-gap: 24px; row-gap: 8px; align-items: start;
  }
  .head { display: contents; }
  .brand-row { display: flex; align-items: center; gap: 14px; min-width: 0; }
  .rail { grid-column: 2; grid-row: 1 / span 2; display: flex; flex-direction: column; align-items: center; gap: 8px; }
  .qr-wrap { position: relative; width: 280px; height: 280px; background: #fff; }
  .qr { width: 280px; height: 280px; display: block; }
  .qr-badge {
    position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
    width: 92px; height: 58px; background: #fff;
    display: flex; align-items: center; justify-content: center;
  }
  .qr-badge img { width: 84px; height: auto; object-fit: contain; display: block; }
  .lic {
    margin-top: 2px; font-size: 16px; font-weight: 800; letter-spacing: 0.06em;
    text-transform: uppercase; color: #161513; text-align: center;
  }
  .logo-plate {
    height: 118px; background: #fff; display: flex; align-items: center; flex: 0 0 auto;
  }
  .logo-plate img { height: 118px; width: auto; object-fit: contain; display: block; }
  .mini { width: 200px; display: flex; align-items: center; justify-content: center; gap: 8px; }
  .mini img { height: 44px; width: auto; object-fit: contain; display: block; background: #fff; }
  .mini b {
    font-family: 'Plus Jakarta Sans', sans-serif; font-size: 20px; line-height: 1; letter-spacing: 0.03em; white-space: nowrap;
    text-transform: uppercase; color: #161513; font-weight: 800;
  }
  .wordmark {
    font-family: 'Plus Jakarta Sans', sans-serif;
    font-size: 42px; line-height: 1; font-weight: 800;
    letter-spacing: 0.04em; text-transform: uppercase; color: #161513;
  }
  .kicker {
    margin-top: 8px; font-size: 18px; font-weight: 800; letter-spacing: 0.12em;
    text-transform: uppercase; color: #8d1203;
  }
  h1 {
    font-family: Syne, sans-serif;
    font-size: 48px; line-height: 1.02; font-weight: 800;
    letter-spacing: -0.03em; color: #161513; margin-top: 14px;
  }
  .stack { display: flex; gap: 8px; margin-top: 12px; }
  .stack span {
    border: 1px solid #161513; color: #161513;
    padding: 8px 12px; font-size: 16px; font-weight: 800;
    letter-spacing: 0.08em; text-transform: uppercase;
  }
  .note { margin-top: 8px; font-size: 18px; line-height: 1.3; color: #161513; font-weight: 600; max-width: 28em; }
  .foot { grid-column: 1; display: flex; align-items: flex-end; }
  .phone b { display: block; font-size: 44px; letter-spacing: -0.03em; color: #161513; }
  .phone span { display: block; margin-top: 4px; font-size: 22px; font-weight: 700; letter-spacing: 0.02em; color: #161513; }
</style>
</head>
<body>
  <div class="canvas">
    ${bgDataUri ? `<img class="bg-photo" src="${bgDataUri}" alt="">` : `<div class="bg-fallback"></div>`}
    <div class="plate">
      <div class="head">
        <div>
          <div class="brand-row">
            ${LOGO_DATA_URI ? `<div class="logo-plate"><img src="${LOGO_DATA_URI}" alt="SR"></div>` : ''}
            <div>
              <p class="wordmark">Supreme Roofing</p>
              <div class="kicker">Commercial &amp; Industrial</div>
            </div>
          </div>
          ${headText ? `<h1>${escHtml(headText)}</h1>` : ''}
          <div class="stack">
            <span>Walk the roof</span>
            <span>Photo report</span>
            <span>You decide</span>
          </div>
        </div>
        <div class="rail">
          <div class="qr-wrap">
            <img class="qr" src="${SITE_QR}" alt="QR supremeroofingus.com">
            ${LOGO_DATA_URI ? `<div class="qr-badge"><img src="${LOGO_DATA_URI}" alt="SR"></div>` : ''}
          </div>
          <div class="lic">IL #104.018326</div>
        </div>
      </div>
      <div class="foot">
        <div class="phone">
          <b>(847) 787-7363</b>
          <span>supremeroofingus.com</span>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

async function renderHtmlToPng(html, W, H) {
  if (!EDGE_BIN) return null;
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const htmlFile = join(tmpDir, `card_${stamp}.html`);
  const pngFile = join(tmpDir, `card_${stamp}.png`);
  try {
    writeFileSync(htmlFile, html, 'utf8');
    const fileUrl = 'file:///' + htmlFile.replace(/\\/g, '/');
    await execFileAsync(EDGE_BIN, [
      '--headless',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      `--window-size=${W},${H}`,
      `--screenshot=${pngFile}`,
      fileUrl,
    ], { timeout: 20000, windowsHide: true });
    if (existsSync(pngFile)) {
      const buf = readFileSync(pngFile);
      try { unlinkSync(htmlFile); unlinkSync(pngFile); } catch {}
      return { buffer: buf, mime: 'image/png' };
    }
  } catch (e) {
    console.error('[Compositor Warning]', e.message);
    try { unlinkSync(htmlFile); unlinkSync(pngFile); } catch {}
  }
  return null;
}

async function renderAdPngBuffer({ W, H, headline, subhead, kicker, cta, bgBuffer, bgMime, variant = 'hero' }) {
  const bgDataUri = bgBuffer ? `data:${bgMime || 'image/jpeg'};base64,${bgBuffer.toString('base64')}` : '';
  const html = buildAdCardHtml({ W, H, headline, subhead, kicker, cta, bgDataUri, variant });
  const shot = await renderHtmlToPng(html, W, H);
  if (shot) return shot;
  if (bgBuffer) return { buffer: bgBuffer, mime: bgMime || 'image/jpeg' };
  throw new Error('Could not render visual card.');
}

async function handlePhotoReportCompose(req, res, contactId) {
  const contact = CRM._internal.get(dbState, CRM._internal.PREFIX.contact, contactId);
  if (!contact) return sendJson(res, 404, { error: 'Contact not found' });
  const body = await readJsonBody(req).catch(() => ({}));
  let draft;
  try {
    draft = CRM._internal.upsertReport(dbState, contactId, body);
    REPORT.assertHasPhotos(draft);
  } catch (e) {
    return sendJson(res, e.status || 400, { error: e.message || 'Could not save report' });
  }
  const W = 1080;
  const H = 1350;
  const facts = REPORT.coverFacts(draft, contact);
  const coverHtml = REPORT.buildCoverHtml({ W, H, facts, logoDataUri: LOGO_DATA_URI });
  const pages = [];
  const cover = await renderHtmlToPng(coverHtml, W, H);
  if (cover) {
    const saved = saveFileBuffer(cover.buffer, cover.mime, 'report-cover.png');
    pages.push({ fileId: saved.id, kind: 'cover', url: saved.url });
  }
  let n = 0;
  for (const photo of draft.photos) {
    const stored = getStoredFileBuffer(photo.fileId);
    if (!stored) continue;
    n += 1;
    const photoDataUri = `data:${stored.meta.mime || 'image/jpeg'};base64,${stored.buffer.toString('base64')}`;
    const html = REPORT.buildPhotoHtml({
      W, H, photoDataUri,
      caption: photo.caption,
      area: photo.area,
      pageLabel: `Photo ${n} of ${draft.photos.length}`,
      logoDataUri: LOGO_DATA_URI,
    });
    const shot = await renderHtmlToPng(html, W, H);
    if (shot) {
      const saved = saveFileBuffer(shot.buffer, shot.mime, `report-photo-${n}.png`);
      pages.push({ fileId: saved.id, kind: 'photo', url: saved.url, sourceId: photo.fileId });
    } else {
      pages.push({ fileId: photo.fileId, kind: 'photo', url: '/_blob/' + photo.fileId, sourceId: photo.fileId, overlay: false });
    }
  }
  if (!pages.length) return sendJson(res, 500, { error: 'Could not compose pages from those photos.' });
  const saved = CRM._internal.upsertReport(dbState, contactId, {
    pages,
    status: 'composed',
    composedAt: new Date().toISOString(),
    photos: draft.photos,
    note: draft.note,
  });
  saveDbNow();
  CRM.recordEvent(dbState, {
    kind: 'report',
    contactId,
    text: `Photo report composed · ${draft.photos.length} photos · IL #104.018326`,
    href: '/#/contacts/' + contactId,
  });
  saveDbNow();
  return sendJson(res, 200, { ok: true, report: saved, compositor: cover ? 'edge' : 'photos-only' });
}

async function attachMediaToAsset(assetId, fileRec, modelLabel, extraFields = {}) {
  if (!assetId || !dbState.docs['assets/' + assetId]) return null;
  const asset = dbState.docs['assets/' + assetId];
  const prev = (asset.images || []).map((im) => ({
    ...im,
    status: fileRec.kind === 'image' && im.status === 'final' ? 'candidate' : im.status,
  }));
  const entry = {
    id: fileRec.id,
    name: fileRec.name,
    bytes: fileRec.sizeBytes,
    mime: fileRec.mime,
    kind: fileRec.kind,
    model: modelLabel,
    status: fileRec.kind === 'image' ? 'final' : 'video_master',
    at: new Date().toISOString(),
    by: 'u_owner',
  };
  asset.images = [entry, ...prev];
  Object.assign(asset, extraFields);
  asset.updatedAt = new Date().toISOString();
  saveDbNow();
  return asset.images;
}

function dimsForRatio(ratio = '4:5') {
  // Output above 1080 so 2K fal plates keep membrane grain after Brand Studio.
  if (ratio === '9:16') return [1440, 2560];
  if (ratio === '16:9') return [2560, 1440];
  if (ratio === '1:1') return [1440, 1440];
  return [1440, 1800];
}

function falAspectOf(width = 1080, height = 1350) {
  const r = width / Math.max(1, height);
  if (Math.abs(r - 9 / 16) < 0.08) return '9:16';
  if (Math.abs(r - 4 / 5) < 0.08) return '4:5';
  if (Math.abs(r - 1) < 0.08) return '1:1';
  if (Math.abs(r - 16 / 9) < 0.08) return '16:9';
  return '4:5';
}

async function falGenerateImage(prompt, { width = 1080, height = 1350 } = {}) {
  const key = String(process.env.FAL_KEY || '').trim();
  if (!key) throw new Error('FAL_KEY is not connected. Put it in Desktop\\falai.txt or Connectors.');
  const model = String(process.env.FAL_IMAGE_MODEL || 'fal-ai/flux/dev').trim().replace(/^\/+|\/+$/g, '');
  const headers = { Authorization: `Key ${key}`, 'Content-Type': 'application/json' };
  const nano = /nano-banana/i.test(model);
  const layout = 'Composition instruction: keep the lower portion of the roof simple and uncluttered so a large SR monogram on white and a large square QR code can sit aligned on a white band afterward. Do not paint any logo, letters, numbers, or QR code into the photograph.';
  const boosted = boostPhotorealPrompt(`${prompt} ${layout}`);
  const input = nano
    ? {
      prompt: boosted.slice(0, 12000),
      num_images: 1,
      aspect_ratio: falAspectOf(width, height),
      output_format: 'png',
      ...( /nano-banana-pro/i.test(model) ? { resolution: '2K' } : {}),
    }
    : {
      prompt: boosted.slice(0, 2500),
      image_size: { width, height },
      num_images: 1,
      enable_safety_checker: true,
    };
  let submit = await fetch(`https://queue.fal.run/${model}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(60000),
  });
  let queued = await submit.json().catch(() => ({}));
  if (!submit.ok && nano && input.resolution === '2K') {
    input.resolution = '1K';
    submit = await fetch(`https://queue.fal.run/${model}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(60000),
    });
    queued = await submit.json().catch(() => ({}));
  }
  if (!submit.ok) throw new Error(queued.detail || queued.error || queued.message || `fal HTTP ${submit.status}`);
  const statusUrl = queued.status_url || (queued.request_id ? `https://queue.fal.run/${model.split('/').slice(0, 2).join('/')}/requests/${queued.request_id}/status` : '');
  const responseUrl = queued.response_url || (queued.request_id ? `https://queue.fal.run/${model.split('/').slice(0, 2).join('/')}/requests/${queued.request_id}` : '');
  if (!statusUrl || !responseUrl) throw new Error('fal did not return a queue handle.');
  let status = queued.status || 'IN_QUEUE';
  for (let i = 0; i < 60 && status !== 'COMPLETED'; i += 1) {
    await new Promise((r) => setTimeout(r, 1500));
    const st = await fetch(`${statusUrl}?logs=0`, { headers: { Authorization: `Key ${key}` }, signal: AbortSignal.timeout(30000) });
    const body = await st.json().catch(() => ({}));
    if (!st.ok) throw new Error(body.detail || body.error || `fal status HTTP ${st.status}`);
    status = body.status || status;
    if (status === 'FAILED' || status === 'CANCELLED') throw new Error(body.error || `fal ${status}`);
  }
  if (status !== 'COMPLETED') throw new Error('fal timed out waiting for the image.');
  const done = await fetch(responseUrl, { headers: { Authorization: `Key ${key}` }, signal: AbortSignal.timeout(60000) });
  const out = await done.json().catch(() => ({}));
  if (!done.ok) throw new Error(out.detail || out.error || `fal result HTTP ${done.status}`);
  const mediaUrl = out.images?.[0]?.url || out.image?.url || out.output?.[0] || out.url;
  if (!mediaUrl) throw new Error('fal finished without an image URL.');
  const dl = await fetch(mediaUrl, { signal: AbortSignal.timeout(120000) });
  if (!dl.ok) throw new Error(`Could not download fal image (HTTP ${dl.status}).`);
  return { buffer: Buffer.from(await dl.arrayBuffer()), mime: dl.headers.get('content-type') || 'image/png' };
}

async function handleMediaGenerate(req, res, body) {
  const provider = body.provider || 'photoreal_ai';
  const prompt = String(body.prompt || body.headline || 'Commercial flat TPO roof architectural photograph at dusk in Illinois, crisp membrane seams and flashing, no text, no people.');
  const ratio = body.ratio || '4:5';
  const [W, H] = dimsForRatio(ratio);
  const composeLayout = body.composeLayout !== false;

  let rawPhoto = null;
  let providerLabel = 'Photoreal AI + Supreme Brand Studio';

  // Use uploaded reference photo if specified
  if (body.referenceFileId) {
    const ref = getStoredFileBuffer(body.referenceFileId);
    if (ref && ref.meta.mime.startsWith('image/')) {
      rawPhoto = { buffer: ref.buffer, mime: ref.meta.mime };
      providerLabel = 'Jobsite Reference Photo + Brand Studio';
    }
  }

  if (!rawPhoto && (provider === 'fal' || provider === 'fal_ai' || provider === 'falai')) {
    try {
      rawPhoto = await falGenerateImage(prompt, { width: W, height: H });
      providerLabel = `fal.ai ${process.env.FAL_IMAGE_MODEL || 'flux'} + Brand Studio`;
    } catch (e) {
      return sendJson(res, 400, { error: e.message || 'fal.ai failed' });
    }
  } else if (!rawPhoto && provider === 'openai_image') {
    if (!process.env.OPENAI_API_KEY) return sendJson(res, 400, { error: 'OPENAI_API_KEY is not connected. Add it under Connectors, or use Photoreal AI + Brand Studio.' });
    const size = ratio === '16:9' ? '1792x1024' : ratio === '1:1' ? '1024x1024' : '1024x1792';
    const r = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({ model: 'dall-e-3', prompt: prompt.slice(0, 3800), n: 1, size, response_format: 'b64_json' }),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) return sendJson(res, r.status, { error: out.error?.message || `OpenAI Image HTTP ${r.status}` });
    rawPhoto = { buffer: Buffer.from(out.data[0].b64_json, 'base64'), mime: 'image/png' };
    providerLabel = 'OpenAI DALL-E 3 + Brand Studio';
  } else if (!rawPhoto && provider === 'xai_image') {
    if (!process.env.XAI_API_KEY) return sendJson(res, 400, { error: 'XAI_API_KEY is not connected. Add it under Connectors, or use Photoreal AI + Brand Studio.' });
    const r = await fetch('https://api.x.ai/v1/images/generations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.XAI_API_KEY}` },
      body: JSON.stringify({ model: 'grok-2-image', prompt: prompt.slice(0, 1000), n: 1, response_format: 'b64_json' }),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) return sendJson(res, r.status, { error: out.error?.message || `xAI Image HTTP ${r.status}` });
    rawPhoto = { buffer: Buffer.from(out.data[0].b64_json, 'base64'), mime: 'image/jpeg' };
    providerLabel = 'xAI Grok Image + Brand Studio';
  } else if (!rawPhoto && (provider === 'runway' || provider === 'higgsfield' || provider === 'seedance')) {
    const keyMap = { runway: process.env.RUNWAY_API_KEY, higgsfield: process.env.HIGGSFIELD_API_KEY, seedance: process.env.SEEDANCE_API_KEY };
    const urlMap = { runway: 'https://api.dev.runwayml.com/v1/text_to_image', higgsfield: process.env.HIGGSFIELD_API_URL, seedance: process.env.SEEDANCE_API_URL };
    const key = keyMap[provider];
    const endpoint = urlMap[provider];
    if (!key) return sendJson(res, 400, { error: `${provider.toUpperCase()}_API_KEY is not connected under Connectors. Use Photoreal AI + Brand Studio or the built-in MP4 engine.` });
    if (!endpoint) return sendJson(res, 400, { error: `Set ${provider.toUpperCase()}_API_URL under Connectors.` });
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` };
    if (provider === 'runway') headers['X-Runway-Version'] = '2024-11-06';
    const r = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ promptText: prompt.slice(0, 1000), prompt: prompt.slice(0, 1000), ratio: ratio === '9:16' ? '720:1280' : '1280:720', model: provider === 'runway' ? 'gen4_image' : provider }),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) return sendJson(res, r.status, { error: out.error || out.message || `${provider} HTTP ${r.status}` });
    const mediaUrl = out.output?.[0] || out.url || out.image_url || out.video_url;
    if (mediaUrl && /^https?:\/\//i.test(mediaUrl)) {
      const dl = await fetch(mediaUrl);
      const mime = dl.headers.get('content-type') || (mediaUrl.endsWith('.mp4') ? 'video/mp4' : 'image/png');
      const buf = Buffer.from(await dl.arrayBuffer());
      if (mime.startsWith('video/')) {
        const savedVid = saveFileBuffer(buf, mime, `${provider}-reel.mp4`);
        const images = await attachMediaToAsset(body.assetId, savedVid, provider.toUpperCase(), { videoUrl: savedVid.url });
        return sendJson(res, 200, { ok: true, file: savedVid, images, provider });
      }
      rawPhoto = { buffer: buf, mime };
      providerLabel = `${provider.toUpperCase()} + Brand Studio`;
    }
  } else if (!rawPhoto && customApiOf(provider)?.kind === 'image') {
    const c = customApiOf(provider);
    const r = await fetch(c.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.key}` },
      body: JSON.stringify({ prompt: prompt.slice(0, 3000), model: c.model || undefined, n: 1 }),
      signal: AbortSignal.timeout(120000),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) return sendJson(res, r.status, { error: out.error?.message || out.error || out.message || `${c.name} HTTP ${r.status}` });
    if (out.data?.[0]?.b64_json) rawPhoto = { buffer: Buffer.from(out.data[0].b64_json, 'base64'), mime: 'image/png' };
    else {
      const mediaUrl = out.output?.[0] || out.url || out.image_url || out.data?.[0]?.url;
      if (!mediaUrl) return sendJson(res, 400, { error: `${c.name} did not return an image.` });
      const dl = await fetch(mediaUrl);
      rawPhoto = { buffer: Buffer.from(await dl.arrayBuffer()), mime: dl.headers.get('content-type') || 'image/png' };
    }
    providerLabel = `${c.name} + Brand Studio`;
  } else if (!rawPhoto) {
    rawPhoto = await fetchCleanPhotorealRoofBuffer(prompt, W, H, 0);
  }

  let finalImg = rawPhoto;
  if (composeLayout) {
    finalImg = await renderAdPngBuffer({
      W,
      H,
      headline: body.headline || 'Schedule the inspection before the roof schedules it for you.',
      subhead: body.subtitle || '',
      kicker: body.kicker || 'COMMERCIAL & INDUSTRIAL ROOFING',
      cta: body.cta || 'Free Roof Inspection & Written Report',
      bgBuffer: rawPhoto?.buffer,
      bgMime: rawPhoto?.mime,
    });
  }

  const saved = saveFileBuffer(finalImg.buffer, finalImg.mime, 'supreme-roofing-ad.png');
  // Also save clean background photo if available so user can toggle raw vs branded
  let rawSaved = null;
  if (rawPhoto && composeLayout) {
    rawSaved = saveFileBuffer(rawPhoto.buffer, rawPhoto.mime, 'roof-scene-clean.jpg');
  }
  const images = await attachMediaToAsset(body.assetId, saved, providerLabel, rawSaved ? { cleanPhotoUrl: rawSaved.url } : {});
  return sendJson(res, 200, { ok: true, file: saved, cleanPhoto: rawSaved, images, provider });
}

// ───────── Spoken Voiceover Engine (.mp3 via ElevenLabs, OpenAI TTS, or Built-In Studio Voice + FFmpeg)
async function synthesizeVoiceBuffer(rawText) {
  const cleaned = String(rawText || '')
    .replace(/^(REP|CUSTOMER|NOTE|NEVER|SCENE\s*\d*|VISUAL|AUDIO|VOICEOVER)\s*:/gim, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[#*_`>~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1800);
  const text = cleaned || 'Schedule a no-obligation commercial roof inspection with Supreme Roofing in Palatine, Illinois. You receive a written photo condition report for your building file.';

  // 1. ElevenLabs if connected
  if (process.env.ELEVENLABS_API_KEY) {
    const voiceId = process.env.ELEVENLABS_VOICE_ID || 'JBFqnCBsd6RMkjVDRZzb';
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'xi-api-key': process.env.ELEVENLABS_API_KEY, Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2' }),
    });
    if (r.ok) return { buffer: Buffer.from(await r.arrayBuffer()), mime: 'audio/mpeg', engine: 'ElevenLabs Neural Voice' };
  }

  // 2. OpenAI TTS if connected
  if (process.env.OPENAI_API_KEY) {
    const r = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({ model: 'tts-1-hd', voice: 'onyx', input: text, response_format: 'mp3' }),
    });
    if (r.ok) return { buffer: Buffer.from(await r.arrayBuffer()), mime: 'audio/mpeg', engine: 'OpenAI HD Voice (Onyx)' };
  }

  // 3. Built-in Windows Speech Synthesizer + FFmpeg Broadcast Mastering -> MP3 (100% Zero-Key Ready!)
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const txtFile = join(tmpDir, `tts_${stamp}.txt`);
  const wavFile = join(tmpDir, `tts_${stamp}.wav`);
  const mp3File = join(tmpDir, `tts_${stamp}.mp3`);
  writeFileSync(txtFile, text, 'utf8');

  const psScript = `
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.Rate = 0
$s.Volume = 100
$txt = Get-Content -LiteralPath '${txtFile.replace(/'/g, "''")}' -Raw -Encoding UTF8
$s.SetOutputToWaveFile('${wavFile.replace(/'/g, "''")}')
$s.Speak($txt)
$s.Dispose()
`;
  await execFileAsync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript], { timeout: 30000, windowsHide: true });

  if (FFMPEG_BIN && existsSync(wavFile)) {
    await execFileAsync(FFMPEG_BIN, [
      '-y', '-i', wavFile,
      '-af', 'highpass=f=85,equalizer=f=220:width_type=o:width=1.5:g=2.5,loudnorm=I=-16:TP=-1.5:LRA=11',
      '-codec:a', 'libmp3lame', '-b:a', '160k',
      mp3File,
    ], { timeout: 20000, windowsHide: true });
    const mp3Buf = readFileSync(mp3File);
    try { unlinkSync(txtFile); unlinkSync(wavFile); unlinkSync(mp3File); } catch {}
    return { buffer: mp3Buf, mime: 'audio/mpeg', engine: 'Supreme Studio Voice (FFmpeg Mastered)' };
  }

  const wavBuf = readFileSync(wavFile);
  try { unlinkSync(txtFile); unlinkSync(wavFile); } catch {}
  return { buffer: wavBuf, mime: 'audio/wav', engine: 'Supreme Studio Voice' };
}

async function handleVoiceGenerate(req, res, body) {
  const voice = await synthesizeVoiceBuffer(body.text || '');
  const saved = saveFileBuffer(voice.buffer, voice.mime, 'supreme-voiceover.mp3');
  if (body.assetId && dbState.docs['assets/' + body.assetId]) {
    dbState.docs['assets/' + body.assetId].audioUrl = saved.url;
    dbState.docs['assets/' + body.assetId].audioEngine = voice.engine;
    saveDbNow();
  }
  return sendJson(res, 200, { ok: true, file: saved, engine: voice.engine });
}

// ───────── Real H.264 Video Reel Producer (.mp4 via FFmpeg Multi-Scene + Synced Voiceover)
async function probeDurationSeconds(filePath) {
  if (!FFMPEG_BIN) return 12;
  try {
    await execFileAsync(FFMPEG_BIN, ['-i', filePath], { timeout: 6000, windowsHide: true });
  } catch (e) {
    const m = String(e.stderr || '').match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
    if (m) return Math.max(8, Math.min(36, Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + 0.8));
  }
  return 12;
}

async function handleVideoGenerate(req, res, body) {
  if (!FFMPEG_BIN) {
    return sendJson(res, 400, { error: 'FFmpeg binary not found for MP4 encoding.' });
  }
  const ratio = body.ratio === '16:9' ? '16:9' : '9:16';
  const [W, H] = ratio === '16:9' ? [1280, 720] : [720, 1280]; // Crisp HD 720p/1280p for fast 5s encoding!
  const headline = String(body.headline || '3 Places Commercial Flat Roofs Start Leaking First').trim();
  const beat2 = String(body.beat2 || 'Drains, HVAC Curbs & Perimeter Flashing — Documented Before Repairs Begin.').trim();
  const beat3 = String(body.beat3 || 'Schedule Your Free Written Roof Condition Report Today.').trim();
  const voiceScript = String(body.voiceText || `${headline}. ${beat2} Contact Supreme Roofing in Palatine, Illinois for a free commercial roof inspection and photo report.`).slice(0, 680);

  // 1. Synthesize spoken voiceover MP3
  const voice = await synthesizeVoiceBuffer(voiceScript);
  const voiceSaved = saveFileBuffer(voice.buffer, voice.mime, 'reel-voiceover.mp3');
  const voicePath = join(filesDir, voiceSaved.filename);
  const totalSec = await probeDurationSeconds(voicePath);
  const segSec = Number((totalSec / 3).toFixed(2));

  // 2. Fetch 2 photoreal roof scenes (or uploaded reference) in parallel
  let refPhoto = null;
  if (body.referenceFileId) {
    const r = getStoredFileBuffer(body.referenceFileId);
    if (r && r.meta.mime.startsWith('image/')) refPhoto = { buffer: r.buffer, mime: r.meta.mime };
  }
  const [bg1, bg2] = await Promise.all([
    refPhoto ? Promise.resolve(refPhoto) : fetchCleanPhotorealRoofBuffer(body.prompt || `${headline} commercial roof wide establishing shot Illinois`, 1080, 1350, 1),
    fetchCleanPhotorealRoofBuffer(body.prompt ? `${body.prompt}. Tighter detail of the same roof: drain bowl, welded seam and flashing curb.` : `Close-up architectural detail of commercial flat roof drain, welded TPO seam and metal flashing curb in Illinois daylight`, 1080, 1350, 29),
  ]);

  // 3. Render 3 storyboards via Headless Chromium Ad Compositor
  const [frame1, frame2, frame3] = await Promise.all([
    renderAdPngBuffer({
      W: ratio === '16:9' ? 1920 : 1080,
      H: ratio === '16:9' ? 1080 : 1920,
      kicker: '01 · COMMERCIAL ROOFING INSIGHT',
      headline,
      subhead: 'Supreme Roofing · Commercial & Industrial Inspection Team',
      cta: 'Watch What Inspectors Check First',
      bgBuffer: bg1?.buffer,
      bgMime: bg1?.mime,
    }),
    renderAdPngBuffer({
      W: ratio === '16:9' ? 1920 : 1080,
      H: ratio === '16:9' ? 1080 : 1920,
      kicker: '02 · PHOTO-DOCUMENTED FINDINGS',
      headline: beat2,
      subhead: 'Every seam, drain bowl, pipe boot & flashing photographed for your building file.',
      cta: 'Zero Guesswork · Clear Scope',
      bgBuffer: bg2?.buffer || bg1?.buffer,
      bgMime: bg2?.mime || bg1?.mime,
    }),
    renderAdPngBuffer({
      W: ratio === '16:9' ? 1920 : 1080,
      H: ratio === '16:9' ? 1080 : 1920,
      kicker: 'SUPREME ROOFING · PALATINE, ILLINOIS',
      headline: beat3,
      subhead: '200 E Northwest Hwy, Palatine, IL 60067 · Licensed & Insured #104.018326',
      cta: 'Book Free Inspection · (847) 787-7363',
      bgBuffer: bg1?.buffer,
      bgMime: bg1?.mime,
      variant: 'cta_slate',
    }),
  ]);

  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const f1Path = join(tmpDir, `f1_${stamp}.png`);
  const f2Path = join(tmpDir, `f2_${stamp}.png`);
  const f3Path = join(tmpDir, `f3_${stamp}.png`);
  const outMp4 = join(tmpDir, `reel_${stamp}.mp4`);
  writeFileSync(f1Path, frame1.buffer);
  writeFileSync(f2Path, frame2.buffer);
  writeFileSync(f3Path, frame3.buffer);

  const fps = 25;
  const framesPerSeg = Math.max(50, Math.round(segSec * fps));

  // Smooth Ken Burns subtle push + cross-concat + synced AAC voiceover
  const filterComplex = [
    `[0:v]scale=${W * 2}:${H * 2},zoompan=z='min(zoom+0.0007,1.08)':d=${framesPerSeg}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${W}x${H}:fps=${fps},setsar=1[v0]`,
    `[1:v]scale=${W * 2}:${H * 2},zoompan=z='min(zoom+0.0007,1.08)':d=${framesPerSeg}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${W}x${H}:fps=${fps},setsar=1[v1]`,
    `[2:v]scale=${W * 2}:${H * 2},zoompan=z='min(zoom+0.0005,1.05)':d=${framesPerSeg}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${W}x${H}:fps=${fps},setsar=1[v2]`,
    `[v0][v1][v2]concat=n=3:v=1:a=0,format=yuv420p[vout]`,
  ].join(';');

  try {
    await execFileAsync(FFMPEG_BIN, [
      '-y',
      '-i', f1Path,
      '-i', f2Path,
      '-i', f3Path,
      '-i', voicePath,
      '-filter_complex', filterComplex,
      '-map', '[vout]',
      '-map', '3:a:0',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '22',
      '-c:a', 'aac',
      '-b:a', '160k',
      '-shortest',
      '-movflags', '+faststart',
      outMp4,
    ], { timeout: 60000, windowsHide: true });

    const mp4Buf = readFileSync(outMp4);
    const savedVideo = saveFileBuffer(mp4Buf, 'video/mp4', 'supreme-roofing-reel.mp4');
    const savedPoster = saveFileBuffer(frame1.buffer, 'image/png', 'supreme-reel-cover.png');

    try { unlinkSync(f1Path); unlinkSync(f2Path); unlinkSync(f3Path); unlinkSync(outMp4); } catch {}

    if (body.assetId && dbState.docs['assets/' + body.assetId]) {
      await attachMediaToAsset(body.assetId, savedPoster, 'Supreme Video Studio Cover');
      await attachMediaToAsset(body.assetId, savedVideo, `FFmpeg Reel + ${voice.engine}`, {
        videoUrl: savedVideo.url,
        audioUrl: voiceSaved.url,
        audioEngine: voice.engine,
      });
    }

    return sendJson(res, 200, {
      ok: true,
      video: savedVideo,
      poster: savedPoster,
      audio: voiceSaved,
      durationSec: Math.round(totalSec),
      engine: `FFmpeg H.264 + ${voice.engine}`,
    });
  } catch (e) {
    try { unlinkSync(f1Path); unlinkSync(f2Path); unlinkSync(f3Path); unlinkSync(outMp4); } catch {}
    return sendJson(res, 500, { error: 'Video encoding failed: ' + (e.message || e) });
  }
}

// ───────── Post-Approval Launch Engine
// Receipt statuses (never claim more than what actually happened):
//   published  → n8n replied published:true (Instagram, TikTok or YouTube)
//   handed_off → an automation layer (n8n / CRM webhook) accepted the piece and owns the last mile
//   not_sent   → nothing reachable for this channel, or every target failed
const studioPublicUrl = () => String(process.env.STUDIO_PUBLIC_URL || 'http://host.docker.internal:9920').replace(/\/+$/, '');

function finalImageOf(asset) {
  return (asset.images || []).find((i) => i.kind === 'image' && i.status === 'final') || (asset.images || []).find((i) => i.kind === 'image');
}

function buildOutgoingPayload(asset, channel, caption, extra = {}) {
  const pub = studioPublicUrl();
  const local = `http://127.0.0.1:${port}`;
  const img = finalImageOf(asset);
  const imgPath = img ? `/_blob/${img.id}` : '';
  return {
    event: extra.event || 'supreme_roofing.publish',
    brand: {
      company: 'Supreme Roofing',
      address: '200 E Northwest Hwy, Palatine, IL 60067',
      phone: '(847) 787-7363',
      website: 'https://supremeroofingus.com',
      license: '104.018326',
    },
    assetId: asset.id,
    version: asset.version || 1,
    title: asset.title,
    type: asset.type,
    variant: asset.variant || '',
    channel,
    audience: asset.audience,
    service: asset.service,
    caption: caption || asset.memorable || asset.title,
    media: {
      imageUrl: imgPath ? pub + imgPath : null,
      videoUrl: asset.videoUrl ? pub + asset.videoUrl : null,
      audioUrl: asset.audioUrl ? pub + asset.audioUrl : null,
      localImageUrl: imgPath ? local + imgPath : null,
      localVideoUrl: asset.videoUrl ? local + asset.videoUrl : null,
    },
    sections: Object.fromEntries((asset.sections || []).map((s) => [s.key, s.value])),
    approval: dbState.docs['approvals/' + asset.id] || null,
    dispatchedAt: new Date().toISOString(),
  };
}

// Docs are stored without their own id (the id is the key), so always read pieces through here.
function getAsset(id) {
  const doc = id ? dbState.docs['assets/' + id] : null;
  return doc ? { ...doc, id } : null;
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function approvalGate(asset) {
  const ap = dbState.docs['approvals/' + asset.id];
  const hash = contentHash(asset);
  if (ap?.decision === 'discarded') return { ok: false, hash, reason: 'This piece was discarded. It will not post.' };
  if (!ap || ap.decision !== 'approved') return { ok: false, hash, reason: 'This piece is not approved. Approve it before launch.' };
  if (ap.hash !== hash) return { ok: false, hash, reason: 'The piece changed after approval. Review and approve it again.' };
  return { ok: true, hash };
}

const LIVE_CHANNELS = ['instagram', 'tiktok', 'youtube'];

function normalizeChannel(ch) {
  const c = String(ch || 'instagram').toLowerCase();
  if (LIVE_CHANNELS.includes(c)) return c;
  return 'instagram';
}

function splitSocialPosts(posts) {
  return String(posts || '').split(/\n---+\n/).map((p) => p.trim()).filter(Boolean);
}

function captionFor(asset, ch) {
  const secVal = (k) => (asset.sections?.find((s) => s.key === k) || {}).value || '';
  const posts = splitSocialPosts(secVal('posts'));
  if (ch === 'tiktok') return secVal('caption_tiktok') || posts[1] || posts[0] || secVal('caption_instagram');
  if (ch === 'youtube') return secVal('caption_youtube') || posts[2] || posts[0] || secVal('caption_instagram');
  return secVal('caption_instagram') || posts[0] || secVal('caption_tiktok') || secVal('caption_youtube');
}

function targetsFor(ch, webhookUrl) {
  if (!LIVE_CHANNELS.includes(ch)) return [];
  return webhookUrl ? ['webhook'] : [];
}

function missingFor(ch) {
  if (!LIVE_CHANNELS.includes(ch)) return 'Channel retired. Instagram, TikTok or YouTube only.';
  return 'Connect the n8n Publish Router (PUBLISH_WEBHOOK_URL) under Connectors.';
}

function receiptNote(status, results, ch) {
  const okOnes = results.filter((r) => r.ok);
  const bad = results.filter((r) => !r.ok);
  const parts = [];
  if (status === 'published') parts.push(`Published live via ${okOnes.filter((r) => r.published).map((r) => r.target).join(' + ')}`);
  else if (status === 'handed_off') parts.push(`Handed to ${okOnes.map((r) => r.target).join(' + ')}${okOnes[0]?.needs ? ' · Needs: ' + okOnes[0].needs : ''}`);
  else parts.push(results.length ? `Not sent to ${ch.toUpperCase()}` : `Not sent: ${missingFor(ch)}`);
  if (bad.length) parts.push('Errors: ' + bad.map((r) => `${r.target}: ${r.error}`).join(' | '));
  return parts.join(' · ');
}

function recordReceipt({ asset, gate, channel, where, status, results, note, payload }) {
  const distId = 'DST-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 4).toUpperCase();
  dbState.docs['distribution/' + distId] = {
    assetId: asset.id,
    version: asset.version || 1,
    hash: gate.hash,
    channel,
    where,
    status,
    delivered: status !== 'not_sent',
    liveApi: status === 'published',
    note,
    results,
    payloadPreview: payload?.media || null,
    by: 'u_owner',
    at: new Date().toISOString(),
  };
  return distId;
}

async function executePublish({ assetId, channel, caption, where, webhookUrl, scheduleId }) {
  const asset = getAsset(assetId);
  if (!asset) throw new HttpError(404, 'Piece not found: ' + assetId);
  const gate = approvalGate(asset);
  if (!gate.ok) throw new HttpError(409, gate.reason);

  const asked = String(channel || asset.channel || 'instagram').toLowerCase();
  if (['linkedin', 'facebook', 'telegram'].includes(asked)) throw new HttpError(400, 'Channel retired. Instagram, TikTok or YouTube only.');
  const ch = normalizeChannel(asked);
  const text = String(caption || captionFor(asset, ch) || asset.memorable || asset.title || '').trim();
  const hook = String(webhookUrl || process.env.PUBLISH_WEBHOOK_URL || '').trim();
  const payload = buildOutgoingPayload(asset, ch, text, { event: 'supreme_roofing.publish' });

  const results = [];
  for (const target of targetsFor(ch, hook)) {
    try {
      if (target === 'webhook') {
        const d = await N8N.deliverToWebhook(hook, payload);
        results.push({ target: d.reply.workflow || 'n8n Publish Router', ok: true, published: d.published, needs: d.reply.needs || '', ms: d.ms });
      }
    } catch (e) {
      results.push({ target: 'n8n Publish Router', ok: false, published: false, error: e.message || String(e) });
    }
  }
  const status = results.some((r) => r.ok && r.published) ? 'published' : results.some((r) => r.ok) ? 'handed_off' : 'not_sent';
  const note = receiptNote(status, results, ch);
  const distId = recordReceipt({ asset, gate, channel: ch, where: where || ch.toUpperCase(), status, results, note, payload });

  const sch = scheduleId && dbState.docs['schedule/' + scheduleId];
  if (sch) {
    sch.status = status === 'not_sent' ? 'failed' : 'published';
    sch.delivery = status;
    sch.resultNote = note;
    sch.attemptedAt = new Date().toISOString();
    if (status !== 'not_sent') sch.publishedAt = sch.attemptedAt;
  }
  saveDbNow();
  try {
    CRM.recordEvent(dbState, {
      kind: 'publish',
      assetId,
      text: `Publish ${ch} · ${asset.title || assetId} · ${status}`,
      href: '/#/marketing',
    });
    saveDbNow();
  } catch { /* spine never blocks launch */ }
  return { ok: status !== 'not_sent', status, distId, results, detail: note, payload };
}

async function executeCrmHandoff({ assetId, target, webhookUrl }) {
  const asset = getAsset(assetId);
  if (!asset) throw new HttpError(404, 'Piece not found: ' + assetId);
  const gate = approvalGate(asset);
  if (!gate.ok) throw new HttpError(409, gate.reason);
  const hook = String(webhookUrl || process.env.CRM_WEBHOOK_URL || '').trim();
  const payload = buildOutgoingPayload(asset, 'crm', asset.memorable || asset.title, { event: 'supreme_roofing.crm_handoff' });
  const results = [];
  const local = CRM.ingestAsset(dbState, asset, { opener: asset.memorable || asset.title });
  results.push({
    target: 'Supreme CRM',
    ok: true,
    published: true,
    contactId: local.contact.id,
    opportunityId: local.opportunity.id,
  });
  if (hook) {
    try {
      const d = await N8N.deliverToWebhook(hook, payload);
      results.push({ target: d.reply.workflow || 'n8n CRM Handoff', ok: true, published: d.published, needs: d.reply.needs || '', ms: d.ms });
    } catch (e) {
      results.push({ target: 'n8n CRM Handoff', ok: false, published: false, error: e.message || String(e) });
    }
  }
  const status = 'published';
  const note = `Oportunidad ${local.opportunity.id} en Supreme CRM` + (hook ? ' · copia enviada a n8n' : '');
  const distId = recordReceipt({ asset, gate, channel: 'crm', where: target || 'CRM / Ventas', status, results, note, payload });
  saveDbNow();
  return { ok: true, status, distId, results, detail: note, payload, crm: { contactId: local.contact.id, opportunityId: local.opportunity.id } };
}

async function handlePreviewPayload(req, res, body) {
  const asset = getAsset(body.assetId);
  if (!asset) return sendJson(res, 404, { error: 'Asset not found.' });
  const ch = normalizeChannel(body.channel || asset.channel);
  const payload = buildOutgoingPayload(asset, ch, body.caption || '', { event: ch === 'crm' ? 'supreme_roofing.crm_handoff' : 'supreme_roofing.publish' });
  return sendJson(res, 200, { ok: true, payload });
}

// Snapshot n8n's Daily Launch Digest reads every morning.
function launchDigest() {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const entries = Object.entries(dbState.docs);
  const titleOf = (id) => dbState.docs['assets/' + id]?.title || id;
  const sched = entries.filter(([k]) => k.startsWith('schedule/')).map(([k, v]) => ({ id: k.slice(9), ...v }));
  const assets = entries.filter(([k]) => /^assets\/[^/]+$/.test(k)).map(([k, v]) => ({ ...v, id: k.slice(7) }));
  const sentHashes = new Set(entries.filter(([k, v]) => k.startsWith('distribution/') && v.delivered !== false).map(([, v]) => `${v.assetId}:${v.hash}`));
  const approvedNotLaunched = assets.filter((a) => {
    const g = approvalGate(a);
    return g.ok && !sentHashes.has(`${a.id}:${g.hash}`);
  }).length;
  const row = (s) => ({ id: s.id, time: s.time || '', platform: s.platform || '', title: titleOf(s.assetId), status: s.status, note: s.resultNote || '' });
  return {
    date,
    scheduledToday: sched.filter((s) => s.date === date && s.status === 'scheduled').map(row),
    approvedNotLaunched,
    failed: sched.filter((s) => s.status === 'failed' || s.status === 'blocked').map(row),
    awaitingReview: assets.filter((a) => a.reviewRequested && !approvalGate(a).ok).map((a) => ({ id: a.id, title: a.title || a.id, type: a.type || '', origin: a.generatedBy || '' })).slice(0, 12),
    engine: { viaN8n: engineStats.viaN8n, fallbacks: engineStats.fallbacks, lastError: engineStats.lastError },
  };
}

function chicagoParts(d = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` };
}
function chicagoLocalToIso(ymd, hm) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  const [hh, mm] = String(hm || '09:00').split(':').map(Number);
  let utc = Date.UTC(y, m - 1, d, hh + 6, mm);
  for (let i = 0; i < 8; i++) {
    const got = chicagoParts(new Date(utc));
    const [gy, gm, gd] = got.ymd.split('-').map(Number);
    const [gh, gmin] = got.hm.split(':').map(Number);
    const diff = Date.UTC(y, m - 1, d, hh, mm) - Date.UTC(gy, gm - 1, gd, gh, gmin);
    if (diff === 0) return new Date(utc).toISOString();
    utc += diff;
  }
  return new Date(utc).toISOString();
}
function addYmdServer(ymd, n) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function chicagoMondayYmd(d = new Date()) {
  const { ymd } = chicagoParts(d);
  const [y, m, day] = ymd.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, day)).getUTCDay();
  return addYmdServer(ymd, dow === 0 ? -6 : 1 - dow);
}
function dueMsOf(item) {
  if (item.dueAt) {
    const t = Date.parse(item.dueAt);
    if (!Number.isNaN(t)) return t;
  }
  if (item.date) return Date.parse(chicagoLocalToIso(item.date, item.time || '09:00'));
  return NaN;
}

function postingQueueDoc() {
  const cur = dbState.docs['config/postingQueue'];
  if (cur && typeof cur === 'object') {
    cur.items = Array.isArray(cur.items) ? cur.items : [];
    cur.timezone = 'America/Chicago';
    return cur;
  }
  const fresh = { on: false, intervalMinutes: 240, startAt: '', timezone: 'America/Chicago', items: [] };
  dbState.docs['config/postingQueue'] = fresh;
  return fresh;
}
function scheduleEntries() {
  return Object.entries(dbState.docs)
    .filter(([k, v]) => k.startsWith('schedule/') && v)
    .map(([k, v]) => ({ id: k.slice('schedule/'.length), ...v }));
}
function dropAssetFromQueue(assetId) {
  const q = postingQueueDoc();
  q.items = (q.items || []).filter((x) => x.assetId !== assetId);
  for (const [k, item] of Object.entries(dbState.docs)) {
    if (k.startsWith('schedule/') && item?.assetId === assetId && item.status === 'scheduled') {
      item.status = 'skipped';
      item.resultNote = 'Removed from posting queue';
    }
  }
}
function relayoutQueueTimes() {
  const q = postingQueueDoc();
  const startIso = q.startAt || new Date(Date.now() + 5 * 60 * 1000).toISOString();
  const step = Math.max(5, Number(q.intervalMinutes) || 240) * 60 * 1000;
  const pending = (q.items || []).filter((x) => {
    if (['posted', 'failed', 'blocked', 'publishing'].includes(x.status)) return false;
    const sch = dbState.docs['schedule/' + x.id];
    if (sch && ['published', 'publishing', 'failed'].includes(sch.status)) return false;
    return true;
  });
  const parsedStart = Date.parse(startIso);
  const originMs = Number.isNaN(parsedStart)
    ? Date.now() + 5 * 60 * 1000
    : (q.on && parsedStart < Date.now() ? Date.now() + 15 * 1000 : parsedStart);
  if (q.on && parsedStart < Date.now()) q.startAt = new Date(originMs).toISOString();
  pending.forEach((row, i) => {
    const due = new Date(originMs + i * step);
    const parts = chicagoParts(due);
    row.dueAt = due.toISOString();
    row.date = parts.ymd;
    row.time = parts.hm;
    row.status = 'scheduled';
    const sch = dbState.docs['schedule/' + row.id];
    if (sch) {
      sch.dueAt = row.dueAt;
      sch.date = row.date;
      sch.time = row.time;
      sch.status = 'scheduled';
      sch.autoPublish = !!q.on;
      sch.platform = row.channel || sch.platform;
    }
  });
}

function queueSnapshot() {
  const q = postingQueueDoc();
  const assets = Object.entries(dbState.docs)
    .filter(([k]) => /^assets\/[^/]+$/.test(k))
    .map(([k, d]) => packAsset(k.slice('assets/'.length)))
    .filter(Boolean);
  const postedIds = new Set(scheduleEntries().filter((s) => s.status === 'published').map((s) => s.assetId));
  const queuedIds = new Set((q.items || []).map((x) => x.assetId));
  const ready = assets.filter((a) => a.approved && !a.discarded && !queuedIds.has(a.id) && !postedIds.has(a.id) && (a.imageUrl || a.videoUrl));
  const discarded = assets.filter((a) => a.discarded);
  const fila = (q.items || []).map((row) => {
    const a = assets.find((x) => x.id === row.assetId);
    const sch = dbState.docs['schedule/' + row.id] || {};
    const status = sch.status || row.status || 'scheduled';
    return {
      ...row,
      status: status === 'published' ? 'posted' : status,
      title: a?.title || row.assetId,
      imageUrl: a?.imageUrl || '',
      videoUrl: a?.videoUrl || '',
      channel: row.channel || a?.channel || 'instagram',
      dueAt: sch.dueAt || row.dueAt,
      date: sch.date || row.date,
      time: sch.time || row.time,
      postedAt: sch.publishedAt || row.postedAt || '',
      note: sch.resultNote || row.note || '',
    };
  });
  const next = fila.find((x) => x.status === 'scheduled' || x.status === 'publishing');
  return {
    on: !!q.on,
    intervalMinutes: Number(q.intervalMinutes) || 240,
    startAt: q.startAt || '',
    timezone: 'America/Chicago',
    n8n: { publish: !!process.env.PUBLISH_WEBHOOK_URL },
    ready,
    discarded,
    fila,
    next,
    counts: {
      ready: ready.length,
      queued: fila.filter((x) => x.status === 'scheduled' || x.status === 'publishing').length,
      posted: fila.filter((x) => x.status === 'posted').length,
      discarded: discarded.length,
    },
  };
}

async function handlePostingQueue(req, res, method) {
  const q = postingQueueDoc();
  if (method === 'GET') return sendJson(res, 200, queueSnapshot());
  const body = await readJsonBody(req);
  if (body.intervalMinutes != null) q.intervalMinutes = Math.max(5, Math.min(24 * 60, Number(body.intervalMinutes) || 240));
  if (body.startAt) {
    const s = String(body.startAt);
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) {
      const [ymd, hm] = s.split('T');
      q.startAt = chicagoLocalToIso(ymd, hm);
    } else q.startAt = s;
  }
  if (Array.isArray(body.items)) {
    q.items = body.items.map((x, i) => ({
      id: x.id || `SCH-${Date.now().toString(36).toUpperCase()}${i}`,
      assetId: x.assetId,
      channel: normalizeChannel(x.channel),
      caption: x.caption || '',
      status: x.status || 'scheduled',
    })).filter((x) => x.assetId);
  }
  if (body.add && body.add.assetId) {
    if (!(q.items || []).some((x) => x.assetId === body.add.assetId)) {
      const asset = getAsset(body.add.assetId);
      if (!asset) return sendJson(res, 404, { error: 'Piece not found' });
      const gate = approvalGate(asset);
      if (!gate.ok) return sendJson(res, 409, { error: gate.reason });
      const id = 'SCH-' + Date.now().toString(36).toUpperCase();
      q.items.push({ id, assetId: body.add.assetId, channel: normalizeChannel(body.add.channel || asset.channel), caption: body.add.caption || '', status: 'scheduled' });
    }
  }
  if (body.addAllApproved) {
    const snap = queueSnapshot();
    snap.ready.forEach((a, i) => {
      const id = 'SCH-' + Date.now().toString(36).toUpperCase() + String(i).padStart(2, '0');
      q.items.push({ id, assetId: a.id, channel: normalizeChannel(a.channel), caption: '', status: 'scheduled' });
    });
  }
  if (body.removeAssetId) dropAssetFromQueue(body.removeAssetId);
  if (body.move && body.move.assetId) {
    const arr = q.items || [];
    const i = arr.findIndex((x) => x.assetId === body.move.assetId);
    const dir = body.move.dir === 'up' ? -1 : 1;
    let j = i + dir;
    while (j >= 0 && j < arr.length && ['posted', 'publishing'].includes(arr[j].status)) j += dir;
    if (i >= 0 && j >= 0 && j < arr.length) {
      const [row] = arr.splice(i, 1);
      arr.splice(j, 0, row);
    }
  }
  if (!q.startAt) q.startAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  for (const row of q.items || []) {
    if (!dbState.docs['schedule/' + row.id]) {
      dbState.docs['schedule/' + row.id] = {
        assetId: row.assetId, platform: row.channel, caption: row.caption,
        status: 'scheduled', autoPublish: false, queue: true,
      };
    }
  }
  if (typeof body.on === 'boolean') q.on = body.on;
  relayoutQueueTimes();
  saveDbNow();
  if (q.on && process.env.PUBLISH_WEBHOOK_URL) {
    try {
      await N8N.deliverToWebhook(process.env.PUBLISH_WEBHOOK_URL, {
        event: 'supreme_roofing.queue_armed',
        timezone: 'America/Chicago',
        intervalMinutes: q.intervalMinutes,
        startAt: q.startAt,
        count: (q.items || []).length,
        next: queueSnapshot().next,
      });
    } catch { /* arming n8n is best-effort; studio timer still runs */ }
  }
  return sendJson(res, 200, queueSnapshot());
}

// Auto-publish scheduler: one attempt per item, re-checks approval, never runs the same item twice.
const inFlight = new Set();
async function runDueSchedules() {
  const q = postingQueueDoc();
  const now = Date.now();
  for (const [k, item] of Object.entries(dbState.docs)) {
    if (!k.startsWith('schedule/') || !item || item.status !== 'scheduled' || !item.autoPublish) continue;
    if (item.queue && !q.on) continue;
    const due = dueMsOf(item);
    if (isNaN(due) || due > now || inFlight.has(k)) continue;
    const asset = getAsset(item.assetId);
    const gate = asset ? approvalGate(asset) : { ok: false, reason: 'The piece no longer exists.' };
    if (!gate.ok) {
      item.status = 'blocked';
      item.resultNote = gate.reason;
      item.attemptedAt = new Date().toISOString();
      const row = (q.items || []).find((x) => x.id === k.slice('schedule/'.length));
      if (row) { row.status = 'blocked'; row.note = gate.reason; }
      saveDbSoon();
      continue;
    }
    inFlight.add(k);
    item.status = 'publishing';
    try {
      await executePublish({
        assetId: item.assetId,
        channel: item.platform,
        caption: item.caption,
        where: `Posting queue (${item.date || ''} ${item.time || ''})`.trim(),
        scheduleId: k.slice('schedule/'.length),
      });
      const row = (q.items || []).find((x) => x.id === k.slice('schedule/'.length));
      if (row) {
        row.status = dbState.docs[k]?.status === 'published' ? 'posted' : (dbState.docs[k]?.status || 'failed');
        row.postedAt = dbState.docs[k]?.publishedAt || '';
        row.note = dbState.docs[k]?.resultNote || '';
      }
      saveDbNow();
    } catch (e) {
      item.status = 'failed';
      item.resultNote = e.message || String(e);
      const row = (q.items || []).find((x) => x.id === k.slice('schedule/'.length));
      if (row) { row.status = 'failed'; row.note = e.message || String(e); }
      saveDbSoon();
    } finally {
      inFlight.delete(k);
    }
  }
}
if (!isMock) {
  for (const item of Object.values(dbState.docs)) if (item && item.status === 'publishing') item.status = 'scheduled';
  setInterval(() => { runDueSchedules().catch((e) => console.error('[scheduler]', e)); }, 30000);
}

// ───────── n8n Automations (Supreme Roofing tag only)
const ROLE_ENV = {
  publish: 'PUBLISH_WEBHOOK_URL', crm: 'CRM_WEBHOOK_URL', prompts: 'PROMPT_WEBHOOK_URL', engine: 'ENGINE_WEBHOOK_URL',
  orchestrator: 'ORCHESTRATOR_WEBHOOK_URL', week: 'WEEK_WEBHOOK_URL', review: 'REVIEW_WEBHOOK_URL',
  auditor: 'AUDITOR_WEBHOOK_URL', sight: 'SIGHT_WEBHOOK_URL', director: 'DIRECTOR_WEBHOOK_URL', meta: 'META_WEBHOOK_URL',
};
const ROLES = Object.keys(ROLE_ENV);
const ROLE_HOOK = {
  prompts: /factory|prompt/i, engine: /engine/i, orchestrator: /orchestr/i, week: /week/i, review: /network|review/i,
  auditor: /auditor/i, sight: /sight|ocr/i, director: /director/i, meta: /\/meta|learning loop/i,
};

const MARKETING_MINDS = MINDS_ROSTER.map((m) => {
  const extra = {
    orchestrator: { match: /orquestador maestro|floor chief/i, talks: 'Engine, Prompt Architect, then Auditor / Sight / Director.', thinks: 'One request in. A piece out. Stops for Polar.' },
    prompts: { match: /prompt architect|media factory|factory/i, talks: 'Studio /api/assets/:id/prompt and /render.', thinks: 'I work on commercial TPO/EPDM/metal in Palatine. Direction first.' },
    engine: { match: /motor|funciones ia|function engine/i, talks: 'Studio /api/engine/run and DeepSeek.', thinks: 'Cognitive functions. Same prompts, inside n8n so you can read them.' },
    week: { match: /week desk/i, talks: 'Studio /api/ecosystem and /api/week/plan.', thinks: 'Scripts for the week, from approved pieces only.' },
    publish: { match: /publish router/i, talks: 'Studio /api/launch/publish.', thinks: 'No license, no post.' },
    digest: { match: /digest|daily launch/i, talks: 'Studio /api/n8n/digest.', thinks: 'What is due, what is waiting, what failed.' },
    crm: { match: /crm handoff/i, talks: 'Studio /api/launch/crm.', thinks: 'DNC still wins.' },
    review: { match: /network reviewer/i, talks: 'Studio /api/network/review.', thinks: 'Real views only. Polar recuts.' },
    auditor: { match: /quality auditor/i, talks: 'Studio /api/n8n/audit.', thinks: 'Nothing deformed ships.' },
    sight: { match: /sight · ocr|sight/i, talks: 'Studio /api/n8n/sight.', thinks: 'If I can read letters in the photo, Polar cannot publish it.' },
    director: { match: /creative director/i, talks: 'Studio /api/n8n/director.', thinks: 'Would a facility director stop scrolling?' },
    meta: { match: /meta observer|learning loop/i, talks: 'Studio /api/n8n/learn and memory/*.', thinks: 'Approve and Discard are the training set. I write principles. I do not post.' },
  }[m.key] || { match: new RegExp(m.key, 'i'), talks: 'Studio HTTP.', thinks: m.fn };
  return { key: m.key, title: m.title, does: m.fn, talks: extra.talks, thinks: extra.thinks, match: extra.match };
});

async function wireRole(role, workflowId) {
  const key = ROLE_ENV[role] || '';
  if (!key) throw new HttpError(400, `Invalid role (use ${ROLES.join(', ')}).`);
  if (!workflowId) { saveEnvUpdates({ [key]: '' }); return { role, url: '' }; }
  const wf = await N8N.getWorkflow(workflowId);
  const hook = wf.webhooks.find((h) => h.method === 'POST' && (!ROLE_HOOK[role] || ROLE_HOOK[role].test(h.path))) || wf.webhooks.find((h) => h.method === 'POST');
  if (!hook) throw new HttpError(400, 'That workflow has no POST webhook.');
  saveEnvUpdates({ [key]: hook.url });
  return { role, url: hook.url, workflow: wf.name };
}

function n8nContext(urlObj) {
  const reqId = (urlObj.searchParams.get('assetId') || '').trim();
  const q = (urlObj.searchParams.get('q') || '').trim();
  const recent = listAssetsBrief(q, 20);
  const pickedId = (reqId && dbState.docs[`assets/${reqId}`]) ? reqId : (recent[0]?.id || listAssetsBrief('', 5)[0]?.id || '');
  const doc = pickedId ? dbState.docs[`assets/${pickedId}`] : null;
  const asset = doc ? { ...doc, id: pickedId } : null;
  const ap = pickedId ? dbState.docs[`approvals/${pickedId}`] : null;
  const hash = asset ? contentHash(asset) : '';
  return {
    ok: true,
    studioHealthy: true,
    hasFfmpeg: !!FFMPEG_BIN,
    hasEdgeCompositor: !!EDGE_BIN,
    brand: {
      name: 'Supreme Roofing LLC',
      city: 'Palatine, IL',
      address: '200 E Northwest Hwy, Palatine, IL 60067',
      phone: '(847) 787-7363',
      web: 'supremeroofingus.com',
      license: '104.018326',
    },
    asset: asset ? {
      id: pickedId,
      title: asset.title || pickedId,
      type: asset.type || 'visual',
      version: asset.version || 1,
      audience: asset.audience || 'property_manager',
      service: asset.service || 'inspection',
      memorable: asset.memorable || '',
      approved: !!(ap && ap.decision === 'approved' && ap.hash === hash),
      hash,
      videoUrl: asset.videoUrl || null,
    } : null,
    promptDirection: doc ? promptDirectionOf(pickedId, doc) : null,
    recentAssets: listAssetsBrief('', 12),
    memory: listMemory(8),
    database: dbMap(),
    ecosystem: ecosystemBrief(),
    minds: MINDS_ROSTER,
    youAre: mindContext(urlObj.searchParams.get('mind') || 'prompts'),
  };
}

function listMemory(limit = 16) {
  return docsIn('memory')
    .filter((m) => !m.retired)
    .sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
    .slice(0, limit)
    .map((m) => ({
      id: m.id,
      kind: m.kind || '',
      text: String(m.text || '').slice(0, 400),
      title: m.title || '',
      assetId: m.assetId || '',
      at: m.at || '',
      where: 'data/db.json → memory/' + m.id,
    }));
}

function dbMap() {
  const groups = {};
  for (const k of Object.keys(dbState.docs || {})) {
    const g = k.split('/')[0] || 'root';
    groups[g] = (groups[g] || 0) + 1;
  }
  return {
    file: 'data/db.json',
    where: 'On this machine, next to the studio. n8n never holds the book — it asks Studio over HTTP.',
    groups,
    pieces: Object.keys(dbState.docs).filter((k) => /^assets\/[^/]+$/.test(k)).length,
    approvals: Object.keys(dbState.docs).filter((k) => k.startsWith('approvals/')).length,
    schedule: Object.keys(dbState.docs).filter((k) => k.startsWith('schedule/')).length,
    memory: Object.keys(dbState.docs).filter((k) => k.startsWith('memory/')).length,
    contacts: Object.keys(dbState.docs).filter((k) => k.startsWith('contacts/')).length,
    kb: Object.keys(dbState.docs).filter((k) => /^kb\/[^/]+$/.test(k)).length,
  };
}

function listThoughts(limit = 12) {
  return Object.entries(dbState.docs)
    .filter(([k]) => k.startsWith('audit/n8n/events/'))
    .map(([k, v]) => ({ id: k.slice('audit/n8n/events/'.length), at: v.at, by: v.by, action: v.action, objectId: v.objectId, note: v.detail?.note || v.detail?.summary || '' }))
    .sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
    .slice(0, limit);
}

function noteThought(by, action, objectId, detail = {}) {
  const at = new Date().toISOString();
  const evId = `ev_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  dbState.docs['audit/n8n'] = { lastAt: at };
  dbState.docs[`audit/n8n/events/${evId}`] = { at, by, action, objectId, detail };
}

function weekBoard() {
  const start = chicagoMondayYmd();
  const q = queueSnapshot();
  const assets = Object.entries(dbState.docs)
    .filter(([k]) => /^assets\/[^/]+$/.test(k))
    .map(([k]) => packAsset(k.slice('assets/'.length)))
    .filter(Boolean);
  const days = Array.from({ length: 7 }, (_, i) => {
    const ymd = addYmdServer(start, i);
    const [y, m, d] = ymd.split('-').map(Number);
    const label = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
    const queued = (q.fila || []).filter((x) => x.date === ymd).map((x) => ({
      id: x.assetId, title: x.title, channel: x.channel, status: x.status, time: x.time, source: 'queue',
      imageUrl: x.imageUrl || '', videoUrl: x.videoUrl || '',
    }));
    const taken = new Set(queued.map((x) => x.id));
    const extras = assets.filter((a) => {
      if (taken.has(a.id)) return false;
      const t = a.lastDispatch?.at || a.updatedAt;
      return t && chicagoParts(new Date(t)).ymd === ymd;
    }).map((a) => ({
      id: a.id, title: a.title, channel: a.channel, status: a.status, source: 'studio',
      imageUrl: a.imageUrl || '', videoUrl: a.videoUrl || '', time: '',
    }));
    return { ymd, label, items: queued.concat(extras) };
  });
  return { start, end: addYmdServer(start, 6), timezone: 'America/Chicago', days };
}

function ensureScheduleRow(row) {
  if (!dbState.docs['schedule/' + row.id]) {
    dbState.docs['schedule/' + row.id] = {
      assetId: row.assetId, platform: row.channel, caption: row.caption || '',
      status: 'scheduled', autoPublish: false, queue: true,
      dueAt: row.dueAt, date: row.date, time: row.time,
    };
  }
}

function nextWeekStartIso() {
  const mon = chicagoMondayYmd();
  const thisMon = chicagoLocalToIso(mon, '09:00');
  if (Date.parse(thisMon) > Date.now()) return thisMon;
  return chicagoLocalToIso(addYmdServer(mon, 7), '09:00');
}

function prepareWeekFromReady() {
  const q = postingQueueDoc();
  const snap = queueSnapshot();
  let added = 0;
  snap.ready.forEach((a, i) => {
    if ((q.items || []).some((x) => x.assetId === a.id)) return;
    const id = 'SCH-' + Date.now().toString(36).toUpperCase() + String(i).padStart(2, '0');
    const row = { id, assetId: a.id, channel: normalizeChannel(a.channel), caption: '', status: 'scheduled' };
    q.items.push(row);
    ensureScheduleRow(row);
    added += 1;
  });
  if (added) {
    if (!q.startAt || Date.parse(q.startAt) < Date.now()) q.startAt = nextWeekStartIso();
    if (!q.intervalMinutes) q.intervalMinutes = 240;
    relayoutQueueTimes();
  }
  saveDbNow();
  const after = queueSnapshot();
  return { added, startAt: q.startAt, intervalMinutes: q.intervalMinutes, on: !!q.on, counts: after.counts, week: weekBoard(), note: added ? `Lined up ${added} approved pieces. Nothing posts until you turn the queue on.` : (after.counts.queued ? 'The line is already set.' : 'Approve pieces first, then Automate will line them up.') };
}

function applyWeekSlots(slots) {
  const q = postingQueueDoc();
  const applied = [];
  for (const s of slots || []) {
    const assetId = String(s.assetId || '').trim();
    if (!assetId) continue;
    const asset = getAsset(assetId);
    if (!asset) continue;
    const gate = approvalGate(asset);
    if (!gate.ok) continue;
    if ((q.items || []).some((x) => x.assetId === assetId)) continue;
    const ymd = String(s.ymd || '').slice(0, 10);
    const hm = String(s.hm || '09:00').slice(0, 5);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) continue;
    const dueAt = chicagoLocalToIso(ymd, hm);
    const id = 'SCH-' + Date.now().toString(36).toUpperCase() + applied.length.toString(36).toUpperCase();
    const row = {
      id, assetId, channel: normalizeChannel(s.channel || asset.channel),
      caption: '', status: 'scheduled', dueAt, date: ymd, time: hm, why: String(s.why || '').slice(0, 200),
    };
    q.items.push(row);
    dbState.docs['schedule/' + id] = {
      assetId, platform: row.channel, caption: '', status: 'scheduled',
      autoPublish: !!q.on, queue: true, dueAt, date: ymd, time: hm,
    };
    applied.push(row);
  }
  if (applied[0] && (!q.startAt || Date.parse(q.startAt) < Date.now())) q.startAt = applied[0].dueAt;
  saveDbNow();
  return { added: applied.length, slots: applied, on: !!q.on, counts: queueSnapshot().counts, week: weekBoard(), note: applied.length ? `Week desk wrote ${applied.length} slots. Turn the queue on to post.` : 'No new slots. Approve pieces, or they are already in line.' };
}

const PLANNER_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function defaultAutomationPlanner() {
  return {
    channels: { instagram: true, tiktok: true, youtube: true },
    days: { mon: true, tue: true, wed: true, thu: true, fri: true, sat: true, sun: false },
    hours: { start: '08:00', end: '17:00' },
    media: 'both',
    postsPerWeek: 5,
    reviewHours: 48,
    requireGate: true,
    brief: '',
    lastProposal: null,
    updatedAt: '',
  };
}

function automationPlannerDoc() {
  const cur = dbState.docs['automation/planner'];
  if (cur && typeof cur === 'object') {
    const base = defaultAutomationPlanner();
    cur.channels = { ...base.channels, ...(cur.channels || {}) };
    cur.days = { ...base.days, ...(cur.days || {}) };
    cur.hours = { ...base.hours, ...(cur.hours || {}) };
    if (!['still', 'reel', 'both'].includes(cur.media)) cur.media = 'both';
    cur.postsPerWeek = Math.max(1, Math.min(14, Number(cur.postsPerWeek) || 5));
    cur.reviewHours = Math.max(6, Math.min(168, Number(cur.reviewHours) || 48));
    cur.requireGate = cur.requireGate !== false;
    cur.brief = String(cur.brief || '').slice(0, 800);
    return cur;
  }
  const fresh = defaultAutomationPlanner();
  dbState.docs['automation/planner'] = fresh;
  return fresh;
}

function tesseractStatus() {
  const winTess = 'C:\\Program Files\\Tesseract-OCR\\tesseract.exe';
  if (existsSync(winTess)) return { installed: true, path: winTess, note: 'OCR reads lettering in artwork before publish.' };
  return {
    installed: false,
    path: '',
    note: 'Tesseract is not installed. Sight still checks brightness; lettering OCR stays info-only until you install Tesseract-OCR.',
  };
}

function plannerAssetBrief(a) {
  const gate = a.gate || {};
  const sight = gate.sight || {};
  const media = a.videoUrl ? 'reel' : 'still';
  return {
    id: a.id,
    title: a.title || 'Untitled',
    channel: normalizeChannel(a.channel),
    media,
    imageUrl: a.imageUrl || '',
    videoUrl: a.videoUrl || '',
    approved: !!a.approved && !a.discarded,
    status: a.status || '',
    headline: a.headline || a.memorable || '',
    gate: {
      ok: gate.ok !== false,
      score: gate.score || null,
      ocr: String(sight.ocr || '').slice(0, 160),
      brightness: sight.brightness ?? null,
      engines: sight.engine || [],
      blocks: (gate.issues || []).filter((i) => i.severity === 'block').map((i) => i.label).slice(0, 3),
      warns: (gate.issues || []).filter((i) => i.severity === 'warn').map((i) => i.label).slice(0, 3),
      ocrMiss: (gate.issues || []).some((i) => i.code === 'ocr_miss'),
    },
  };
}

function listPlannerPool(prefs) {
  const snap = queueSnapshot();
  const want = prefs.media || 'both';
  const channels = prefs.channels || {};
  const ids = [];
  for (const a of snap.ready || []) if (a?.id) ids.push(a.id);
  for (const row of snap.fila || []) {
    if ((row.status === 'scheduled' || row.status === 'publishing') && row.assetId) ids.push(row.assetId);
  }
  const seen = new Set();
  const unique = [];
  for (const id of ids) {
    if (seen.has(id) || !getAsset(id)) continue;
    seen.add(id);
    unique.push(plannerAssetBrief(packAsset(id)));
  }
  return unique.filter((a) => {
    if (channels.instagram === false && a.channel === 'instagram') return false;
    if (channels.tiktok === false && a.channel === 'tiktok') return false;
    if (channels.youtube === false && a.channel === 'youtube') return false;
    if (want === 'still' && a.media !== 'still') return false;
    if (want === 'reel' && a.media !== 'reel') return false;
    if (prefs.requireGate && a.gate && a.gate.ok === false) return false;
    return true;
  });
}

function allowedPlannerDays(prefs) {
  const days = prefs.days || {};
  return PLANNER_DAYS.filter((d) => days[d] !== false);
}

function hmInWindow(hm, start, end) {
  const toMin = (x) => {
    const [h, m] = String(x || '09:00').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const n = toMin(hm);
  return n >= toMin(start) && n <= toMin(end);
}

function nextPlannerSlotsHeuristic(prefs, pool) {
  const allowed = allowedPlannerDays(prefs);
  if (!allowed.length || !pool.length) return [];
  const startHm = String(prefs.hours?.start || '08:00').slice(0, 5);
  const endHm = String(prefs.hours?.end || '17:00').slice(0, 5);
  const startMin = (() => {
    const [h, m] = startHm.split(':').map(Number);
    return (h || 8) * 60 + (m || 0);
  })();
  const endMin = (() => {
    const [h, m] = endHm.split(':').map(Number);
    return (h || 17) * 60 + (m || 0);
  })();
  const mid = Math.round((startMin + endMin) / 2);
  const times = [
    startHm,
    `${String(Math.floor(mid / 60)).padStart(2, '0')}:${String(mid % 60).padStart(2, '0')}`,
    endHm,
  ].filter((t, i, arr) => arr.indexOf(t) === i && hmInWindow(t, startHm, endHm));
  const mon = chicagoMondayYmd();
  const thisMonIso = chicagoLocalToIso(mon, '09:00');
  const weekStart = Date.parse(thisMonIso) > Date.now() ? mon : addYmdServer(mon, 7);
  const dayIndex = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };
  const channelCycle = ['instagram', 'tiktok', 'youtube'].filter((c) => prefs.channels?.[c] !== false);
  const n = Math.min(Number(prefs.postsPerWeek) || 5, pool.length, allowed.length * Math.max(1, times.length));
  const slots = [];
  for (let i = 0; i < n; i++) {
    const dayKey = allowed[i % allowed.length];
    const ymd = addYmdServer(weekStart, dayIndex[dayKey] || 0);
    const hm = times[i % times.length] || startHm;
    const asset = pool[i % pool.length];
    const channel = channelCycle[i % channelCycle.length] || asset.channel;
    slots.push({
      assetId: asset.id,
      channel,
      ymd,
      hm,
      why: `Heuristic: ${asset.media} for ${channel} on ${dayKey.toUpperCase()} inside your window.`,
      title: asset.title,
      media: asset.media,
      imageUrl: asset.imageUrl,
    });
  }
  return slots;
}

async function proposeAutomationPlan(prefs) {
  const pool = listPlannerPool(prefs);
  const allowed = allowedPlannerDays(prefs);
  if (!pool.length) {
    return {
      ok: false,
      via: 'none',
      slots: [],
      note: 'Approve pieces (and pass the gate if required) before the planner can schedule them.',
      pool,
    };
  }
  const mon = chicagoMondayYmd();
  const thisMonIso = chicagoLocalToIso(mon, '09:00');
  const weekStart = Date.parse(thisMonIso) > Date.now() ? mon : addYmdServer(mon, 7);
  const catalog = pool.slice(0, 12).map((a) => ({
    assetId: a.id,
    title: a.title,
    media: a.media,
    channel: a.channel,
    headline: a.headline,
    gateScore: a.gate?.score,
  }));
  const prompt = `You are the Week desk for Supreme Roofing LLC (Palatine, IL). Plan social posts for the next commercial week.
Rules:
- Use ONLY assetIds from the catalog. Never invent ids or customers.
- Channels only: instagram, tiktok, youtube — and only those enabled: ${JSON.stringify(prefs.channels)}.
- Allowed weekdays (keys): ${allowed.join(', ')}. ymd must fall on those weekdays starting from weekStart ${weekStart}.
- Local times America/Chicago between ${prefs.hours?.start || '08:00'} and ${prefs.hours?.end || '17:00'} (HH:MM).
- Prefer media type "${prefs.media}". postsPerWeek target: ${prefs.postsPerWeek}.
- Brief from Polar: ${String(prefs.brief || 'facility directors, drains and seams, no storm-chaser hype').slice(0, 400)}
- Queue stays Off after this plan. Polar turns it on separately.
Return ONLY JSON {"slots":[{"assetId":"AST-…","channel":"instagram|tiktok|youtube","ymd":"YYYY-MM-DD","hm":"HH:MM","why":"short"}],"note":"one sentence"}.
Catalog: ${JSON.stringify(catalog)}`;
  let slots = [];
  let via = 'heuristic';
  let note = '';
  try {
    const ai = await askCognitionJson(prompt, 'automation_planner', 0.2);
    if (ai.ok && Array.isArray(ai.data?.slots)) {
      const ids = new Set(pool.map((p) => p.id));
      slots = ai.data.slots
        .map((s) => {
          const assetId = String(s.assetId || '').trim();
          if (!ids.has(assetId)) return null;
          const asset = pool.find((p) => p.id === assetId);
          const channel = normalizeChannel(s.channel || asset.channel);
          if (prefs.channels?.[channel] === false) return null;
          const ymd = String(s.ymd || '').slice(0, 10);
          const hm = String(s.hm || prefs.hours?.start || '09:00').slice(0, 5);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd) || !/^\d{2}:\d{2}$/.test(hm)) return null;
          if (!hmInWindow(hm, prefs.hours?.start || '08:00', prefs.hours?.end || '17:00')) return null;
          return {
            assetId,
            channel,
            ymd,
            hm,
            why: String(s.why || '').slice(0, 200),
            title: asset.title,
            media: asset.media,
            imageUrl: asset.imageUrl,
          };
        })
        .filter(Boolean)
        .slice(0, Math.max(1, Number(prefs.postsPerWeek) || 5));
      if (slots.length) {
        via = ai.provider || 'ai';
        note = String(ai.data.note || `AI proposed ${slots.length} slots. Queue stays Off until you turn it on.`).slice(0, 280);
      }
    }
  } catch { /* fall through */ }
  if (!slots.length) {
    slots = nextPlannerSlotsHeuristic(prefs, pool);
    via = 'heuristic';
    note = `Lined up ${slots.length} slots from your windows (AI unavailable or returned nothing usable). Queue stays Off.`;
  }
  return { ok: true, via, slots, note, pool };
}

function saveAutomationPlannerPrefs(body = {}) {
  const doc = automationPlannerDoc();
  if (body.channels && typeof body.channels === 'object') {
    for (const k of ['instagram', 'tiktok', 'youtube']) {
      if (typeof body.channels[k] === 'boolean') doc.channels[k] = body.channels[k];
    }
  }
  if (body.days && typeof body.days === 'object') {
    for (const k of PLANNER_DAYS) {
      if (typeof body.days[k] === 'boolean') doc.days[k] = body.days[k];
    }
  }
  if (body.hours && typeof body.hours === 'object') {
    if (body.hours.start) doc.hours.start = String(body.hours.start).slice(0, 5);
    if (body.hours.end) doc.hours.end = String(body.hours.end).slice(0, 5);
  }
  if (['still', 'reel', 'both'].includes(body.media)) doc.media = body.media;
  if (body.postsPerWeek != null) doc.postsPerWeek = Math.max(1, Math.min(14, Number(body.postsPerWeek) || 5));
  if (body.reviewHours != null) doc.reviewHours = Math.max(6, Math.min(168, Number(body.reviewHours) || 48));
  if (typeof body.requireGate === 'boolean') doc.requireGate = body.requireGate;
  if (body.brief != null) doc.brief = String(body.brief).slice(0, 800);
  doc.updatedAt = new Date().toISOString();
  saveDbNow();
  return doc;
}

async function automationPlannerSnapshot(opts = {}) {
  const prefs = automationPlannerDoc();
  const q = queueSnapshot();
  const review = dbState.docs['network/latest'] || null;
  const tess = tesseractStatus();
  const recentGate = Object.entries(dbState.docs)
    .filter(([k, v]) => k.startsWith('assets/') && !k.includes('/versions/') && v?.gate)
    .map(([k, v]) => plannerAssetBrief({ ...v, id: v.id || k.slice('assets/'.length) }))
    .sort((a, b) => String(b.gate?.score || 0) - String(a.gate?.score || 0))
    .slice(0, 8);
  const posted = scheduleEntries().filter((s) => s.status === 'published');
  const sentiment = review?.summary?.sentiment || review?.sentiment || (review?.pieces?.length ? 'scored' : 'unavailable');
  const live = {
    at: new Date().toISOString(),
    queueOn: !!q.on,
    intervalMinutes: q.intervalMinutes || 240,
    startAt: q.startAt || '',
    next: q.next || null,
    counts: {
      ready: q.counts?.ready || 0,
      queued: q.counts?.queued || 0,
      posted: q.counts?.posted || posted.length || 0,
      discarded: q.counts?.discarded || 0,
      failed: (q.fila || []).filter((x) => x.status === 'failed' || x.status === 'blocked').length,
    },
    channelsQueued: {
      instagram: (q.fila || []).filter((x) => x.channel === 'instagram' && (x.status === 'scheduled' || x.status === 'publishing')).length,
      tiktok: (q.fila || []).filter((x) => x.channel === 'tiktok' && (x.status === 'scheduled' || x.status === 'publishing')).length,
      youtube: (q.fila || []).filter((x) => x.channel === 'youtube' && (x.status === 'scheduled' || x.status === 'publishing')).length,
    },
    sentiment,
    reviewAt: review?.at || '',
    reviewNote: review?.note || (review ? 'Last network review is on file.' : 'No review yet. Run Network reviewer after something has posted.'),
    reviewPieces: (review?.pieces || []).slice(0, 6).map((p) => ({
      id: p.assetId || p.id,
      title: p.title || '',
      channel: p.channel || '',
      views: p.views ?? p.metrics?.views ?? null,
      score: p.score ?? null,
      issues: (p.issues || []).slice(0, 2),
    })),
    ocr: tess,
    publishRouter: !!process.env.PUBLISH_WEBHOOK_URL,
    deepseek: !!process.env.DEEPSEEK_API_KEY,
  };
  return {
    ok: true,
    prefs,
    live,
    week: weekBoard(),
    proposal: prefs.lastProposal || null,
    pool: listPlannerPool(prefs),
    gates: recentGate,
    queue: { on: !!q.on, fila: (q.fila || []).slice(0, 12), ready: (q.ready || []).slice(0, 12) },
    refreshed: !!opts.refreshed,
  };
}

async function handleAutomationPlanner(method, body = {}) {
  if (method === 'GET') return automationPlannerSnapshot({ refreshed: true });
  const action = String(body.action || 'save').toLowerCase();
  if (action === 'save' || action === 'prefs') {
    saveAutomationPlannerPrefs(body);
    return { ...(await automationPlannerSnapshot()), note: 'Planner settings saved. Queue was not turned on.' };
  }
  if (action === 'refresh' || action === 'live') {
    return automationPlannerSnapshot({ refreshed: true });
  }
  if (action === 'propose' || action === 'plan') {
    const prefs = saveAutomationPlannerPrefs(body);
    const proposal = await proposeAutomationPlan(prefs);
    prefs.lastProposal = {
      at: new Date().toISOString(),
      via: proposal.via,
      note: proposal.note,
      slots: proposal.slots,
    };
    prefs.updatedAt = prefs.lastProposal.at;
    saveDbNow();
    return { ...(await automationPlannerSnapshot()), proposal: prefs.lastProposal, note: proposal.note };
  }
  if (action === 'apply') {
    const prefs = automationPlannerDoc();
    const slots = Array.isArray(body.slots) && body.slots.length
      ? body.slots
      : (prefs.lastProposal?.slots || []);
    const applied = applyWeekSlots(slots);
    return {
      ...(await automationPlannerSnapshot()),
      applied,
      note: applied.note,
    };
  }
  if (action === 'timer') {
    const q = postingQueueDoc();
    if (body.intervalMinutes != null) q.intervalMinutes = Math.max(5, Math.min(1440, Number(body.intervalMinutes) || 240));
    if (body.startAt) {
      const s = String(body.startAt);
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) {
        const [ymd, hm] = s.split('T');
        q.startAt = chicagoLocalToIso(ymd, hm);
      } else q.startAt = s;
    }
    if (typeof body.on === 'boolean') {
      // Explicit only — propose/apply never sets on.
      q.on = !!body.on;
      for (const row of q.items || []) {
        const sch = dbState.docs['schedule/' + row.id];
        if (sch && sch.status === 'scheduled') sch.autoPublish = !!q.on;
      }
    }
    if (!q.startAt) q.startAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    relayoutQueueTimes();
    saveDbNow();
    return { ...(await automationPlannerSnapshot()), note: q.on ? 'Queue is on.' : 'Timer saved. Queue stays Off until you turn it on.' };
  }
  throw new HttpError(400, 'Unknown planner action');
}

async function probeMcp() {
  const base = String(process.env.N8N_API_URL || 'http://127.0.0.1:5678').replace(/\/+$/, '');
  const path = '/mcp-server/http';
  const out = { path, url: base + path, studioProxy: '/n8n-live/mcp-server/http', reachable: false, status: 0, note: 'Studio talks to n8n over tagged REST and webhooks. It is not an MCP client. Cursor can attach to this n8n MCP URL if you enable MCP in n8n.' };
  try {
    const r = await fetch(base + path, { method: 'GET', signal: AbortSignal.timeout(2500) });
    out.status = r.status;
    out.reachable = r.status < 500;
    if (r.status === 404) {
      out.reachable = false;
      out.note = 'n8n MCP server is not enabled on this instance. Workflows still run. Enable MCP in n8n Settings if you want Cursor to call them as tools.';
    }
  } catch {
    out.note = 'Could not reach n8n MCP at ' + path + '. The marketing minds still run as webhooks.';
  }
  return out;
}

async function ecosystemSnapshot() {
  const n8n = await N8N.status().catch((e) => ({ reachable: false, authOk: false, error: e.message }));
  let workflows = [];
  if (n8n.authOk) {
    try { workflows = await N8N.listWorkflows(); } catch { workflows = []; }
  }
  const catalog = N8N.templateCatalog();
  const minds = MARKETING_MINDS.map((mind) => {
    const wf = workflows.find((w) => mind.match.test(w.name)) || workflows.find((w) => w.role === mind.key);
    const installed = catalog.find((t) => t.key === mind.key);
    return {
      key: mind.key,
      title: mind.title,
      does: mind.does,
      talks: mind.talks,
      thinks: mind.thinks,
      installed: !!wf,
      id: wf?.id || '',
      name: wf?.name || installed?.name || mind.title,
      active: !!wf?.active,
      editorUrl: wf?.editorUrl || '/n8n-live/',
      webhooks: wf?.webhooks || [],
      nodeCount: wf?.nodeCount || installed?.nodeCount || 0,
      wired: !!(ROLE_ENV[mind.key] && process.env[ROLE_ENV[mind.key]]),
    };
  });
  const mcp = await probeMcp();
  const q = queueSnapshot();
  const memory = listMemory(12);
  return {
    timezone: 'America/Chicago',
    brand: { name: 'Supreme Roofing LLC', license: '104.018326', phone: '(847) 787-7363', city: 'Palatine, IL' },
    n8n: { reachable: !!n8n.reachable, authOk: !!n8n.authOk, tag: n8n.tag || 'supreme-roofing', error: n8n.error || '', editorUrl: '/n8n-live/' },
    wired: Object.fromEntries(ROLES.map((r) => [r, !!process.env[ROLE_ENV[r]]])),
    pills: [
      { id: 'n8n', label: 'n8n', on: !!(n8n.reachable && n8n.authOk) },
      { id: 'deepseek', label: 'DeepSeek', on: !!process.env.DEEPSEEK_API_KEY },
      { id: 'publish', label: 'Publish router', on: !!process.env.PUBLISH_WEBHOOK_URL },
      { id: 'memory', label: 'Memory', on: memory.length > 0 },
      { id: 'db', label: 'Database', on: true },
      { id: 'mcp', label: 'MCP', on: !!mcp.reachable },
      { id: 'review', label: 'Reviewer', on: !!(ROLE_ENV.review && process.env[ROLE_ENV.review]) || !!(dbState.docs['network/latest']) },
    ],
    minds,
    workflows,
    catalog,
    queue: q,
    week: weekBoard(),
    memory,
    database: dbMap(),
    thinking: listThoughts(12),
    review: dbState.docs['network/latest'] || null,
    mcp,
    how: [
      { step: 'Plan', detail: 'Writes the 14 direction fields. No artwork yet.' },
      { step: 'Build', detail: 'Composes PNG or MP4 from those fields.' },
      { step: 'Approve or discard', detail: 'Approved copy is hashed. Discarded pieces never post. Both land in memory.' },
      { step: 'Posting queue', detail: 'Line them up. Set the Chicago timer. Turn on. Studio posts through n8n.' },
      { step: 'AI planner', detail: 'In Automation: pick channels, days, hours, still/reel. AI proposes slots. Apply fills the queue. Still Off until you Turn on.' },
      { step: 'Install minds', detail: 'Installs the twelve marketing minds in n8n (tag supreme-roofing): floor, architect, engine, week, publisher, digest, CRM, reviewer, auditor, sight, director, meta. Does not turn the queue on.' },
    ],
    planner: {
      prefs: automationPlannerDoc(),
      ocr: tesseractStatus(),
      liveCounts: q.counts || {},
      queueOn: !!q.on,
    },
  };
}

async function runAutomate(body = {}) {
  if (!process.env.N8N_API_KEY) throw new HttpError(412, 'Paste the n8n API key under Connectors first.');
  const report = await N8N.installTemplates({ activate: body.activate !== false, replace: !!body.replace });
  const wired = [];
  for (const role of ROLES) {
    const item = report.find((r) => r.key === role);
    if (!item?.id) continue;
    try { wired.push(await wireRole(role, item.id)); }
    catch (e) { wired.push({ role, error: e.message }); }
  }
  const week = prepareWeekFromReady();
  const ecosystem = await ecosystemSnapshot();
  try {
    CRM.recordEvent(dbState, { kind: 'n8n', text: 'Automate: marketing minds installed · week ' + (week.note || ''), href: '/#/automation' });
    saveDbNow();
  } catch { /* */ }
  return { ok: true, report, wired, week, ecosystem };
}

async function handleAssetApprove(req, res, id, preBody) {
  const doc = dbState.docs[`assets/${id}`];
  if (!doc) return sendJson(res, 404, { ok: false, error: 'Asset not found', assetId: id });
  const body = preBody || await readJsonBody(req);
  const asset = { ...doc, id };
  const decision = body.decision === 'changes_requested' ? 'changes_requested' : body.decision === 'discarded' ? 'discarded' : 'approved';
  const at = new Date().toISOString();
  const approval = {
    assetId: id,
    version: doc.version || 1,
    hash: contentHash(asset),
    decision,
    note: String(body.note || (decision === 'discarded' ? 'Discarded' : decision === 'approved' ? 'Approved' : 'Changes requested')).slice(0, 500),
    waivers: Array.isArray(body.waivers) ? body.waivers : [],
    by: String(body.approver || 'n8n-human-gate').slice(0, 80),
    at,
  };
  dbState.docs[`approvals/${id}`] = approval;
  if (doc.reviewRequested) doc.reviewRequested = false;
  if (decision === 'discarded') dropAssetFromQueue(id);
  if (decision === 'approved' || decision === 'discarded') {
    const memId = 'MEM-' + Date.now().toString(36).toUpperCase();
    dbState.docs['memory/' + memId] = {
      kind: decision === 'approved' ? 'approved' : 'rejected',
      text: `${decision === 'approved' ? 'Keep' : 'Reject'}: ${doc.title || id}. ${approval.note}`,
      style: doc.variant || '',
      assetId: id,
      title: doc.title || id,
      auto: true,
      at,
      by: approval.by,
    };
    const lesson = learnNote(decision, packAsset(id) || { ...doc, id });
    if (lesson) {
      const pId = 'MEM-P-' + Date.now().toString(36).toUpperCase();
      dbState.docs['memory/' + pId] = { ...lesson, assetId: id, auto: true, at, by: 'meta-observer' };
    }
  }
  const evId = `ev_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  dbState.docs['audit/n8n'] = { lastAt: at };
  dbState.docs[`audit/n8n/events/${evId}`] = { at, by: approval.by, action: `approval.${decision}`, objectId: id, detail: { version: approval.version, hash: approval.hash, note: approval.note } };
  saveDbSoon();
  return sendJson(res, 200, { ok: true, assetId: id, title: doc.title || id, approval });
}

// ───────── Studio engine executed server-side (called by the n8n Orchestrator)
// Same engine.js functions as the browser; their model calls go back through callEngineWorkflow.
ENGINE.setProvider({
  name: 'n8n-orchestrator',
  text: async (prompt, o = {}) => {
    const out = await callHandler(handleAiText, { prompt, fn: o.fn, tier: o.tier, source: 'orchestrator' });
    if (out.status >= 400) throw new Error(out.json.error || 'AI text failed');
    return out.json.text || '';
  },
  json: async (prompt, o = {}) => {
    const out = await callHandler(handleAiJson, { prompt, fn: o.fn, tier: o.tier, source: 'orchestrator' });
    if (out.status >= 400) throw new Error(out.json.error || 'AI JSON failed');
    return out.json.data || {};
  },
  search: async (prompt, o = {}) => {
    const out = await callHandler(handleAiText, { prompt, fn: o.fn, search: true, source: 'orchestrator' });
    if (out.status >= 400) throw new Error(out.json.error || 'AI search failed');
    return { text: out.json.text || '', sources: out.json.sources || [] };
  },
});

const docsIn = (coll) => Object.entries(dbState.docs)
  .filter(([k]) => k.startsWith(coll + '/') && k.split('/').length === 2)
  .map(([k, d]) => ({ ...d, id: k.slice(coll.length + 1) }));
const serverKb = () => docsIn('kb').filter((k) => !k.retired);
const serverProofs = () => serverKb().filter((k) => k.kind === 'proof').map((p) => ({ id: p.id, kind: p.kindOf, status: p.status, phrases: p.phrases || [], expires: p.expires || null, title: p.title }));
const serverMemory = () => docsIn('memory').filter((m) => !m.retired).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 24)
  .map((m) => `- ${m.kind === 'rejected' ? 'REJECTED' : m.kind === 'approved' ? 'KEPT' : 'PRINCIPLE'}${m.style ? ' (' + m.style + ')' : ''}: ${m.text}`).join('\n');
const newAssetId = () => `AST-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
const briefOfDoc = (a) => ({ type: a.type, variant: a.variant, audience: a.audience, service: a.service, channel: a.channel, request: (a.brief && a.brief.request) || a.title, objective: a.brief && a.brief.objective, action: a.brief && a.brief.action });

function saveAssetServer(asset, note) {
  const { id, ...rest } = asset;
  const prev = dbState.docs[`assets/${id}`];
  const version = prev ? (prev.version || 1) + 1 : 1;
  const at = new Date().toISOString();
  const doc = { ...rest, version, updatedAt: at, createdAt: (prev && prev.createdAt) || at, owner: rest.owner || 'n8n-orchestrator' };
  if (prev && contentHash(prev) !== contentHash(doc)) doc.reviewRequested = false;
  dbState.docs[`assets/${id}/versions/v${version}`] = { assetId: id, version, savedAt: at, by: 'n8n-orchestrator', note, title: doc.title, sections: doc.sections };
  dbState.docs[`assets/${id}`] = doc;
  const evId = `ev_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  dbState.docs['audit/n8n'] = { lastAt: at };
  dbState.docs[`audit/n8n/events/${evId}`] = { at, by: 'n8n-orchestrator', action: prev ? 'asset.revise' : 'asset.create', objectId: id, detail: { version, note, hash: contentHash(doc) } };
  saveDbSoon();
  return { ...doc, id };
}

const ENGINE_FUNCTIONS = ['interpret', 'prepareBrief', 'concepts', 'produce', 'evaluate', 'revise', 'reviseSection', 'convert', 'research', 'cognize', 'planSeries'];
const clipSections = (sections) => (sections || []).map((s) => ({ key: s.key, value: String(s.value || '').slice(0, 700) }));
const govSummary = (asset) => {
  const g = lintAsset(asset, serverProofs());
  return { blocks: g.blocks, warns: g.warns, findings: g.findings.filter((f) => f.severity !== 'info').slice(0, 8).map((f) => ({ severity: f.severity, label: f.label, match: f.match, section: f.section })) };
};

async function runEngineFunction(body) {
  const fn = String(body.fn || '');
  const kb = serverKb();
  const lang = body.lang === 'en' ? 'en' : 'es';
  const studioUrl = `http://127.0.0.1:${port}/api/db`;
  const getDoc = (id) => {
    const d = id && dbState.docs[`assets/${id}`];
    if (!d) throw new HttpError(404, 'No existe la pieza: ' + (id || '(sin assetId)'));
    return { ...d, id };
  };
  const briefFrom = async () => {
    if (body.brief && TYPES[body.brief.type]) return { channel: TYPES[body.brief.type].channel, variant: TYPES[body.brief.type].variants[0], ...body.brief };
    const request = String(body.request || '').trim();
    if (!request) throw new HttpError(400, 'Falta "request" (el pedido en lenguaje natural) o un "brief".');
    return ENGINE.interpret(request);
  };
  switch (fn) {
    case 'interpret': return { brief: await briefFrom() };
    case 'prepareBrief': {
      const brief = await briefFrom();
      return { brief, dossier: await ENGINE.prepareBrief(brief, kb, serverMemory(), { lang, outLang: body.outLang === 'es' ? 'es' : 'en' }) };
    }
    case 'concepts': {
      const brief = await briefFrom();
      return { brief, strategy: await ENGINE.concepts(brief, ENGINE.context(kb, brief)) };
    }
    case 'produce': {
      const brief = await briefFrom();
      if (body.type && TYPES[body.type]) {
        brief.type = body.type;
        brief.channel = body.channel || TYPES[body.type].channel;
        if (!TYPES[body.type].variants.includes(brief.variant)) brief.variant = TYPES[body.type].variants[0];
      }
      const dossier = body.dossier && typeof body.dossier === 'object' ? body.dossier : null;
      const t0 = Date.now();
      const steps = [];
      const r = await ENGINE.produce(kb, serverProofs(), brief, { dossier, critique: body.critique !== false, onStep: (step) => steps.push({ step, ms: Date.now() - t0 }) });
      const asset = {
        id: newAssetId(), type: brief.type, variant: brief.variant || '', title: r.asset.title, audience: brief.audience, service: brief.service, channel: TYPES[brief.type].channel,
        campaignId: body.campaignId || null, tags: Array.isArray(body.tags) ? body.tags : ['n8n'], category: null, cognition: null, dossier,
        sections: r.asset.sections, memorable: r.memorable, kbRefs: r.kbRefs, claimsUsed: [], evaluation: r.evaluation, passes: r.passes, origin: 'generated', generatedBy: 'n8n-orchestrator',
        brief: { request: brief.request || '', objective: brief.objective || '', action: brief.action || '' }, strategy: null, version: 1, reviewRequested: !!body.requestReview,
      };
      if (body.save !== false) saveAssetServer(asset, 'Generated by n8n Orchestrator');
      const ev = r.evaluation || {};
      return {
        assetId: body.save !== false ? asset.id : null, title: asset.title, type: asset.type, variant: asset.variant, audience: asset.audience, service: asset.service,
        steps, memorable: r.memorable, missing: r.missing, passes: r.passes,
        evaluation: r.evaluation ? { verdict: ev.verdict, average: ev.average, improved: !!ev.improved, fixes: ev.fixes || [], memorable: ev.memorable || '' } : null,
        governance: govSummary(asset), sections: clipSections(asset.sections), studioUrl,
      };
    }
    case 'evaluate': {
      const a = getDoc(body.assetId);
      const evaluation = await ENGINE.evaluate(a, briefOfDoc(a), lintAsset(a, serverProofs()).findings);
      if (body.save !== false) saveAssetServer({ ...a, evaluation }, 'Audited by n8n Orchestrator');
      return { assetId: a.id, evaluation };
    }
    case 'revise': {
      const a = getDoc(body.assetId);
      const op = String(body.op || 'shorter');
      const r = await ENGINE.revise(a, op, kb, briefOfDoc(a));
      if (body.save !== false) saveAssetServer({ ...a, sections: r.sections }, `Revised (${op}) by n8n Orchestrator`);
      return { assetId: a.id, op, introduced: r.introduced, sections: clipSections(r.sections), governance: govSummary({ ...a, sections: r.sections }) };
    }
    case 'reviseSection': {
      const a = getDoc(body.assetId);
      const key = String(body.key || '');
      if (!(a.sections || []).some((s) => s.key === key)) throw new HttpError(400, `La pieza no tiene la sección "${key}".`);
      const value = await ENGINE.reviseSection(a, key, String(body.instruction || ''), kb, briefOfDoc(a));
      const sections = a.sections.map((s) => (s.key === key ? { ...s, value } : s));
      if (body.save !== false) saveAssetServer({ ...a, sections }, `Rewrote ${key} via n8n Orchestrator`);
      return { assetId: a.id, key, value, governance: govSummary({ ...a, sections }) };
    }
    case 'convert': {
      const a = getDoc(body.assetId);
      const toType = String(body.toType || '');
      if (!TYPES[toType]) throw new HttpError(400, `Tipo destino inválido "${toType}". Usa: ${Object.keys(TYPES).join(', ')}`);
      const r = await ENGINE.convert(a, toType, kb, briefOfDoc(a));
      const next = { id: newAssetId(), type: toType, variant: r.brief.variant, title: r.title || `${a.title} (${TYPES[toType].label})`, audience: a.audience, service: a.service, channel: TYPES[toType].channel, campaignId: a.campaignId || null, tags: a.tags || [], sections: r.sections, memorable: r.memorable, kbRefs: r.kbRefs, claimsUsed: [], origin: 'generated', generatedBy: 'n8n-orchestrator', parentId: a.id, brief: a.brief || { request: a.title }, version: 1, reviewRequested: false };
      if (body.save !== false) saveAssetServer(next, 'Converted from ' + a.id);
      return { assetId: body.save !== false ? next.id : null, parentId: a.id, type: toType, title: next.title, sections: clipSections(next.sections), governance: govSummary(next) };
    }
    case 'research': {
      const topic = String(body.topic || body.request || '').trim();
      if (!topic) throw new HttpError(400, 'Falta "topic".');
      return ENGINE.research(topic);
    }
    case 'cognize': {
      const request = String(body.request || '').trim();
      if (!request) throw new HttpError(400, 'Falta "request".');
      return ENGINE.cognize(request, kb, serverMemory(), { refine: body.refine });
    }
    case 'planSeries': {
      const brief = { count: Math.max(2, Math.min(8, Number(body.count) || 5)), name: String(body.name || 'Serie n8n'), objective: String(body.objective || body.request || ''), audience: body.audience || 'property_manager', service: body.service || 'commercial', platform: body.platform || 'instagram' };
      return { brief, plan: await ENGINE.planSeries(brief, kb, serverMemory()) };
    }
    default:
      throw new HttpError(400, `Función desconocida "${fn}". Usa: ${ENGINE_FUNCTIONS.join(', ')}`);
  }
}

function handleAssetReview(res, id, on) {
  const doc = dbState.docs[`assets/${id}`];
  if (!doc) return sendJson(res, 404, { ok: false, error: 'Asset not found', assetId: id });
  doc.reviewRequested = on;
  const at = new Date().toISOString();
  const evId = `ev_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  dbState.docs['audit/n8n'] = { lastAt: at };
  dbState.docs[`audit/n8n/events/${evId}`] = { at, by: 'n8n-orchestrator', action: on ? 'review.request' : 'review.withdraw', objectId: id, detail: {} };
  saveDbSoon();
  return sendJson(res, 200, { ok: true, assetId: id, reviewRequested: on, hash: contentHash(doc) });
}

async function handleN8n(req, res, pathname, method, urlObj) {
  const rest = pathname.slice('/api/n8n'.length);
  const body = method === 'GET' || method === 'DELETE' ? {} : await readJsonBody(req);
  const ok = (data) => sendJson(res, 200, data);
  if (rest === '/ping') return ok({ ok: true, at: new Date().toISOString() });
  if (rest === '/digest') return ok(launchDigest());
  if (rest === '/context' && method === 'GET') return ok(n8nContext(urlObj));
  if (rest === '/roster' && method === 'GET') return ok({ ok: true, minds: MINDS_ROSTER, ecosystem: ecosystemBrief() });
  if (rest === '/audit' && method === 'POST') {
    const id = String(body.assetId || '').trim();
    if (!id || !dbState.docs[`assets/${id}`]) return sendJson(res, 404, { error: 'Asset not found' });
    const gate = await runQualityGate(id, 'auditor');
    return ok({ ok: !!gate.ok, mind: 'auditor', gate, asset: packAsset(id) });
  }
  if (rest === '/sight' && method === 'POST') {
    const id = String(body.assetId || '').trim();
    if (!id || !dbState.docs[`assets/${id}`]) return sendJson(res, 404, { error: 'Asset not found' });
    const gate = await runQualityGate(id, 'sight');
    return ok({ ok: !!gate.ok, mind: 'sight', gate, asset: packAsset(id) });
  }
  if (rest === '/director' && method === 'POST') {
    const id = String(body.assetId || '').trim();
    if (!id || !dbState.docs[`assets/${id}`]) return sendJson(res, 404, { error: 'Asset not found' });
    const gate = await runQualityGate(id, 'director');
    return ok({ ok: !!gate.ok, mind: 'director', gate, asset: packAsset(id) });
  }
  if (rest === '/gate' && method === 'POST') {
    const id = String(body.assetId || '').trim();
    if (!id || !dbState.docs[`assets/${id}`]) return sendJson(res, 404, { error: 'Asset not found' });
    const gate = await runQualityGate(id, 'all');
    return ok({ ok: !!gate.ok, mind: 'gate', gate, asset: packAsset(id) });
  }
  if (rest === '/learn' && method === 'POST') {
    const note = String(body.text || body.note || '').trim();
    if (!note) return sendJson(res, 400, { error: 'Nothing to learn' });
    const memId = 'MEM-M-' + Date.now().toString(36).toUpperCase();
    dbState.docs['memory/' + memId] = {
      kind: 'principle',
      text: note.slice(0, 800),
      assetId: body.assetId || '',
      auto: true,
      at: new Date().toISOString(),
      by: 'meta-observer',
    };
    saveDbNow();
    return ok({ ok: true, mind: 'meta', memoryId: memId, memory: listMemory(8) });
  }
  const forward = async (envKey, fallbackPath, timeoutMs) => {
    const base = String(process.env.N8N_API_URL || 'http://127.0.0.1:5678').trim().replace(/\/+$/, '');
    const url = String(process.env[envKey] || `${base}/webhook/${fallbackPath}`).trim();
    const t0 = Date.now();
    let r;
    try {
      r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {}),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      throw new HttpError(502, `No se pudo contactar el workflow en n8n (${url}): ${e.cause?.code || e.message}`);
    }
    const text = await r.text();
    let reply = {};
    try { reply = text ? JSON.parse(text) : {}; } catch { reply = { raw: text.slice(0, 800) }; }
    if (Array.isArray(reply)) reply = reply[0] || {};
    if (!r.ok) throw new HttpError(r.status, reply.error || reply.message || `n8n HTTP ${r.status}`);
    return ok({ ok: reply.ok !== false, ms: Date.now() - t0, url, reply });
  };
  if (rest === '/prompt-run' && method === 'POST') return forward('PROMPT_WEBHOOK_URL', 'supreme-roofing-factory', 240000);
  if (rest === '/orchestrate' && method === 'POST') {
    try {
      CRM.recordEvent(dbState, { kind: 'n8n', text: 'Floor chief: ' + String(body.request || '').slice(0, 180), href: '/#/automation' });
      saveDbNow();
    } catch { /* */ }
    return forward('ORCHESTRATOR_WEBHOOK_URL', 'supreme-roofing/orchestrate', 900000);
  }
  if (rest === '/engine-route' && method === 'POST') {
    saveEnvUpdates({ ENGINE_VIA_N8N: body.on === false ? 'off' : '' });
    return ok({ engineViaN8n: !!engineHookUrl(), engine: engineStats });
  }
  if (rest === '/status' && method === 'GET') {
    const st = await N8N.status();
    return ok({
      ...st,
      wired: Object.fromEntries(ROLES.map((r) => [r, process.env[ROLE_ENV[r]] || ''])),
      engineViaN8n: !!engineHookUrl(),
      engine: engineStats,
      templates: N8N.templateCatalog(),
    });
  }
  if (rest === '/connect' && method === 'POST') {
    const upd = {};
    if (body.apiKey !== undefined) upd.N8N_API_KEY = body.apiKey;
    if (body.apiUrl) upd.N8N_API_URL = body.apiUrl;
    saveEnvUpdates(upd);
    return ok(await N8N.status());
  }
  if (rest === '/workflows' && method === 'GET') return ok({ workflows: await N8N.listWorkflows() });
  if (rest === '/executions' && method === 'GET') {
    const wfs = await N8N.listWorkflows();
    const only = urlObj.searchParams.get('workflowId');
    const picked = only ? wfs.filter((w) => w.id === only) : wfs;
    const rows = [];
    for (const w of picked) {
      try {
        const ex = await N8N.listExecutions(w.id, 8);
        rows.push(...ex.map((e) => ({ ...e, workflow: w.name, workflowId: w.id })));
      } catch { /* one workflow down shouldn't blank the rail */ }
    }
    rows.sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')));
    return ok({ executions: rows.slice(0, 24) });
  }
  if (rest === '/automate' && method === 'POST') return ok(await runAutomate(body));
  if (rest === '/install' && method === 'POST') {
    const report = await N8N.installTemplates({ activate: body.activate !== false, replace: body.replace === true });
    const wired = [];
    for (const role of ROLES) {
      const envKey = ROLE_ENV[role];
      const item = report.find((r) => r.key === role);
      if (item && !process.env[envKey]) wired.push(await wireRole(role, item.id));
    }
    return ok({ report, wired });
  }
  if (rest === '/wire' && method === 'POST') return ok(await wireRole(body.role, body.workflowId || null));
  const exec = rest.match(/^\/executions\/([^/]+)$/);
  if (exec && method === 'GET') return ok(await N8N.getExecution(exec[1]));
  const m = rest.match(/^\/workflows\/([^/]+)(?:\/([a-z]+))?$/);
  if (m) {
    const [, id, action] = m;
    if (!action && method === 'GET') return ok(await N8N.getWorkflow(id));
    if (!action && method === 'PUT') return ok(await N8N.saveWorkflow(id, body));
    if (!action && method === 'DELETE') {
      const wf = await N8N.getWorkflow(id);
      for (const role of ROLES) if (wf.role === role) await wireRole(role, null);
      return ok(await N8N.removeWorkflow(id));
    }
    if (action === 'activate' && method === 'POST') return ok(await N8N.setActive(id, true));
    if (action === 'deactivate' && method === 'POST') return ok(await N8N.setActive(id, false));
    if (action === 'duplicate' && method === 'POST') return ok(await N8N.duplicateWorkflow(id));
    if (action === 'executions' && method === 'GET') return ok({ executions: await N8N.listExecutions(id, 25) });
    if (action === 'run' && method === 'POST') {
      let payload = body.payload;
      if (body.assetId) {
        const asset = getAsset(body.assetId);
        if (!asset) throw new HttpError(404, 'No existe la pieza: ' + body.assetId);
        payload = buildOutgoingPayload(asset, normalizeChannel(body.channel || asset.channel), asset.memorable || asset.title, { event: 'supreme_roofing.test' });
      }
      return ok(await N8N.runWebhook(id, { node: body.node, payload }));
    }
  }
  return sendJson(res, 404, { error: 'Ruta n8n desconocida: ' + rest });
}

// ───────── API Config & Connection Tester
function getConfigSummary() {
  const providers = [
    { id: 'deepseek', group: 'ai', name: 'DeepSeek (writer & critic)', envKey: 'DEEPSEEK_API_KEY', extraKey: 'DEEPSEEK_BASE_URL', connected: !!process.env.DEEPSEEK_API_KEY, masked: mask(process.env.DEEPSEEK_API_KEY), extraMasked: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com', model: process.env.DEEPSEEK_MODEL || 'deepseek-chat', note: 'Primary copy, scripts, and legal rewrite.' },
    { id: 'openai', group: 'ai', name: 'OpenAI (GPT-4o · DALL·E 3 · TTS)', envKey: 'OPENAI_API_KEY', connected: !!process.env.OPENAI_API_KEY, masked: mask(process.env.OPENAI_API_KEY), model: process.env.OPENAI_MODEL || 'gpt-4o', note: 'GPT copy, DALL·E stills, and HD voice.' },
    { id: 'xai', group: 'ai', name: 'xAI Grok (text & image)', envKey: 'XAI_API_KEY', connected: !!process.env.XAI_API_KEY, masked: mask(process.env.XAI_API_KEY), model: process.env.XAI_MODEL || 'grok-3-mini', note: 'Grok copy and Grok image.' },
    { id: 'anthropic', group: 'ai', name: 'Anthropic Claude', envKey: 'ANTHROPIC_API_KEY', connected: !!process.env.ANTHROPIC_API_KEY, masked: mask(process.env.ANTHROPIC_API_KEY), model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514', note: 'Long-form editorial and independent critique.' },
    { id: 'perplexity', group: 'ai', name: 'Perplexity Sonar (web research)', envKey: 'PERPLEXITY_API_KEY', connected: !!process.env.PERPLEXITY_API_KEY, masked: mask(process.env.PERPLEXITY_API_KEY), model: 'sonar', note: 'Cited live research for Illinois commercial roofs.' },
    { id: 'photoreal_ai', group: 'media', name: 'Photoreal roof + SR compositor (PNG)', envKey: '', connected: true, builtIn: true, masked: 'Ready · 1080×1350 / 9:16', note: 'Built-in architectural stills with the official SR overlay. No extra key.' },
    { id: 'fal', group: 'media', name: 'fal.ai FLUX (PNG)', envKey: 'FAL_KEY', extraKey: 'FAL_IMAGE_MODEL', connected: !!process.env.FAL_KEY, masked: mask(process.env.FAL_KEY), extraMasked: process.env.FAL_IMAGE_MODEL || 'fal-ai/flux/dev', model: process.env.FAL_IMAGE_MODEL || 'fal-ai/flux/dev', note: 'Reads Desktop\\falai.txt on boot. FLUX stills, then SR brand overlay.' },
    { id: 'ffmpeg_reel', group: 'media', name: 'Studio reel engine (MP4 + voice)', envKey: '', connected: !!FFMPEG_BIN, builtIn: true, masked: FFMPEG_BIN ? 'FFmpeg H.264 + studio TTS · ready' : 'FFmpeg not found', note: 'Vertical MP4 reels with camera move, three beats, and spoken voice.' },
    { id: 'higgsfield', group: 'media', name: 'Higgsfield video / visual', envKey: 'HIGGSFIELD_API_KEY', extraKey: 'HIGGSFIELD_API_URL', connected: !!process.env.HIGGSFIELD_API_KEY, masked: mask(process.env.HIGGSFIELD_API_KEY), extraMasked: mask(process.env.HIGGSFIELD_API_URL), note: 'External cinematic video for Reels and TikTok.' },
    { id: 'runway', group: 'media', name: 'Runway Gen-4 image & video', envKey: 'RUNWAY_API_KEY', connected: !!process.env.RUNWAY_API_KEY, masked: mask(process.env.RUNWAY_API_KEY), note: 'Aerial and hyperreal Gen-4 frames.' },
    { id: 'seedance', group: 'media', name: 'Seedance video', envKey: 'SEEDANCE_API_KEY', extraKey: 'SEEDANCE_API_URL', connected: !!process.env.SEEDANCE_API_KEY, masked: mask(process.env.SEEDANCE_API_KEY), extraMasked: mask(process.env.SEEDANCE_API_URL), note: 'Short-form social video.' },
    { id: 'elevenlabs', group: 'media', name: 'ElevenLabs voice', envKey: 'ELEVENLABS_API_KEY', connected: !!process.env.ELEVENLABS_API_KEY, masked: mask(process.env.ELEVENLABS_API_KEY) || 'Studio TTS fallback', note: 'Optional neural voice. Studio TTS works without this key.' },
    { id: 'publish_webhook', group: 'launch', name: 'n8n Publish Router (IG · TT · YT)', envKey: 'PUBLISH_WEBHOOK_URL', connected: !!process.env.PUBLISH_WEBHOOK_URL, masked: mask(process.env.PUBLISH_WEBHOOK_URL), note: 'Instagram, TikTok, and YouTube credentials live in n8n.' },
    { id: 'crm_webhook', group: 'launch', name: 'CRM handoff webhook', envKey: 'CRM_WEBHOOK_URL', connected: !!process.env.CRM_WEBHOOK_URL, masked: mask(process.env.CRM_WEBHOOK_URL), note: 'Approved pieces land on the sales spine.' },
    { id: 'prompts', group: 'launch', name: 'n8n Prompt Architect', envKey: 'PROMPT_WEBHOOK_URL', connected: !!process.env.PROMPT_WEBHOOK_URL, masked: mask(process.env.PROMPT_WEBHOOK_URL), note: 'Fills the 14 photography fields on Plan.' },
    { id: 'engine', group: 'launch', name: 'n8n AI function engine', envKey: 'ENGINE_WEBHOOK_URL', connected: !!process.env.ENGINE_WEBHOOK_URL, masked: mask(process.env.ENGINE_WEBHOOK_URL), note: 'Routes interpret / produce through n8n when set.' },
    { id: 'week', group: 'launch', name: 'n8n Week Desk', envKey: 'WEEK_WEBHOOK_URL', connected: !!process.env.WEEK_WEBHOOK_URL, masked: mask(process.env.WEEK_WEBHOOK_URL), note: 'Monday 07:00 CT. Lays out the week. Never posts by itself.' },
    { id: 'auditor', group: 'launch', name: 'n8n Quality auditor', envKey: 'AUDITOR_WEBHOOK_URL', connected: !!process.env.AUDITOR_WEBHOOK_URL, masked: mask(process.env.AUDITOR_WEBHOOK_URL), note: 'Observer. Blocks deformed 14D. Never posts.' },
    { id: 'sight', group: 'launch', name: 'n8n Sight · OCR', envKey: 'SIGHT_WEBHOOK_URL', connected: !!process.env.SIGHT_WEBHOOK_URL, masked: mask(process.env.SIGHT_WEBHOOK_URL), note: 'Looks at the PNG/MP4 for lettering and dark opens.' },
    { id: 'director', group: 'launch', name: 'n8n Creative director', envKey: 'DIRECTOR_WEBHOOK_URL', connected: !!process.env.DIRECTOR_WEBHOOK_URL, masked: mask(process.env.DIRECTOR_WEBHOOK_URL), note: 'Hook, scripts, lead-desire. DeepSeek.' },
    { id: 'meta', group: 'launch', name: 'n8n Meta observer', envKey: 'META_WEBHOOK_URL', connected: !!process.env.META_WEBHOOK_URL, masked: mask(process.env.META_WEBHOOK_URL), note: 'Learning loop from Approve/Discard. Does not post.' },
    { id: 'instagram', group: 'launch', name: 'Instagram user id', envKey: 'IG_USER_ID', connected: !!process.env.IG_USER_ID, masked: process.env.IG_USER_ID || '', note: 'Meta token stays in n8n. Optional IG_USER_ID here.' },
    { id: 'tiktok', group: 'launch', name: 'TikTok access token', envKey: 'TIKTOK_ACCESS_TOKEN', connected: !!process.env.TIKTOK_ACCESS_TOKEN, masked: mask(process.env.TIKTOK_ACCESS_TOKEN), note: 'Prefer the n8n TikTok credential. This local key is optional.' },
    { id: 'n8n', group: 'launch', name: 'n8n API (supreme-roofing only)', envKey: 'N8N_API_KEY', extraKey: 'N8N_API_URL', connected: !!process.env.N8N_API_KEY, masked: mask(process.env.N8N_API_KEY), extraMasked: process.env.N8N_API_URL || 'http://127.0.0.1:5678', note: 'List, edit, and run tagged workflows from Automation.' },
    { id: 'youtube_insights', group: 'insights', name: 'YouTube Data API (views)', envKey: 'YOUTUBE_API_KEY', connected: !!process.env.YOUTUBE_API_KEY, masked: mask(process.env.YOUTUBE_API_KEY), note: 'Optional. Network reviewer reads real view counts when a Short has a video id.' },
    { id: 'instagram_insights', group: 'insights', name: 'Instagram Graph insights', envKey: 'META_ACCESS_TOKEN', extraKey: 'IG_USER_ID', connected: !!(process.env.META_ACCESS_TOKEN && process.env.IG_USER_ID), masked: mask(process.env.META_ACCESS_TOKEN), extraMasked: process.env.IG_USER_ID || '', note: 'Optional. Prefer keeping the token in n8n. Paste here only if Polar wants Studio to read views.' },
  ];
  const kindNote = (a) => {
    if (a.kind === 'openai_compatible') return a.local ? 'Local OpenAI-compatible chat (Ollama, LM Studio, vLLM). Key optional.' : 'OpenAI-compatible chat. Studio uses it for copy.';
    if (a.kind === 'image') return 'Image endpoint. Marketing Build can use it.';
    if (a.kind === 'insights') return a.local ? 'Local insights JSON. GET { posts:[{ assetId, views, comments }] }.' : 'Insights JSON. Network reviewer uses real counts only.';
    if (a.kind === 'http') return a.local ? 'Local HTTP connector. Test hits the URL. Key optional.' : 'HTTP connector. GET or POST as set.';
    return 'Webhook. Test posts a ping JSON body.';
  };
  const custom = listCustomApis().map((a) => ({
    id: a.id, group: 'custom', name: a.name, kind: a.kind, envKey: '', extraKey: '',
    connected: NET.connectorConnected(a), builtIn: false, custom: true, local: !!a.local,
    auth: a.auth || 'none', method: a.method || 'POST',
    masked: mask(a.key), extraMasked: mask(a.url), model: a.model || '',
    note: a.note || kindNote(a),
  }));
  return {
    defaultTextProvider: pickTextProvider(process.env.DEFAULT_TEXT_PROVIDER) || 'deepseek',
    anyTextAi: !!pickTextProvider(),
    hasFfmpeg: !!FFMPEG_BIN,
    hasEdgeCompositor: !!EDGE_BIN,
    providers: [...providers, ...custom],
  };
}

async function handleCustomApiMutate(req, res, method, id) {
  if (method === 'POST') {
    const body = await readJsonBody(req);
    const existing = customApiOf(body.id || id) || {};
    const row = NET.normalizeConnector({ ...body, id: body.id || id }, existing);
    if (!row.url) return sendJson(res, 400, { error: 'URL is required. Local example: http://127.0.0.1:8080/v1' });
    if (!NET.isHttpUrl(row.url)) return sendJson(res, 400, { error: 'URL must start with http:// or https://' });
    if (row.auth !== 'none' && !row.key) return sendJson(res, 400, { error: 'Key is required for bearer/header auth. Use auth “none” for a local API with no key.' });
    if (!row.id) row.id = `api_${Date.now().toString(36)}`;
    const list = listCustomApis();
    const idx = list.findIndex((a) => a.id === row.id);
    if (idx >= 0) list[idx] = { ...list[idx], ...row, key: row.key || list[idx].key };
    else list.push(row);
    saveCustomApis(list);
    return sendJson(res, 200, { ok: true, connected: NET.connectorConnected(row), api: { ...row, key: mask(row.key) }, config: getConfigSummary() });
  }
  if (method === 'DELETE') {
    const next = listCustomApis().filter((a) => a.id !== id);
    saveCustomApis(next);
    return sendJson(res, 200, { ok: true, deleted: id, config: getConfigSummary() });
  }
  return sendJson(res, 405, { error: 'Use POST or DELETE' });
}

async function handleTestProvider(req, res, body) {
  const p = body.provider;
  const t0 = Date.now();
  try {
    const custom = customApiOf(p);
    if (custom) {
      if (!NET.connectorConnected(custom)) return sendJson(res, 400, { error: 'Connector URL is empty.' });
      if (custom.kind === 'openai_compatible') {
        const spec = openAiCompatibleSpec(p);
        if (!spec?.url) return sendJson(res, 400, { error: 'Connector URL is empty.' });
        const r = await fetch(spec.url, {
          method: 'POST',
          headers: specAuthHeaders(spec),
          body: JSON.stringify({ model: spec.model, max_tokens: 12, messages: [{ role: 'user', content: 'Reply with OK' }] }),
          signal: AbortSignal.timeout(20000),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) return sendJson(res, 400, { error: d.error?.message || `HTTP ${r.status}` });
        return sendJson(res, 200, { ok: true, latencyMs: Date.now() - t0, detail: `${custom.local ? 'Local · ' : ''}${spec.model} replied in ${Date.now() - t0}ms` });
      }
      const method = custom.method || (custom.kind === 'http' || custom.kind === 'insights' ? 'GET' : 'POST');
      const r = await fetch(custom.url, {
        method,
        headers: { 'Content-Type': 'application/json', ...NET.connectorHeaders(custom) },
        ...(method === 'POST' ? {
          body: JSON.stringify(custom.kind === 'image'
            ? { prompt: 'connectivity test', model: custom.model || undefined }
            : { event: 'supreme_roofing.ping', at: new Date().toISOString() }),
        } : {}),
        signal: AbortSignal.timeout(20000),
      });
      const where = custom.local ? 'local' : 'remote';
      return sendJson(res, r.ok ? 200 : 400, { ok: r.ok, latencyMs: Date.now() - t0, detail: `${custom.name} (${where}) HTTP ${r.status} in ${Date.now() - t0}ms` });
    }
    if (['deepseek', 'openai', 'xai', 'perplexity'].includes(p)) {
      const spec = openAiCompatibleSpec(p);
      if (!spec?.key) return sendJson(res, 400, { error: `${p} key is empty.` });
      const r = await fetch(spec.url, {
        method: 'POST',
        headers: specAuthHeaders(spec),
        body: JSON.stringify({ model: spec.model, max_tokens: 12, messages: [{ role: 'user', content: 'Reply with OK' }] }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return sendJson(res, 400, { error: d.error?.message || `HTTP ${r.status}` });
      return sendJson(res, 200, { ok: true, latencyMs: Date.now() - t0, detail: `${spec.model} replied "${(d.choices?.[0]?.message?.content || 'OK').trim()}" in ${Date.now() - t0}ms` });
    }
    if (p === 'anthropic') {
      if (!process.env.ANTHROPIC_API_KEY) return sendJson(res, 400, { error: 'ANTHROPIC_API_KEY is empty.' });
      const out = await callAnthropic('Reply with OK', false);
      return sendJson(res, 200, { ok: true, latencyMs: Date.now() - t0, detail: `${out.model} replied in ${Date.now() - t0}ms` });
    }
    if (p === 'n8n') {
      const st = await N8N.status();
      if (!st.reachable) return sendJson(res, 400, { error: st.error || 'n8n is not reachable.' });
      if (!st.authOk) return sendJson(res, 400, { error: st.error || 'N8N_API_KEY is missing or rejected.' });
      const wfs = await N8N.listWorkflows();
      return sendJson(res, 200, { ok: true, latencyMs: Date.now() - t0, detail: `n8n connected · ${wfs.length} Supreme Roofing workflows (${wfs.filter((w) => w.active).length} active)` });
    }
    if (p === 'photoreal_ai' || p === 'ffmpeg_reel') {
      return sendJson(res, 200, { ok: true, latencyMs: 5, detail: `Built-in engine ready (Edge PNG: ${EDGE_BIN ? 'yes' : 'no'}, FFmpeg MP4: ${FFMPEG_BIN ? 'yes' : 'no'})` });
    }
    if (p === 'publish_webhook' || p === 'crm_webhook' || p === 'prompts' || p === 'engine' || p === 'week' || p === 'review') {
      const url = p === 'publish_webhook' ? process.env.PUBLISH_WEBHOOK_URL
        : p === 'crm_webhook' ? process.env.CRM_WEBHOOK_URL
        : p === 'prompts' ? process.env.PROMPT_WEBHOOK_URL
        : p === 'week' ? process.env.WEEK_WEBHOOK_URL
        : p === 'review' ? process.env.REVIEW_WEBHOOK_URL
        : process.env.ENGINE_WEBHOOK_URL;
      if (!url) return sendJson(res, 400, { error: 'Webhook URL is empty.' });
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'supreme_roofing.ping', at: new Date().toISOString() }),
      });
      return sendJson(res, 200, { ok: r.ok, latencyMs: Date.now() - t0, detail: `Webhook HTTP ${r.status} in ${Date.now() - t0}ms` });
    }
    if (p === 'fal' || p === 'fal_ai' || p === 'falai') {
      if (!process.env.FAL_KEY) return sendJson(res, 400, { error: 'FAL_KEY is empty. Put it in Desktop\\falai.txt or paste under Connectors.' });
      const model = String(process.env.FAL_IMAGE_MODEL || 'fal-ai/flux/dev').trim();
      const r = await fetch(`https://queue.fal.run/${model}`, {
        method: 'POST',
        headers: { Authorization: `Key ${process.env.FAL_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'commercial flat TPO roof, Illinois, no text, no people', image_size: { width: 512, height: 640 }, num_images: 1 }),
        signal: AbortSignal.timeout(45000),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return sendJson(res, 400, { error: d.detail || d.error || d.message || `fal HTTP ${r.status}` });
      return sendJson(res, 200, { ok: true, latencyMs: Date.now() - t0, detail: `fal.ai accepted ${model} (request ${d.request_id || 'queued'}) in ${Date.now() - t0}ms` });
    }
    if (['higgsfield', 'runway', 'seedance', 'elevenlabs', 'instagram', 'tiktok', 'youtube_insights', 'instagram_insights'].includes(p)) {
      const keys = {
        higgsfield: process.env.HIGGSFIELD_API_KEY,
        runway: process.env.RUNWAY_API_KEY,
        seedance: process.env.SEEDANCE_API_KEY,
        elevenlabs: process.env.ELEVENLABS_API_KEY,
        instagram: process.env.IG_USER_ID,
        tiktok: process.env.TIKTOK_ACCESS_TOKEN,
        youtube_insights: process.env.YOUTUBE_API_KEY,
        instagram_insights: process.env.META_ACCESS_TOKEN,
      };
      if (!keys[p]) return sendJson(res, 400, { error: `${p} is not connected.` });
      return sendJson(res, 200, { ok: true, latencyMs: Date.now() - t0, detail: `${p} key is stored and studio will use it.` });
    }
    return sendJson(res, 200, { ok: true, latencyMs: Date.now() - t0, detail: 'Connector verified.' });
  } catch (e) {
    return sendJson(res, 400, { error: e.message || 'Connection failed' });
  }
}

async function handleNetworkReview(method = 'POST') {
  if (method === 'GET') return dbState.docs['network/latest'] || { ok: true, pieces: [], note: 'No review yet. Run Network reviewer after something has posted.' };
  const report = await NET.runNetworkReview({
    docs: dbState.docs,
    files: dbState.files,
    filesDir,
    tmpDir,
    ffmpegBin: FFMPEG_BIN,
    customConnectors: listCustomApis(),
    youtubeKey: process.env.YOUTUBE_API_KEY || '',
    metaToken: process.env.META_ACCESS_TOKEN || '',
    igUserId: process.env.IG_USER_ID || '',
    saveJpeg: (tmpPath, name) => saveFileBuffer(readFileSync(tmpPath), 'image/jpeg', name),
    askJson: async (prompt) => {
      const out = await callHandler(handleAiJson, { prompt, fn: 'network_review', source: 'network-reviewer' });
      if (out.status >= 400) return null;
      return out.json.data || null;
    },
  });
  dbState.docs['network/' + report.id] = report;
  dbState.docs['network/latest'] = report;
  const at = report.at;
  for (const line of NET.memoryLinesFromReview(report)) {
    const memId = 'MEM-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
    dbState.docs['memory/' + memId] = { ...line, auto: true, at, by: 'network-reviewer' };
  }
  const evId = `ev_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  dbState.docs['audit/n8n'] = { lastAt: at };
  dbState.docs[`audit/n8n/events/${evId}`] = { at, by: 'network-reviewer', action: 'network.review', objectId: report.id, detail: { note: report.note, summary: report.summary } };
  saveDbNow();
  return { ok: true, ...report };
}

function leadId(pre) {
  return pre + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 4).toUpperCase();
}
function listLeadSessions() {
  return Object.entries(dbState.docs)
    .filter(([k]) => k.startsWith('leads/sessions/'))
    .map(([k, v]) => ({ ...v, id: v.id || k.slice('leads/sessions/'.length) }))
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}
function listLeadCandidates(sessionId) {
  return Object.entries(dbState.docs)
    .filter(([k, v]) => k.startsWith('leads/candidates/') && v && v.sessionId === sessionId)
    .map(([k, v]) => ({ ...v, id: v.id || k.slice('leads/candidates/'.length) }))
    .sort((a, b) => String(a.company || '').localeCompare(String(b.company || '')));
}
function crmContactsForLeads() {
  return CRM._internal.list(dbState, CRM._internal.PREFIX.contact);
}
function saveLeadCandidate(row) {
  dbState.docs['leads/candidates/' + row.id] = row;
  return row;
}
function packLeadSession(id) {
  const session = dbState.docs['leads/sessions/' + id];
  if (!session) return null;
  return LEADS.packSession({ ...session, id }, listLeadCandidates(id));
}

async function runLeadHunt(session) {
  const contacts = crmContactsForLeads();
  const used = { perplexity: !!process.env.PERPLEXITY_API_KEY, playwright: false, fetch: false, engine: false };
  const prompt = LEADS.researchPrompt(session.brief, session.city);
  let parsed = [];
  let engineNote = '';
  try {
    const out = await callHandler(handleAiText, { prompt, search: true, fn: 'leads', source: 'leads-session' });
    if (out.status >= 400) throw new Error(out.json?.error || 'Research failed');
    used.engine = true;
    used.perplexity = used.perplexity || out.json?.provider === 'perplexity';
    try {
      parsed = LEADS.parseLeadJson(extractJsonObject(out.json.text || '')).map((row) => LEADS.trustPageOnly(row));
    } catch {
      parsed = LEADS.parseLeadJson({ candidates: [] });
      engineNote = 'The copy engine did not return usable JSON. Paste company URLs and run Fill.';
    }
    for (const src of out.json.sources || []) {
      const url = src.url || src;
      if (!LEADS.isAllowedSourceUrl(url)) continue;
      if (parsed.some((p) => p.sourceUrl === url || p.website === url)) continue;
      parsed.push(LEADS.normalizeCandidate({ sourceUrl: url, website: url, sourceTitle: src.title || url }));
    }
  } catch (e) {
    engineNote = e.message || 'No research API answered.';
  }
  for (const url of session.urls || []) {
    if (!LEADS.isAllowedSourceUrl(url)) continue;
    if (parsed.some((p) => p.sourceUrl === url || p.website === url)) continue;
    parsed.push(LEADS.normalizeCandidate({ sourceUrl: url, website: url, city: session.city || 'Palatine', state: 'IL' }));
  }
  const gated = parsed.map((row) => LEADS.gateCandidate(row, contacts));
  let filledN = 0;
  for (const row of gated) {
    if (filledN >= 6) break;
    if (row.status !== 'needs_fill' && !(row.status === 'proposed' && (row.missing || []).length)) continue;
    const { row: next, browse } = await LEADS.fillCandidate(row);
    Object.assign(row, next);
    if (browse?.via === 'playwright') used.playwright = true;
    if (browse?.via === 'fetch') used.fetch = true;
    if (browse?.ok) {
      Object.assign(row, LEADS.gateCandidate(row, contacts));
      filledN += 1;
    } else {
      row.phone = '';
      row.email = '';
      row.address = '';
      row.status = 'skipped';
      row.reason = 'Could not open the cited page. Not kept.';
      row.fillError = browse?.error || 'Browse failed';
    }
  }
  const at = new Date().toISOString();
  for (const row of gated) {
    const id = leadId('CAN-');
    saveLeadCandidate({ ...row, id, sessionId: session.id, createdAt: at, updatedAt: at });
  }
  session.status = 'ready';
  session.used = used;
  session.note = engineNote || (gated.length ? `${gated.length} public leads. Accept only what you will call.` : 'Nothing public matched. Paste company URLs and hunt again.');
  session.updatedAt = at;
  dbState.docs['leads/sessions/' + session.id] = session;
  saveDbNow();
  return packLeadSession(session.id);
}

async function handleLeads(req, res, pathname, method) {
  const rest = pathname.slice('/api/leads'.length) || '/';
  if ((rest === '/' || rest === '') && method === 'GET') {
    const sessions = listLeadSessions().map((s) => LEADS.packSession(s, listLeadCandidates(s.id)));
    return sendJson(res, 200, {
      sessions,
      playwright: true,
      perplexity: !!process.env.PERPLEXITY_API_KEY,
      note: 'Leads need a public source. Playwright fills missing phone/email from that page. DNC still wins.',
    });
  }
  if ((rest === '/' || rest === '') && method === 'POST') {
    const body = await readJsonBody(req);
    const brief = String(body.brief || '').trim();
    const urls = (Array.isArray(body.urls) ? body.urls : String(body.urls || '').split(/\s+/)).map((u) => String(u || '').trim()).filter((u) => LEADS.isHttpUrl(u));
    if (!brief && !urls.length) return sendJson(res, 400, { error: 'Write a brief (city + who to find) or paste public company URLs.' });
    const id = leadId('SES-');
    const at = new Date().toISOString();
    const session = {
      id,
      brief: brief || 'Public company URLs pasted by Polar',
      city: String(body.city || 'Palatine, IL').trim().slice(0, 80),
      urls,
      status: 'draft',
      createdAt: at,
      updatedAt: at,
      note: 'Hunt has not run yet.',
    };
    dbState.docs['leads/sessions/' + id] = session;
    saveDbNow();
    if (body.run !== false) {
      session.status = 'running';
      dbState.docs['leads/sessions/' + id] = session;
      saveDbNow();
      try { return sendJson(res, 200, { ok: true, ...(await runLeadHunt(session)) }); }
      catch (e) { return sendJson(res, 500, { error: e.message || 'Hunt failed' }); }
    }
    return sendJson(res, 200, { ok: true, ...packLeadSession(id) });
  }
  const one = rest.match(/^\/([^/]+)$/);
  if (one && method === 'GET') {
    const packed = packLeadSession(one[1]);
    if (!packed) return sendJson(res, 404, { error: 'Lead session not found' });
    return sendJson(res, 200, packed);
  }
  const runR = rest.match(/^\/([^/]+)\/run$/);
  if (runR && method === 'POST') {
    const session = dbState.docs['leads/sessions/' + runR[1]];
    if (!session) return sendJson(res, 404, { error: 'Lead session not found' });
    session.status = 'running';
    session.updatedAt = new Date().toISOString();
    dbState.docs['leads/sessions/' + session.id] = session;
    saveDbNow();
    try { return sendJson(res, 200, { ok: true, ...(await runLeadHunt(session)) }); }
    catch (e) { return sendJson(res, 500, { error: e.message || 'Hunt failed' }); }
  }
  const fillR = rest.match(/^\/([^/]+)\/candidates\/([^/]+)\/fill$/);
  if (fillR && method === 'POST') {
    const row = dbState.docs['leads/candidates/' + fillR[2]];
    if (!row || row.sessionId !== fillR[1]) return sendJson(res, 404, { error: 'Candidate not found' });
    const { row: next, browse } = await LEADS.fillCandidate(row);
    const gated = LEADS.gateCandidate(next, crmContactsForLeads());
    const saved = saveLeadCandidate({ ...row, ...gated, updatedAt: new Date().toISOString(), fillError: browse?.ok ? '' : (browse?.error || '') });
    saveDbNow();
    return sendJson(res, 200, { ok: true, via: browse?.via || '', candidate: saved, browse: { ok: !!browse?.ok, error: browse?.error || '', url: browse?.url || '' } });
  }
  const accR = rest.match(/^\/([^/]+)\/candidates\/([^/]+)\/accept$/);
  if (accR && method === 'POST') {
    const row = dbState.docs['leads/candidates/' + accR[2]];
    if (!row || row.sessionId !== accR[1]) return sendJson(res, 404, { error: 'Candidate not found' });
    if (row.status === 'dnc') return sendJson(res, 409, { error: 'Do-not-contact. This number is not booked.', code: 'DNC' });
    if (row.status === 'duplicate' && row.matchId) return sendJson(res, 200, { ok: true, already: true, contactId: row.matchId });
    if (LEADS.digits(row.phone).length < 10) return sendJson(res, 400, { error: 'Need a public phone before Accept. Fill from the source page, or skip.' });
    const gated = LEADS.gateCandidate(row, crmContactsForLeads());
    if (gated.status === 'dnc') return sendJson(res, 409, { error: 'Do-not-contact. This number is not booked.', code: 'DNC' });
    if (gated.status === 'duplicate' && gated.matchId) {
      row.status = 'duplicate';
      row.matchId = gated.matchId;
      saveLeadCandidate(row);
      saveDbNow();
      return sendJson(res, 200, { ok: true, already: true, contactId: gated.matchId });
    }
    let rec;
    try {
      rec = CRM._internal.createContact(dbState, {
        firstName: row.firstName || '',
        lastName: row.lastName || '',
        title: row.title || '',
        role: row.role || 'property_manager',
        company: row.company,
        phone: row.phone,
        email: row.email,
        address: row.address,
        city: row.city || 'Palatine',
        state: row.state || 'IL',
        tags: ['Leads'],
        source: 'leads_session',
        assignedTo: 'u_setter',
      });
    } catch (e) {
      const code = e.code || '';
      if (code === 'DNC' || /do-not-contact/i.test(e.message || '')) {
        row.status = 'dnc';
        row.reason = 'Do-not-contact. This number is not booked.';
        saveLeadCandidate(row);
        saveDbNow();
        return sendJson(res, 409, { error: row.reason, code: 'DNC' });
      }
      return sendJson(res, e.status || 500, { error: e.message || 'Could not create contact' });
    }
    if (rec.source !== 'leads_session') {
      row.status = 'duplicate';
      row.matchId = rec.id;
      row.updatedAt = new Date().toISOString();
      saveLeadCandidate(row);
      saveDbNow();
      return sendJson(res, 200, { ok: true, already: true, contactId: rec.id });
    }
    row.status = 'accepted';
    row.contactId = rec.id;
    row.updatedAt = new Date().toISOString();
    saveLeadCandidate(row);
    CRM.recordEvent(dbState, {
      kind: 'lead',
      contactId: rec.id,
      text: `Lead accepted from session · ${row.company} · ${row.sourceUrl || ''}`.slice(0, 240),
      href: '/#/contacts/' + rec.id,
    });
    saveDbNow();
    return sendJson(res, 200, { ok: true, contactId: rec.id, candidate: row });
  }
  const skipR = rest.match(/^\/([^/]+)\/candidates\/([^/]+)\/skip$/);
  if (skipR && method === 'POST') {
    const row = dbState.docs['leads/candidates/' + skipR[2]];
    if (!row || row.sessionId !== skipR[1]) return sendJson(res, 404, { error: 'Candidate not found' });
    row.status = 'skipped';
    row.reason = 'Skipped by Polar';
    row.updatedAt = new Date().toISOString();
    saveLeadCandidate(row);
    saveDbNow();
    return sendJson(res, 200, { ok: true, candidate: row });
  }
  return sendJson(res, 404, { error: 'Unknown leads route' });
}

async function handleAssetRecut(req, res, id) {
  const doc = dbState.docs[`assets/${id}`];
  if (!doc) return sendJson(res, 404, { error: 'Asset not found', assetId: id });
  const ap0 = dbState.docs[`approvals/${id}`];
  if (ap0?.decision === 'discarded') return sendJson(res, 409, { error: 'Discarded pieces are not recut.' });
  const body = await readJsonBody(req);
  const latest = dbState.docs['network/latest'] || {};
  const fromReview = (latest.pieces || []).find((p) => p.assetId === id) || {};
  const issues = Array.isArray(body.issues) && body.issues.length ? body.issues.map(String) : (fromReview.issues || []);
  const lowViewed = !!(latest.ranked?.low || []).includes(id) || body.lowViewed === true;
  const plan = NET.recutPlan({ ...fromReview, issues, title: doc.title }, { lowViewed });
  if (!plan.canRecut) {
    return sendJson(res, 400, { error: 'No recut notes for this piece. Run Network reviewer, or this open is already clean.' });
  }
  const at = new Date().toISOString();
  doc.promptSpec = NET.mergeRecutFields(doc.promptSpec || {}, plan);
  doc.brief = { ...(doc.brief || {}), request: NET.mergeRecutBrief(doc.brief?.request || '', plan) };
  doc.recut = { at, issues: plan.issues, lowViewed: plan.lowViewed, from: latest.id || '', note: plan.note, fields: Object.keys(plan.fields) };
  doc.version = (doc.version || 1) + 1;
  doc.updatedAt = at;
  doc.reviewRequested = false;
  if (ap0 && ap0.decision === 'approved') {
    dbState.docs[`approvals/${id}`] = {
      ...ap0,
      decision: 'changes_requested',
      note: 'Recut from network reviewer. New art needs approval. Nothing posts until you approve again.',
      at,
      by: 'polar-recut',
    };
  }
  dropAssetFromQueue(id);
  const memId = 'MEM-' + Date.now().toString(36).toUpperCase();
  dbState.docs['memory/' + memId] = {
    kind: 'network',
    assetId: id,
    title: doc.title || id,
    text: `Recut queued: ${doc.title || id}. ${plan.note} ${plan.brief}`.slice(0, 500),
    auto: true,
    at,
    by: 'polar-recut',
  };
  try {
    CRM.recordEvent(dbState, { kind: 'studio', text: 'Recut from reviewer: ' + (doc.title || id), href: '/#/marketing/' + id });
  } catch { /* */ }
  saveDbNow();
  return sendJson(res, 200, { ok: true, recut: doc.recut, plan, asset: packAsset(id) });
}

// ───────── Prompt direction API: per-asset media overrides, never the approved copy
function promptDirectionOf(id, doc) {
  const spec = doc.promptSpec || {};
  const asset = { ...doc, id };
  const eff = effectivePromptSpec(asset);
  return {
    assetId: id,
    title: doc.title || '',
    type: doc.type || '',
    version: doc.version || 1,
    approved: (() => { const ap = dbState.docs[`approvals/${id}`]; return !!(ap && ap.decision === 'approved' && ap.hash === contentHash(doc)); })(),
    fields: PROMPT_FIELDS.map((f) => ({
      key: f.key, group: f.group,
      label: f.es[0], labelEn: f.en[0], explains: f.es[1], explainsEn: f.en[1],
      value: spec[f.key] ?? null, custom: f.key in spec, effective: eff[f.key] ?? '', houseDefault: HOUSE_SPEC[f.key] ?? null, maxLength: f.max || 1200,
    })),
    promptSpec: spec,
    enginePrompt: mediaPromptOf(asset),
  };
}

function assetThumb(d) {
  const img = (d.images || []).find((i) => i.kind === 'image' && i.status === 'final') || (d.images || []).find((i) => i.kind === 'image');
  return img ? '/_blob/' + img.id : null;
}

function packAsset(id) {
  const doc = dbState.docs[`assets/${id}`];
  if (!doc) return null;
  const asset = { ...doc, id };
  const ap = dbState.docs[`approvals/${id}`];
  const hash = contentHash(asset);
  const approved = !!(ap && ap.decision === 'approved' && ap.hash === hash);
  const discarded = ap?.decision === 'discarded';
  const queued = ((dbState.docs['config/postingQueue'] || {}).items || []).some((x) => x.assetId === id);
  const sections = Object.fromEntries((doc.sections || []).map((s) => [s.key, s.value]));
  const dists = Object.entries(dbState.docs)
    .filter(([k, v]) => k.startsWith('distribution/') && v.assetId === id)
    .map(([k, v]) => ({ id: k.slice('distribution/'.length), ...v }))
    .sort((a, b) => (a.at < b.at ? 1 : -1));
  const last = dists[0];
  const imageUrl = assetThumb(doc);
  const videoUrl = doc.videoUrl || null;
  let status = 'draft';
  if (discarded) status = 'discarded';
  else if (doc.recut && !approved) status = 'recut';
  else if (last && last.delivered) status = last.status === 'published' ? 'published' : 'handed_off';
  else if (queued && approved) status = 'queued';
  else if (approved) status = 'ready';
  else if (!imageUrl && !videoUrl) status = 'plan';
  else if (doc.reviewRequested) status = 'review';
  return {
    id,
    title: doc.title || id,
    type: doc.type || '',
    variant: doc.variant || '',
    channel: LIVE_CHANNELS.includes(String(doc.channel || '').toLowerCase()) ? String(doc.channel).toLowerCase() : 'instagram',
    audience: doc.audience || '',
    service: doc.service || '',
    memorable: doc.memorable || '',
    version: doc.version || 1,
    updatedAt: doc.updatedAt || '',
    reviewRequested: !!doc.reviewRequested,
    approved,
    discarded,
    queued: !!(queued && approved && !(last && last.delivered)),
    status,
    approval: ap || null,
    headline: sections.headline || '',
    captions: (() => {
      const posts = splitSocialPosts(sections.posts);
      return {
        instagram: sections.caption_instagram || posts[0] || '',
        tiktok: sections.caption_tiktok || posts[1] || posts[0] || '',
        youtube: sections.caption_youtube || posts[2] || posts[0] || '',
      };
    })(),
    cta: sections.cta || '',
    imageUrl,
    videoUrl,
    planned: !imageUrl && !videoUrl,
    audioUrl: doc.audioUrl || null,
    lastDispatch: last ? { status: last.status, channel: last.channel, note: last.note, at: last.at } : null,
    governance: govSummary(asset),
    enginePrompt: mediaPromptOf(asset),
    promptSpec: doc.promptSpec || {},
    referenceFileId: doc.referenceFileId || '',
    recut: doc.recut || null,
    briefRequest: (doc.brief && doc.brief.request) || '',
    architect: doc.architect || null,
    gate: doc.gate || null,
    parentId: doc.parentId || '',
    locks: Array.isArray(doc.promptLocks) ? doc.promptLocks : [],
    history: Object.fromEntries(Object.entries(doc.promptHistory || {}).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0])),
  };
}

function listAssetsBrief(q = '', limit = 25) {
  const needle = String(q || '').trim().toLowerCase();
  return Object.entries(dbState.docs)
    .filter(([k]) => /^assets\/[^/]+$/.test(k))
    .map(([k, d]) => ({ id: k.slice('assets/'.length), title: d.title || k, type: d.type || '', updatedAt: d.updatedAt || '' }))
    .filter((a) => !needle || a.title.toLowerCase().includes(needle) || a.id.toLowerCase().includes(needle) || a.type.toLowerCase().includes(needle))
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
    .slice(0, Math.max(1, Math.min(100, Number(limit) || 25)))
    .map((a) => packAsset(a.id))
    .filter(Boolean);
}

function pickArchitectFields(reply) {
  const r = reply && typeof reply === 'object' ? reply : {};
  const inner = r.fields || r.reply?.fields || r.data?.fields || r.json?.fields || r.promptSpec || r.patchFields || r.proposedPreview;
  if (inner && typeof inner === 'object' && !Array.isArray(inner)) return inner;
  if (PROMPT_KEYS.some((k) => r[k])) {
    const out = {};
    for (const k of PROMPT_KEYS) if (r[k] != null && String(r[k]).trim()) out[k] = r[k];
    return Object.keys(out).length ? out : null;
  }
  const log = r.changes || r.changeLog;
  if (Array.isArray(log) && log.length) {
    const out = {};
    for (const row of log) {
      if (!row || !PROMPT_KEYS.includes(row.key)) continue;
      if (row.value != null && String(row.value).trim()) out[row.key] = row.value;
    }
    if (Object.keys(out).length) return out;
  }
  return null;
}

function rememberArchitect(assetId, result) {
  const fresh = dbState.docs[`assets/${assetId}`];
  if (!fresh) return result;
  fresh.architect = {
    ok: !!result?.ok,
    via: result?.via || 'none',
    at: new Date().toISOString(),
    error: result?.error || '',
    summary: result?.summary || '',
  };
  saveDbNow();
  return fresh.architect;
}

function setAssetSection(doc, key, value) {
  const sections = Array.isArray(doc.sections) ? [...doc.sections] : [];
  const i = sections.findIndex((s) => s.key === key);
  const row = { key, value: String(value ?? '').slice(0, 4000) };
  if (i >= 0) sections[i] = { ...sections[i], ...row };
  else sections.push(row);
  doc.sections = sections;
}

function captionKeyOf(channel) {
  const ch = normalizeChannel(channel || 'instagram');
  return ch === 'tiktok' ? 'caption_tiktok' : ch === 'youtube' ? 'caption_youtube' : 'caption_instagram';
}

function pushHistory(doc, key, value) {
  if (!key) return;
  const hist = { ...(doc.promptHistory || {}) };
  const stack = Array.isArray(hist[key]) ? hist[key].slice() : [];
  const next = String(value ?? '');
  if (stack[stack.length - 1] === next) return;
  stack.push(next);
  hist[key] = stack.slice(-5);
  doc.promptHistory = hist;
}

function undoHistory(doc, key) {
  const hist = { ...(doc.promptHistory || {}) };
  const stack = Array.isArray(hist[key]) ? hist[key].slice() : [];
  if (!stack.length) return null;
  const prev = stack.pop();
  hist[key] = stack;
  doc.promptHistory = hist;
  return prev;
}

function lockedKeysOf(doc, extra = []) {
  const locks = [...(Array.isArray(doc.promptLocks) ? doc.promptLocks : []), ...(Array.isArray(extra) ? extra : [])];
  return [...new Set(locks.filter((k) => PROMPT_KEYS.includes(k)))];
}

function freezeSpec(doc, keys) {
  const spec = effectivePromptSpec({ ...doc, id: doc.id });
  const out = {};
  for (const k of keys) if (spec[k]) out[k] = spec[k];
  return out;
}

function buildArchitectInstruction(doc, opts = {}) {
  const brief = String(opts.brief || doc.brief?.request || doc.title || '').trim();
  const keep = lockedKeysOf(doc, opts.keep);
  const keys = (opts.keys || []).filter((k) => PROMPT_KEYS.includes(k));
  const intent = opts.intent || 'plan';
  const current = effectivePromptSpec({ ...doc, id: doc.id });
  const lockLine = keep.length ? `LOCKED — do not change: ${keep.join(', ')}.` : 'No fields are locked.';
  const house = `Supreme Roofing LLC, Palatine IL, license #104.018326. Offer: Free Commercial Roof Inspection & Photo Report. Never put lettering, logos, URLs or badges in photo fields. No insurance payouts, no waived deductibles, no free roof. No invented jobs or reviews.`;
  if (intent === 'field' && keys[0]) {
    const k = keys[0];
    const distinct = opts.another ? 'Write a DISTINCT alternative. Do not paraphrase. Change hour, angle, focal detail or weather while staying on the same roof system and brief.' : 'Refresh this field: tighter, more specific commercial-roof photography direction. Keep the same roof system as the brief.';
    return `${house}

DIRECTOR BRIEF
${brief}

Rewrite ONLY "${k}" (${k}) on piece "${doc.title || ''}". ${lockLine}
Current ${k}:
${current[k] || '(empty)'}

${distinct}
Return the full 14-field JSON but only ${k} may change.`;
  }
  if (intent === 'new-take') {
    return `${house}

DIRECTOR BRIEF
${brief}

NEW TAKE of "${opts.siblingTitle || doc.title || 'the current piece'}".
Do not repeat this subject: ${String(opts.siblingSubject || current.subject || '').slice(0, 400)}
Pick a clearly different commercial-roof focal point that still serves the brief (drain vs seam vs curb vs parapet vs freeze-thaw vs metal lap — whichever this piece did not already own). ${lockLine}
Fill every photo field. headline<=110, cta<=52, kicker<=40, voice<=620.`;
  }
  if (intent === 'another' || intent === 'refresh') {
    return `${house}

DIRECTOR BRIEF
${brief}

${intent === 'another' ? 'NEW PLAN on this piece: a clearly different creative angle from the current 14 fields.' : 'Refresh all UNLOCKED 14 fields. Tighter commercial-roof direction. Do not fall back to a generic dusk TPO house default.'}
${lockLine}
Current fields:
${JSON.stringify(current, null, 2)}`;
  }
  return brief;
}

async function handleAssetPatch(req, res, id) {
  const doc = dbState.docs[`assets/${id}`];
  if (!doc) return sendJson(res, 404, { error: 'Asset not found', assetId: id });
  const body = await readJsonBody(req);
  if (body.undo) {
    const key = String(body.undo);
    const prev = undoHistory(doc, key);
    if (prev == null) return sendJson(res, 400, { error: 'Nothing to undo on that field' });
    if (PROMPT_KEYS.includes(key)) doc.promptSpec = mergePromptSpec(doc.promptSpec, { [key]: prev });
    else if (key.startsWith('caption_')) setAssetSection(doc, key, prev);
    else if (key === 'memorable') doc.memorable = String(prev).slice(0, 400);
    doc.updatedAt = new Date().toISOString();
    saveDbNow();
    return sendJson(res, 200, { ok: true, undone: key, asset: packAsset(id) });
  }
  if (body.lock) {
    const key = String(body.lock);
    if (!PROMPT_KEYS.includes(key)) return sendJson(res, 400, { error: 'Unknown field', accepted: PROMPT_KEYS });
    const locks = new Set(Array.isArray(doc.promptLocks) ? doc.promptLocks : []);
    if (body.on === false) locks.delete(key);
    else locks.add(key);
    doc.promptLocks = [...locks];
  }
  if (body.caption != null || body.captions) {
    const ch = normalizeChannel(body.channel || doc.channel || 'instagram');
    const text = body.caption != null ? String(body.caption) : String((body.captions || {})[ch] || '');
    const key = captionKeyOf(ch);
    setAssetSection(doc, key, text);
  }
  if (body.memorable != null) doc.memorable = String(body.memorable).slice(0, 400);
  if (body.brief != null) {
    doc.brief = { ...(doc.brief || {}), request: String(body.brief).slice(0, 4000) };
    doc.briefRequest = doc.brief.request;
  }
  if (body.title != null && String(body.title).trim()) doc.title = String(body.title).slice(0, 160);
  doc.updatedAt = new Date().toISOString();
  saveDbNow();
  return sendJson(res, 200, { ok: true, asset: packAsset(id) });
}

function seedPromptSpecFromSections(doc) {
  const spec = { ...(doc.promptSpec || {}) };
  for (const k of PROMPT_KEYS) {
    if (spec[k]) continue;
    const v = ((doc.sections || []).find((s) => s.key === k) || {}).value;
    if (v) spec[k] = String(v).slice(0, 1200);
  }
  const vis = ((doc.sections || []).find((s) => s.key === 'visual_direction') || {}).value;
  if (vis && !spec.subject) spec.subject = String(vis).slice(0, 1200);
  doc.promptSpec = spec;
}

function snapshotKeys(doc, keys) {
  const spec = effectivePromptSpec({ ...doc, id: doc.id });
  for (const k of keys) pushHistory(doc, k, spec[k] || '');
}

function applyArchitectFields(assetId, fields, opts = {}) {
  const fresh = dbState.docs[`assets/${assetId}`];
  if (!fresh || !fields || typeof fields !== 'object') return;
  const keep = lockedKeysOf(fresh, opts.keep);
  const only = (opts.keys || []).filter((k) => PROMPT_KEYS.includes(k));
  const before = { ...(fresh.promptSpec || {}) };
  const incoming = { ...fields };
  for (const k of keep) delete incoming[k];
  if (only.length) {
    const slim = {};
    for (const k of only) if (incoming[k] != null) slim[k] = incoming[k];
    fresh.promptSpec = mergePromptSpec(before, slim);
  } else {
    fresh.promptSpec = mergePromptSpec(before, incoming);
    const frozen = freezeSpec({ ...fresh, promptSpec: before }, keep);
    if (Object.keys(frozen).length) fresh.promptSpec = mergePromptSpec(fresh.promptSpec, frozen);
  }
  saveDbNow();
}

async function runPromptArchitect(assetId, instruction, opts = {}) {
  const doc = dbState.docs[`assets/${assetId}`];
  if (!doc) return { ok: false, via: 'none' };
  seedPromptSpecFromSections(doc);
  const keep = lockedKeysOf(doc, opts.keep);
  const only = (opts.keys || []).filter((k) => PROMPT_KEYS.includes(k));
  const changing = only.length ? only : PROMPT_KEYS.filter((k) => !keep.includes(k));
  snapshotKeys(doc, changing);
  saveDbNow();
  const frozen = freezeSpec(doc, keep);
  const url = String(process.env.PROMPT_WEBHOOK_URL || '').trim();
  if (url) {
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instruction,
          assetId,
          render: 'none',
          source: 'studio-marketing',
          intent: opts.intent || 'plan',
          keys: only,
          keep,
          fields: frozen,
        }),
        signal: AbortSignal.timeout(180000),
      });
      const text = await r.text();
      let reply = {};
      try { reply = text ? JSON.parse(text) : {}; } catch { reply = {}; }
      if (Array.isArray(reply)) reply = reply[0] || {};
      applyArchitectFields(assetId, pickArchitectFields(reply), { keep, keys: only });
      const n8nOk = r.ok && reply.ok !== false && reply.status !== 'blocked_by_guardrails';
      if (n8nOk) {
        const summary = reply.summaryEs || reply.summary || reply.reply?.summaryEs || '';
        noteThought('prompt-architect', 'architect.n8n', assetId, { summary, instruction: String(instruction || '').slice(0, 180) });
        return rememberArchitect(assetId, { ok: true, via: 'n8n', summary });
      }
      throw new Error(reply.error || reply.summaryEs || `Prompt Architect HTTP ${r.status}`);
    } catch (e) {
      console.warn('[prompt-architect n8n]', e.message);
      noteThought('prompt-architect', 'architect.n8n-miss', assetId, { note: e.message });
      dbState.docs[`assets/${assetId}`].architect = { ok: false, via: 'n8n-miss', at: new Date().toISOString(), error: e.message };
    }
  }
  const current = effectivePromptSpec({ ...doc, id: assetId });
  const out = await callHandler(handleAiJson, {
    fn: 'promptArchitect',
    temperature: opts.intent === 'another' || opts.another ? 0.75 : 0.3,
    prompt: `You are the 14-field Prompt Architect for Supreme Roofing LLC (Palatine IL, license #104.018326).
Write photography direction for a commercial roofing advertisement. No insurance payouts, no waived deductibles, no free roof. Offer is "Free Commercial Roof Inspection & Photo Report". Never put lettering in the photograph.

${mindContext('prompts')}

INSTRUCTION FROM DIRECTOR
${instruction}

LOCKED FIELDS (copy unchanged)
${JSON.stringify(frozen, null, 2)}

CURRENT FIELDS
${JSON.stringify(current, null, 2)}

Return ONLY JSON:
{"fields":{"subject":"...","environment":"...","roofing":"...","composition":"...","camera":"...","lighting":"...","color":"...","texture":"...","space":"...","negatives":"one exclusion per line starting with No","headline":"...","cta":"...","kicker":"...","voice":"..."},"summaryEs":"2 frases en español"}

Photography values in precise English. Fill every photo field from the instruction — do not leave a generic dusk TPO house default if the director asked for something else. headline<=110, cta<=52, kicker<=40, voice<=620.
space: name an empty area of membrane or sky only. Never write the words logo, badge, website, URL, lettering or brand in any photo field. Those belong on the later overlay, not in the photograph.`,
  });
  const data = out.json?.data || {};
  const fields = data.fields && typeof data.fields === 'object' ? data.fields : data;
  if (out.status < 400 && fields && typeof fields === 'object') {
    applyArchitectFields(assetId, fields, { keep, keys: only });
    noteThought('prompt-architect', 'architect.engine', assetId, { summary: data.summaryEs || '', note: 'n8n did not answer; local engine filled the 14 fields' });
    return rememberArchitect(assetId, { ok: true, via: 'engine', summary: data.summaryEs || '' });
  }
  return rememberArchitect(assetId, { ok: false, via: 'seed' });
}

async function runCaptionArchitect(assetId, opts = {}) {
  const doc = dbState.docs[`assets/${assetId}`];
  if (!doc) return { ok: false, via: 'none' };
  const channel = normalizeChannel(opts.channel || doc.channel || 'instagram');
  const key = captionKeyOf(channel);
  const sections = Object.fromEntries((doc.sections || []).map((s) => [s.key, s.value]));
  const currentCap = sections[key] || sections.posts || '';
  pushHistory(doc, key, currentCap);
  if (doc.memorable) pushHistory(doc, 'memorable', doc.memorable);
  saveDbNow();
  const spec = effectivePromptSpec({ ...doc, id: assetId });
  const another = opts.intent === 'another' || opts.another;
  const out = await callHandler(handleAiJson, {
    fn: 'captionArchitect',
    temperature: another ? 0.8 : 0.35,
    prompt: `You write Instagram/TikTok/YouTube captions for Supreme Roofing LLC (Palatine IL, license #104.018326).
Offer: Free Commercial Roof Inspection & Photo Report. Never insurance payouts, waived deductibles, free roofs, invented jobs, reviews or revenue.
Channel: ${channel}.
Brief: ${doc.brief?.request || doc.title || ''}
Headline: ${spec.headline || ''}
CTA: ${spec.cta || ''}
Memorable: ${doc.memorable || ''}
Current caption: ${currentCap || '(empty)'}
${another ? 'Write a DISTINCT caption. Do not paraphrase the current one.' : 'Refresh the caption: tighter, more specific, still the same roof story.'}
English. 80–420 characters. No hashtag spam (max 3). End with the Palatine phone (847) 787-7363 or the offer, not both stacked.

Return ONLY JSON: {"caption":"...","memorable":"one sentence"}`,
  });
  const data = out.json?.data || {};
  const caption = String(data.caption || data.text || '').trim();
  if (out.status >= 400 || !caption) return { ok: false, via: out.json?.provider || 'none', error: out.json?.error || 'Caption architect did not write' };
  setAssetSection(doc, key, caption.slice(0, 2200));
  if (data.memorable) doc.memorable = String(data.memorable).slice(0, 400);
  doc.updatedAt = new Date().toISOString();
  saveDbNow();
  return { ok: true, via: out.json?.provider || 'engine', caption: caption.slice(0, 2200) };
}

async function handleNewTake(req, res, id) {
  const src = dbState.docs[`assets/${id}`];
  if (!src) return sendJson(res, 404, { error: 'Asset not found', assetId: id });
  const body = await readJsonBody(req).catch(() => ({}));
  const brief = String(body.instruction || body.request || src.brief?.request || src.title || '').trim();
  if (!brief) return sendJson(res, 400, { error: 'Write the brief first' });
  const newId = newAssetId();
  saveAssetServer({
    id: newId,
    type: src.type || 'visual',
    variant: src.variant || '',
    title: `${src.title || 'Piece'} — new take`,
    audience: src.audience || 'property_manager',
    service: src.service || 'inspection',
    channel: normalizeChannel(src.channel || 'instagram'),
    parentId: id,
    origin: 'take',
    generatedBy: 'prompt-architect',
    brief: { ...(src.brief || {}), request: brief },
    sections: [],
    promptSpec: {},
    promptLocks: [],
    reviewRequested: true,
    memorable: '',
    tags: ['desk', 'take'],
  }, `New take from ${id}`);
  const instruction = buildArchitectInstruction(dbState.docs[`assets/${newId}`], {
    intent: 'new-take',
    brief,
    siblingTitle: src.title,
    siblingSubject: (src.promptSpec || {}).subject,
  });
  const architect = await runPromptArchitect(newId, instruction, { intent: 'new-take' });
  await runCaptionArchitect(newId, { intent: 'refresh', channel: src.channel }).catch(() => {});
  const fresh = dbState.docs[`assets/${newId}`];
  const headline = (fresh?.promptSpec || {}).headline;
  if (headline && fresh) {
    fresh.title = String(headline).slice(0, 110);
    saveDbNow();
  }
  return sendJson(res, 200, { ok: !!architect.ok, architect, asset: packAsset(newId), parentId: id });
}

async function handleDeskRun(req, res, preBody) {
  const body = preBody || await readJsonBody(req);
  const request = String(body.request || '').trim();
  if (!request) return sendJson(res, 400, { error: 'Write what you want to produce.' });
  const asked = String(body.channel || 'instagram').toLowerCase();
  if (['linkedin', 'facebook', 'telegram'].includes(asked)) return sendJson(res, 400, { error: 'Channel retired. Instagram, TikTok or YouTube only.' });
  const channel = normalizeChannel(asked);
  const kind = body.kind === 'mp4' || channel === 'youtube' ? 'mp4' : 'png';
  const ratio = body.ratio || (kind === 'mp4' ? '9:16' : '4:5');
  const existingId = String(body.assetId || '').trim();
  let produced = { assetId: existingId };
  let id = existingId;
  if (!id || !dbState.docs[`assets/${id}`]) {
    produced = await runEngineFunction({
      fn: 'produce',
      request,
      type: body.type || 'visual',
      channel,
      requestReview: true,
      critique: body.critique === true,
      tags: [channel, 'desk'],
    });
    id = produced.assetId;
    if (!id) return sendJson(res, 500, { error: 'The engine did not save the piece.', produced });
  }
  const doc = dbState.docs[`assets/${id}`];
  if (doc) {
    doc.channel = channel;
    if (body.referenceFileId) doc.referenceFileId = String(body.referenceFileId);
    doc.brief = { ...(doc.brief || {}), request };
    saveDbSoon();
  }
  let architect = { ok: false, via: 'none' };
  try {
    architect = await runPromptArchitect(id, request, { intent: 'plan' });
  } catch (e) {
    architect = { ok: false, via: 'error', error: e.message };
  }
  try {
    const capKey = captionKeyOf(channel);
    const hasCap = (((dbState.docs[`assets/${id}`] || {}).sections || []).find((s) => s.key === capKey) || {}).value;
    if (!hasCap) await runCaptionArchitect(id, { intent: 'refresh', channel });
  } catch { /* caption is optional on plan */ }
  const mode = body.mode === 'plan' || body.render === 'none' ? 'plan' : 'build';
  try {
    CRM.recordEvent(dbState, {
      kind: 'studio',
      text: (mode === 'plan' ? 'Plan: ' : 'Produce: ') + request.slice(0, 180),
      href: '/#/marketing/' + id,
    });
    saveDbNow();
  } catch { /* */ }
  const blocked = !!(produced.governance && produced.governance.blocks > 0);
  if (mode === 'plan') {
    return sendJson(res, 200, {
      ok: true, mode: 'plan', blocked, produced, architect, asset: packAsset(id),
      ask: 'Switch to Build to compose art.',
    });
  }
  const fresh = dbState.docs[`assets/${id}`];
  const payload = mediaPayloadOf({ ...fresh, id }, kind, {
    ratio,
    imageProvider: body.provider || 'photoreal_ai',
    referenceFileId: body.referenceFileId || fresh.referenceFileId || '',
  });
  const out = await callHandler(kind === 'mp4' ? handleVideoGenerate : handleMediaGenerate, payload);
  if (out.status >= 400) {
    return sendJson(res, 200, {
      ok: false, mode: 'build', blocked, produced, architect,
      error: out.json.error || (blocked ? 'Copy is in review and render failed.' : 'Render failed.'),
      asset: packAsset(id),
    });
  }
  await runQualityGate(id, 'all').catch(() => {});
  return sendJson(res, 200, {
    ok: true, mode: 'build', blocked, produced, architect, render: out.json, asset: packAsset(id),
    error: blocked ? 'Copy is in review for claims. Art still composed.' : undefined,
  });
}

// Runs an existing media handler in-process and returns its JSON instead of writing it to a socket.
async function callHandler(handler, body) {
  let status = 200, raw = '';
  const res = { writeHead: (s) => { status = s; }, setHeader: () => {}, end: (b) => { raw = b ? String(b) : ''; } };
  await handler(null, res, body);
  let json = {}; try { json = JSON.parse(raw || '{}'); } catch { json = { raw }; }
  return { status, json };
}

function mediaFileOf(doc) {
  if (doc.videoUrl) {
    const stored = getStoredFileBuffer(doc.videoUrl);
    if (stored) return { path: stored.path, kind: 'video' };
  }
  const img = (doc.images || []).find((i) => i.kind === 'image' && i.status === 'final') || (doc.images || []).find((i) => i.kind === 'image');
  if (img?.id) {
    const stored = getStoredFileBuffer(img.id);
    if (stored) return { path: stored.path, kind: 'image' };
  }
  return null;
}

async function askCognitionJson(prompt, fn, temperature = 0.25) {
  const out = await callHandler(handleAiJson, { prompt, fn, temperature, source: 'cognition' });
  return { ok: out.status < 400, data: out.json?.data || {}, provider: out.json?.provider || '', error: out.json?.error || '' };
}

async function runQualityGate(assetId, which = 'all') {
  const doc = dbState.docs[`assets/${assetId}`];
  if (!doc) return { ok: false, error: 'Asset not found' };
  const packed = packAsset(assetId);
  const audit = auditFields(packed);
  let sight = doc.gate?.sight || { ok: true, issues: [], skipped: true };
  if (which === 'all' || which === 'sight') {
    const media = mediaFileOf(doc);
    sight = await sightMedia({ filePath: media?.path, ffmpegBin: FFMPEG_BIN, kind: media?.kind || 'image' });
  }
  let director = directorHeuristic(packed);
  if (which === 'all' || which === 'director') {
    const judged = await askCognitionJson(
      `${mindContext('director')}

PIECE
${JSON.stringify({ title: packed.title, brief: packed.briefRequest, headline: packed.headline || packed.promptSpec?.headline, cta: packed.cta || packed.promptSpec?.cta, caption: packed.captions, subject: packed.promptSpec?.subject, memorable: packed.memorable }, null, 2)}

HEURISTIC
${JSON.stringify(director)}

Return ONLY JSON: {"ok":true,"score":0-100,"hook":"...","leadWant":"...","viral":"...","scriptNote":"...","issues":[{"code":"...","severity":"block|warn","label":"..."}]}`,
      'director',
      0.35,
    );
    if (judged.ok && judged.data && typeof judged.data === 'object') {
      director = {
        ...director,
        ok: judged.data.ok !== false && director.ok,
        score: Number(judged.data.score) || director.score,
        hook: judged.data.hook || '',
        leadWant: judged.data.leadWant || director.lead,
        viral: judged.data.viral || director.viral,
        scriptNote: judged.data.scriptNote || '',
        issues: [...director.issues, ...(Array.isArray(judged.data.issues) ? judged.data.issues : [])],
        via: judged.provider || 'engine',
      };
    }
  }
  if (which === 'all' || which === 'auditor') {
    const judged = await askCognitionJson(
      `${mindContext('auditor')}

PIECE FIELDS
${JSON.stringify({ title: packed.title, brief: packed.briefRequest, promptSpec: packed.promptSpec, caption: packed.captions }, null, 2)}

HEURISTIC AUDIT
${JSON.stringify(audit)}

Return ONLY JSON: {"ok":true,"score":0-100,"issues":[{"code":"...","severity":"block|warn","label":"..."}],"summaryEs":"..."}`,
      'auditor',
      0.15,
    );
    if (judged.ok && judged.data && typeof judged.data === 'object') {
      audit.via = judged.provider || 'engine';
      audit.summaryEs = judged.data.summaryEs || '';
      if (Array.isArray(judged.data.issues)) audit.issues = [...audit.issues, ...judged.data.issues];
      if (judged.data.ok === false) audit.ok = false;
      if (Number(judged.data.score)) audit.score = Number(judged.data.score);
    }
  }
  const gate = mergeGate(audit, sight, director);
  doc.gate = gate;
  doc.updatedAt = new Date().toISOString();
  saveDbNow();
  return gate;
}

async function handleAssetRender(req, res, id) {
  const doc = dbState.docs[`assets/${id}`];
  if (!doc) return sendJson(res, 404, { error: 'Asset not found', assetId: id });
  const body = await readJsonBody(req);
  if (body.kind === 'none') return sendJson(res, 200, { ok: true, kind: 'none', assetId: id, skipped: true });
  if (body.referenceFileId) {
    doc.referenceFileId = String(body.referenceFileId);
    saveDbSoon();
  }
  const kind = body.kind === 'mp4' ? 'mp4' : 'png';
  const payload = mediaPayloadOf({ ...doc, id }, kind, { ratio: body.ratio, imageProvider: body.provider, referenceFileId: body.referenceFileId || doc.referenceFileId || '' });
  const out = await callHandler(kind === 'mp4' ? handleVideoGenerate : handleMediaGenerate, payload);
  if (out.status >= 400) return sendJson(res, out.status, { ok: false, kind, assetId: id, error: out.json.error || 'Render failed' });
  try {
    CRM.recordEvent(dbState, { kind: 'studio', text: 'Build: ' + (doc.title || id), href: '/#/marketing/' + id });
    saveDbNow();
  } catch { /* */ }
  const fresh = dbState.docs[`assets/${id}`] || {};
  const j = out.json || {};
  const local = `http://127.0.0.1:${port}`;
  const abs = (u) => (u ? (u.startsWith('http') ? u : local + u) : null);
  const gate = await runQualityGate(id, 'all').catch((e) => ({ ok: false, error: e.message }));
  return sendJson(res, 200, {
    ok: true, kind, assetId: id, title: fresh.title, prompt: payload.prompt, headline: payload.headline,
    mediaUrl: abs((j.video || j.file || {}).url), imageUrl: abs((j.poster || (kind === 'png' ? j.file : null) || {}).url),
    engine: j.engine || j.provider || '', studioUrl: `${local}/api/db`, gate,
  });
}

async function handlePromptDirection(req, res, method, id) {
  const docPath = `assets/${id}`;
  const doc = dbState.docs[docPath];
  if (!doc) return sendJson(res, 404, { error: 'Asset not found', assetId: id });
  if (method === 'GET') return sendJson(res, 200, promptDirectionOf(id, doc));
  if (method !== 'PATCH' && method !== 'PUT' && method !== 'POST') return sendJson(res, 405, { error: 'Use GET or PATCH' });
  const body = await readJsonBody(req);
  const explicit = body && typeof body.fields === 'object' && body.fields && !Array.isArray(body.fields);
  if (explicit && !Object.keys(body.fields).length) return sendJson(res, 200, { ...promptDirectionOf(id, doc), unchanged: true });
  const patch = sanitizePromptPatch(explicit ? body.fields : body);
  if (!Object.keys(patch).length) return sendJson(res, 400, { error: 'No known fields in body', accepted: PROMPT_KEYS });
  doc.promptSpec = mergePromptSpec(doc.promptSpec, patch);
  const at = new Date().toISOString();
  const evId = `ev_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  dbState.docs['audit/api'] = { lastAt: at };
  dbState.docs[`audit/api/events/${evId}`] = { at, by: 'api', action: 'prompt.direction', objectId: id, detail: { fields: Object.keys(patch) } };
  saveDbSoon();
  return sendJson(res, 200, promptDirectionOf(id, doc));
}

function applyCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-API-Key, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
}

function readApiKey(req) {
  const h = String(req.headers['x-api-key'] || '').trim();
  const b = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  return h || b;
}

function openCatalog(origin) {
  return {
    ok: true,
    name: 'Supreme Roofing Open API',
    version: '1.0',
    origin,
    auth: { header: 'X-API-Key', alias: 'Authorization: Bearer <key>', where: 'Connectors' },
    channels: ['instagram', 'tiktok', 'youtube'],
    timezone: 'America/Chicago',
    note: 'Produce, approve, publish and CRM talk to the live studio + n8n. No live SMS/email send. Public inspection form /book stays keyless.',
    endpoints: [
      { method: 'GET', path: '/api', auth: false, desc: 'This catalog' },
      { method: 'GET', path: '/api/v1', auth: false, desc: 'Same catalog' },
      { method: 'GET', path: '/api/v1/health', auth: false, desc: 'Ping + n8n reach' },
      { method: 'GET', path: '/api/v1/assets', auth: true, desc: 'Studio pieces' },
      { method: 'POST', path: '/api/v1/produce', auth: true, body: { request: 'string', channel: 'instagram|tiktok|youtube', kind: 'png|mp4' } },
      { method: 'POST', path: '/api/v1/approve', auth: true, body: { assetId: 'AST-…', approver: 'Polar' } },
      { method: 'POST', path: '/api/v1/publish', auth: true, body: { assetId: 'AST-…', channel: 'instagram|tiktok|youtube' } },
      { method: 'POST', path: '/api/v1/handoff', auth: true, body: { assetId: 'AST-…' } },
      { method: 'POST', path: '/api/v1/orchestrate', auth: true, body: { request: 'string', render: 'png|mp4|none' } },
      { method: 'GET', path: '/api/n8n/roster', auth: true, desc: 'Twelve minds + shared ecosystem brief' },
      { method: 'POST', path: '/api/n8n/audit', auth: true, body: { assetId: 'AST-…' }, desc: 'Quality auditor' },
      { method: 'POST', path: '/api/n8n/sight', auth: true, body: { assetId: 'AST-…' }, desc: 'Sight · OCR on the PNG/MP4' },
      { method: 'POST', path: '/api/n8n/director', auth: true, body: { assetId: 'AST-…' }, desc: 'Creative director (hook, scripts, lead-desire)' },
      { method: 'POST', path: '/api/n8n/gate', auth: true, body: { assetId: 'AST-…' }, desc: 'Auditor + Sight + Director' },
      { method: 'POST', path: '/api/n8n/learn', auth: true, body: { text: 'string', assetId: 'AST-…' }, desc: 'Meta observer principle' },
      { method: 'GET', path: '/api/v1/contacts', auth: true },
      { method: 'POST', path: '/api/v1/contacts', auth: true, body: { firstName: 'string', lastName: 'string', phone: 'string', email: 'string', address: 'string', city: 'string' } },
      { method: 'POST', path: '/api/v1/inspections', auth: true, body: { name: 'string', phone: 'string', email: 'string', address: 'string', city: 'string', access: 'string' } },
      { method: 'POST', path: '/api/v1/call', auth: true, body: { contactId: 'string', outcome: 'yes_inspection|callback|no_answer|voicemail|not_interested|wrong_number|do_not_contact', note: 'string', start: 'ISO' } },
      { method: 'GET', path: '/api/v1/pipeline', auth: true },
      { method: 'GET', path: '/api/v1/timeline?contactId=', auth: true, desc: 'Hilo unificado del contacto' },
      { method: 'GET', path: '/api/v1/events', auth: true, desc: 'Eventos del location' },
      { method: 'POST', path: '/api/v1/complete-inspection', auth: true, body: { appointmentId: 'string', note: 'string' } },
      { method: 'POST', path: '/api/v1/complete-task', auth: true, body: { taskId: 'string' } },
      { method: 'POST', path: '/api/v1/advance', auth: true, body: { contactId: 'string', to: 'report|quoted|won|lost' } },
    ],
    examples: {
      produce: `curl -s ${origin}/api/v1/produce -H "Content-Type: application/json" -H "X-API-Key: YOUR_KEY" -d "{\\"request\\":\\"commercial TPO for Palatine plaza\\",\\"channel\\":\\"instagram\\",\\"kind\\":\\"png\\"}"`,
      inspect: `curl -s ${origin}/api/v1/inspections -H "Content-Type: application/json" -H "X-API-Key: YOUR_KEY" -d "{\\"name\\":\\"Alex Rivera\\",\\"phone\\":\\"8475550199\\",\\"address\\":\\"100 Main\\",\\"city\\":\\"Palatine\\"}"`,
    },
  };
}

async function handleOpenV1(req, res, pathname, method, urlObj) {
  applyCors(res);
  if (method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return true;
  }
  const origin = `http://${req.headers.host || '127.0.0.1:' + port}`;
  if (pathname === '/api' || pathname === '/api/' || pathname === '/api/v1' || pathname === '/api/v1/') {
    sendJson(res, 200, openCatalog(origin));
    return true;
  }
  if (!pathname.startsWith('/api/v1/')) return false;
  const rest = pathname.slice('/api/v1'.length) || '/';
  if (rest === '/health' && method === 'GET') {
    const n8n = await N8N.status();
    sendJson(res, 200, {
      ok: true,
      studio: true,
      n8n: { reachable: n8n.reachable, authOk: n8n.authOk, base: n8n.base },
      location: 'Supreme Roofing Palatine',
      channels: ['instagram', 'tiktok', 'youtube'],
    });
    return true;
  }
  const key = readApiKey(req);
  if (!key || key !== CRM.apiKeyOf(dbState)) {
    sendJson(res, 401, { ok: false, error: 'X-API-Key required. Copy it from Connectors.' });
    return true;
  }
  if (rest === '/assets' && method === 'GET') {
    sendJson(res, 200, { ok: true, items: listAssetsBrief(urlObj.searchParams.get('q'), urlObj.searchParams.get('limit')) });
    return true;
  }
  const body = method === 'GET' || method === 'HEAD' ? {} : await readJsonBody(req);
  if (rest === '/produce' && method === 'POST') {
    await handleDeskRun(req, res, {
      request: body.request || body.prompt || '',
      kind: body.kind || 'png',
      channel: ['instagram', 'tiktok', 'youtube'].includes(body.channel) ? body.channel : 'instagram',
      startFresh: body.startFresh !== false,
      referenceFileId: body.referenceFileId || '',
      type: body.type || 'visual',
    });
    return true;
  }
  if (rest === '/approve' && method === 'POST') {
    const id = String(body.assetId || body.id || '');
    if (!id) { sendJson(res, 400, { ok: false, error: 'assetId required' }); return true; }
    await handleAssetApprove(req, res, id, { approver: body.approver || 'API' });
    return true;
  }
  if (rest === '/publish' && method === 'POST') {
    const id = String(body.assetId || body.id || '');
    if (!id) { sendJson(res, 400, { ok: false, error: 'assetId required' }); return true; }
    const ch = ['instagram', 'tiktok', 'youtube'].includes(body.channel) ? body.channel : 'instagram';
    try {
      const out = await executePublish({ assetId: id, channel: ch, where: 'Open API' });
      sendJson(res, out.ok ? 200 : 400, out);
    } catch (err) {
      sendJson(res, Number(err?.status) || 500, { ok: false, error: err.message || String(err) });
    }
    return true;
  }
  if (rest === '/handoff' && method === 'POST') {
    const id = String(body.assetId || body.id || '');
    if (!id) { sendJson(res, 400, { ok: false, error: 'assetId required' }); return true; }
    try {
      const out = await executeCrmHandoff({ assetId: id, target: 'Open API' });
      sendJson(res, out.ok ? 200 : 400, out);
    } catch (err) {
      sendJson(res, Number(err?.status) || 500, { ok: false, error: err.message || String(err) });
    }
    return true;
  }
  if (rest === '/orchestrate' && method === 'POST') {
    const url = process.env.ORCHESTRATOR_WEBHOOK_URL || 'http://127.0.0.1:5678/webhook/supreme-roofing/orchestrate';
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request: body.request || '', render: body.render || 'none', source: 'open-api' }),
        signal: AbortSignal.timeout(900000),
      });
      const text = await r.text();
      let parsed; try { parsed = JSON.parse(text); } catch { parsed = { raw: text }; }
      sendJson(res, r.ok ? 200 : 502, { ok: r.ok, n8n: parsed });
    } catch (err) {
      sendJson(res, 502, { ok: false, error: String(err.message || err) });
    }
    return true;
  }
  if (rest === '/contacts' && method === 'GET') {
    await CRM.handleCrm({ req, res, pathname: '/api/crm/contacts', method: 'GET', urlObj, db: dbState, saveNow: saveDbNow, sendJson, readJsonBody, preBody: {} });
    return true;
  }
  if (rest === '/contacts' && method === 'POST') {
    await CRM.handleCrm({ req, res, pathname: '/api/crm/contacts', method: 'POST', urlObj, db: dbState, saveNow: saveDbNow, sendJson, readJsonBody, preBody: body });
    return true;
  }
  if (rest === '/inspections' && method === 'POST') {
    await CRM.handleCrm({ req, res, pathname: '/api/crm/forms/inspection', method: 'POST', urlObj, db: dbState, saveNow: saveDbNow, sendJson, readJsonBody, preBody: body });
    return true;
  }
  if (rest === '/call' && method === 'POST') {
    const cid = String(body.contactId || '');
    if (!cid) { sendJson(res, 400, { ok: false, error: 'contactId required' }); return true; }
    await CRM.handleCrm({ req, res, pathname: `/api/crm/contacts/${cid}/call`, method: 'POST', urlObj, db: dbState, saveNow: saveDbNow, sendJson, readJsonBody, preBody: body });
    return true;
  }
  if (rest === '/pipeline' && method === 'GET') {
    await CRM.handleCrm({ req, res, pathname: '/api/crm/opportunities', method: 'GET', urlObj, db: dbState, saveNow: saveDbNow, sendJson, readJsonBody, preBody: {} });
    return true;
  }
  if (rest === '/events' && method === 'GET') {
    await CRM.handleCrm({ req, res, pathname: '/api/crm/events', method: 'GET', urlObj, db: dbState, saveNow: saveDbNow, sendJson, readJsonBody, preBody: {} });
    return true;
  }
  if (rest === '/timeline' && method === 'GET') {
    await CRM.handleCrm({ req, res, pathname: '/api/crm/timeline', method: 'GET', urlObj, db: dbState, saveNow: saveDbNow, sendJson, readJsonBody, preBody: {} });
    return true;
  }
  if (rest === '/complete-inspection' && method === 'POST') {
    const aid = String(body.appointmentId || body.id || '');
    if (!aid) { sendJson(res, 400, { ok: false, error: 'appointmentId required' }); return true; }
    await CRM.handleCrm({ req, res, pathname: `/api/crm/appointments/${aid}/complete`, method: 'POST', urlObj, db: dbState, saveNow: saveDbNow, sendJson, readJsonBody, preBody: body });
    return true;
  }
  if (rest === '/complete-task' && method === 'POST') {
    const tid = String(body.taskId || body.id || '');
    if (!tid) { sendJson(res, 400, { ok: false, error: 'taskId required' }); return true; }
    await CRM.handleCrm({ req, res, pathname: `/api/crm/tasks/${tid}/complete`, method: 'POST', urlObj, db: dbState, saveNow: saveDbNow, sendJson, readJsonBody, preBody: body });
    return true;
  }
  if (rest === '/advance' && method === 'POST') {
    const cid = String(body.contactId || '');
    if (!cid) { sendJson(res, 400, { ok: false, error: 'contactId required' }); return true; }
    await CRM.handleCrm({ req, res, pathname: `/api/crm/contacts/${cid}/advance`, method: 'POST', urlObj, db: dbState, saveNow: saveDbNow, sendJson, readJsonBody, preBody: body });
    return true;
  }
  sendJson(res, 404, { ok: false, error: 'Unknown v1 route. GET /api for the catalog.' });
  return true;
}

// ───────── Same-origin n8n embed (Firefox blocks :5678 inside :9920)
function n8nOrigin() {
  return String(process.env.N8N_API_URL || 'http://127.0.0.1:5678').trim().replace(/\/+$/, '');
}
function n8nEmbedActive(req) {
  const cookie = String(req.headers.cookie || '');
  const ref = String(req.headers.referer || '');
  return cookie.includes('sr_n8n_embed=1') || /\/n8n-live(?:\/|$|\?|#)/.test(ref);
}
function wantsN8nProxy(req, pathname) {
  if (pathname === '/n8n-live' || pathname.startsWith('/n8n-live/')) return true;
  if (pathname.startsWith('/api')) return false;
  if (!n8nEmbedActive(req)) return false;
  return /^(?:\/(?:assets|static|rest|types|healthz|signin|signout|setup|webhook|form|mcp-server|icon\.svg|favicon\.ico|robots\.txt|workflow|workflows|home|executions|settings|projects|variables|credentials)(?:\/|$))/.test(pathname);
}
function n8nProxyPath(pathname, search) {
  let path = pathname;
  if (path === '/n8n-live' || path === '/n8n-live/') path = '/';
  else if (path.startsWith('/n8n-live/')) path = path.slice('/n8n-live'.length) || '/';
  return path + (search || '');
}
function rewriteN8nLocation(loc) {
  const s = String(loc || '');
  return s
    .replace(/^https?:\/\/127\.0\.0\.1:5678/i, '/n8n-live')
    .replace(/^https?:\/\/localhost:5678/i, '/n8n-live') || '/n8n-live/';
}
function n8nIsSpaPath(path) {
  return !/\.[a-z0-9]{1,8}$/i.test(path) && !/^\/(?:rest|assets|static|types|healthz|webhook)\b/.test(path);
}
function n8nRewriteBody(pathname, ctype, buf) {
  const text = buf.toString('utf8');
  if (pathname.includes('base-path')) {
    return "window.BASE_PATH = '/n8n-live/';\n";
  }
  if (!String(ctype || '').includes('text/html')) return buf;
  return text
    .replace(/src="\/static\/base-path\.js"/g, 'src="/static/base-path.js?embed=1"')
    .replace(/<\/head>/i, "<script>window.BASE_PATH='/n8n-live/';</script></head>");
}
function n8nOutHeaders(up, pathname, extraCookies = []) {
  const out = { ...up.headers };
  delete out['x-frame-options'];
  delete out['content-security-policy'];
  delete out['content-security-policy-report-only'];
  if (out.location) out.location = rewriteN8nLocation(out.location);
  const cookies = [...extraCookies];
  if (pathname === '/n8n-live' || pathname.startsWith('/n8n-live/')) {
    cookies.push('sr_n8n_embed=1; Path=/; SameSite=Lax');
  }
  const incoming = out['set-cookie'];
  if (incoming) {
    const list = Array.isArray(incoming) ? incoming : [incoming];
    for (const c of list) cookies.push(String(c).replace(/;\s*Domain=[^;]+/gi, '').replace(/;\s*Secure/gi, ''));
    delete out['set-cookie'];
  }
  if (cookies.length) out['set-cookie'] = cookies;
  return out;
}
function n8nForward(req, targetPathSearch, origin) {
  const target = new URL(targetPathSearch, origin + '/');
  const headers = { ...req.headers, host: target.host };
  delete headers['accept-encoding'];
  if (headers.origin) headers.origin = origin;
  if (headers.referer) headers.referer = String(headers.referer).replace(/https?:\/\/127\.0\.0\.1:\d+/ig, origin).replace(/\/n8n-live/g, '');
  return { target, headers };
}
function proxyN8n(req, res, pathname, urlObj) {
  const origin = n8nOrigin();
  const firstPath = n8nProxyPath(pathname, urlObj.search);
  const run = (targetPathSearch, allowFallback) => {
    const { target, headers } = n8nForward(req, targetPathSearch, origin);
    const p = http.request(target, { method: req.method, headers }, (up) => {
      const spa404 = allowFallback && up.statusCode === 404 && n8nIsSpaPath(target.pathname) && target.pathname !== '/';
      if (spa404) {
        up.resume();
        return run('/', false);
      }
      const ctype = String(up.headers['content-type'] || '');
      const rewrite = ctype.includes('text/html') || String(target.pathname).includes('base-path');
      if (!rewrite) {
        res.writeHead(up.statusCode || 502, n8nOutHeaders(up, pathname));
        return up.pipe(res);
      }
      const chunks = [];
      up.on('data', (c) => chunks.push(c));
      up.on('end', () => {
        const raw = Buffer.concat(chunks);
        const next = n8nRewriteBody(target.pathname, ctype, raw);
        const out = n8nOutHeaders(up, pathname);
        delete out['content-length'];
        out['cache-control'] = 'no-store';
        res.writeHead(up.statusCode || 502, out);
        res.end(next);
      });
    });
    p.on('error', (e) => {
      if (!res.headersSent) sendJson(res, 502, { error: 'n8n is not responding: ' + (e.message || e) });
      else res.end();
    });
    if (targetPathSearch === firstPath) req.pipe(p);
    else p.end();
  };
  run(firstPath, true);
}
function proxyN8nUpgrade(req, socket, head) {
  const urlObj = new URL(req.url || '/', `http://127.0.0.1:${port}`);
  const pathname = decodeURIComponent(urlObj.pathname);
  if (!wantsN8nProxy(req, pathname) && pathname !== '/n8n-live' && !pathname.startsWith('/n8n-live/')) {
    socket.destroy();
    return;
  }
  const target = new URL(n8nProxyPath(pathname, urlObj.search), n8nOrigin() + '/');
  const origin = n8nOrigin();
  const headers = { ...req.headers, host: target.host };
  if (headers.origin) headers.origin = origin;
  if (headers.referer) headers.referer = String(headers.referer).replace(/https?:\/\/127\.0\.0\.1:\d+/ig, origin).replace(/\/n8n-live/g, '');
  const p = http.request({
    hostname: target.hostname,
    port: target.port || 80,
    path: target.pathname + target.search,
    method: req.method || 'GET',
    headers,
  });
  p.on('upgrade', (upRes, upSocket, upHead) => {
    const lines = [`HTTP/1.1 ${upRes.statusCode} ${upRes.statusMessage || 'Switching Protocols'}`];
    for (const [k, v] of Object.entries(upRes.headers || {})) {
      if (Array.isArray(v)) v.forEach((x) => lines.push(`${k}: ${x}`));
      else if (v != null) lines.push(`${k}: ${v}`);
    }
    socket.write(lines.join('\r\n') + '\r\n\r\n');
    if (upHead && upHead.length) socket.write(upHead);
    upSocket.pipe(socket);
    socket.pipe(upSocket);
  });
  p.on('error', () => { try { socket.destroy(); } catch { /* */ } });
  p.end(head);
}

// ───────── HTTP Server with 206 Byte-Range Media Streaming
const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    const pathname = decodeURIComponent(urlObj.pathname);
    const method = req.method || 'GET';

    if (wantsN8nProxy(req, pathname)) {
      return proxyN8n(req, res, pathname, urlObj);
    }

    if (method === 'OPTIONS' && (pathname === '/api' || pathname.startsWith('/api/'))) {
      applyCors(res);
      res.writeHead(204);
      return res.end();
    }
    if (pathname === '/api' || pathname === '/api/' || pathname.startsWith('/api/v1')) {
      await handleOpenV1(req, res, pathname, method, urlObj);
      return;
    }

    if (!isMock && pathname.startsWith('/api/')) {
      if (method === 'GET' && pathname === '/api/db') {
        return sendJson(res, 200, {
          docs: dbState.docs,
          user: { id: 'u_owner', name: 'Supreme Team', isOwner: true, canEdit: true },
        });
      }
      if (pathname.startsWith('/api/db/')) {
        const docPath = decodeURIComponent(pathname.slice('/api/db/'.length));
        if (method === 'PUT') {
          const body = await readJsonBody(req);
          dbState.docs[docPath] = body.data;
          saveDbSoon();
          return sendJson(res, 200, { ok: true });
        }
        if (method === 'DELETE') {
          delete dbState.docs[docPath];
          saveDbSoon();
          return sendJson(res, 200, { ok: true });
        }
      }
      if (method === 'GET' && pathname === '/api/assets') return sendJson(res, 200, { assets: listAssetsBrief(urlObj.searchParams.get('q'), urlObj.searchParams.get('limit')) });
      if (method === 'POST' && pathname === '/api/desk/run') return await handleDeskRun(req, res);
      const oneAsset = pathname.match(/^\/api\/assets\/([^/]+)$/);
      if (oneAsset && method === 'GET') {
        const packed = packAsset(oneAsset[1]);
        if (!packed) return sendJson(res, 404, { error: 'Asset not found', assetId: oneAsset[1] });
        return sendJson(res, 200, packed);
      }
      if (oneAsset && method === 'DELETE') {
        if (!deleteAssetDoc(oneAsset[1])) return sendJson(res, 404, { error: 'Asset not found', assetId: oneAsset[1] });
        return sendJson(res, 200, { ok: true, deleted: oneAsset[1] });
      }
      if (oneAsset && (method === 'PATCH' || method === 'PUT')) return await handleAssetPatch(req, res, oneAsset[1]);
      const architectRoute = pathname.match(/^\/api\/assets\/([^/]+)\/architect$/);
      if (architectRoute && method === 'POST') {
        const id = architectRoute[1];
        const doc = dbState.docs[`assets/${id}`];
        if (!doc) return sendJson(res, 404, { error: 'Asset not found', assetId: id });
        const body = await readJsonBody(req);
        const intent = String(body.intent || 'plan');
        const keys = Array.isArray(body.keys) ? body.keys : (body.key ? [body.key] : []);
        const keep = Array.isArray(body.keep) ? body.keep : [];
        const another = body.another === true || intent === 'another';
        const brief = String(body.instruction || body.request || doc.brief?.request || '').trim();
        if (intent === 'caption') {
          if (!brief && !doc.title) return sendJson(res, 400, { error: 'Write the brief first' });
          const copy = await runCaptionArchitect(id, { intent: another ? 'another' : 'refresh', another, channel: body.channel || doc.channel });
          return sendJson(res, 200, { ok: !!copy.ok, copy, asset: packAsset(id) });
        }
        const instruction = brief
          ? (intent === 'plan' ? brief : buildArchitectInstruction(doc, { intent: another && !keys.length ? 'another' : (keys.length ? 'field' : (intent || 'refresh')), keys, keep, another, brief }))
          : buildArchitectInstruction(doc, { intent: keys.length ? 'field' : 'refresh', keys, keep, another, brief: doc.title || '' });
        if (!String(instruction || '').trim()) return sendJson(res, 400, { error: 'Write the brief first' });
        const architect = await runPromptArchitect(id, instruction, {
          intent: keys.length ? 'field' : (another ? 'another' : intent),
          keys,
          keep,
          another,
        });
        if (intent === 'refresh' || intent === 'another') {
          await runCaptionArchitect(id, { intent: another ? 'another' : 'refresh', another, channel: body.channel || doc.channel }).catch(() => {});
        }
        return sendJson(res, 200, { ok: !!architect.ok, architect, asset: packAsset(id) });
      }
      const takeRoute = pathname.match(/^\/api\/assets\/([^/]+)\/take$/);
      if (takeRoute && method === 'POST') return await handleNewTake(req, res, takeRoute[1]);
      const copyRoute = pathname.match(/^\/api\/assets\/([^/]+)\/copy$/);
      if (copyRoute && method === 'POST') {
        const id = copyRoute[1];
        if (!dbState.docs[`assets/${id}`]) return sendJson(res, 404, { error: 'Asset not found', assetId: id });
        const body = await readJsonBody(req);
        const copy = await runCaptionArchitect(id, { intent: body.another ? 'another' : 'refresh', another: !!body.another, channel: body.channel });
        return sendJson(res, 200, { ok: !!copy.ok, copy, asset: packAsset(id) });
      }
      const promptRoute = pathname.match(/^\/api\/assets\/([^/]+)\/prompt$/);
      if (promptRoute) return await handlePromptDirection(req, res, method, promptRoute[1]);
      const renderRoute = pathname.match(/^\/api\/assets\/([^/]+)\/render$/);
      if (renderRoute && method === 'POST') return await handleAssetRender(req, res, renderRoute[1]);
      const approveRoute = pathname.match(/^\/api\/assets\/([^/]+)\/approve$/);
      if (approveRoute && method === 'POST') return await handleAssetApprove(req, res, approveRoute[1]);
      const recutRoute = pathname.match(/^\/api\/assets\/([^/]+)\/recut$/);
      if (recutRoute && method === 'POST') return await handleAssetRecut(req, res, recutRoute[1]);
      const reviewRoute = pathname.match(/^\/api\/assets\/([^/]+)\/review$/);
      if (reviewRoute && method === 'POST') return handleAssetReview(res, reviewRoute[1], (await readJsonBody(req)).on !== false);
      if (method === 'POST' && pathname === '/api/engine/run') {
        const body = await readJsonBody(req);
        const t0 = Date.now();
        const out = await runEngineFunction(body);
        return sendJson(res, 200, { ok: true, fn: body.fn, ms: Date.now() - t0, ...out });
      }
      if (method === 'POST' && pathname === '/api/files') {
        const body = await readJsonBody(req);
        const raw = String(body.data || '').replace(/^data:[^,]*,/, '');
        const saved = saveFileBuffer(Buffer.from(raw, 'base64'), body.mime || 'image/png', body.name || 'upload');
        return sendJson(res, 200, saved);
      }
      const oneFile = pathname.match(/^\/api\/files\/([^/]+)$/);
      if (oneFile && method === 'DELETE') {
        if (!deleteStoredFile(oneFile[1])) return sendJson(res, 404, { error: 'File not found' });
        saveDbNow();
        return sendJson(res, 200, { ok: true, deleted: oneFile[1] });
      }
      if (method === 'GET' && pathname === '/api/config') return sendJson(res, 200, getConfigSummary());
      if (method === 'POST' && pathname === '/api/config') {
        saveEnvUpdates(await readJsonBody(req));
        return sendJson(res, 200, getConfigSummary());
      }
      if (method === 'POST' && pathname === '/api/config/test') return await handleTestProvider(req, res, await readJsonBody(req));
      if (method === 'POST' && pathname === '/api/config/custom') return await handleCustomApiMutate(req, res, 'POST', '');
      const customApi = pathname.match(/^\/api\/config\/custom\/([^/]+)$/);
      if (customApi && (method === 'POST' || method === 'DELETE')) return await handleCustomApiMutate(req, res, method, decodeURIComponent(customApi[1]));
      if (method === 'POST' && pathname === '/api/ai/text') return await handleAiText(req, res, await readJsonBody(req));
      if (method === 'POST' && pathname === '/api/ai/json') return await handleAiJson(req, res, await readJsonBody(req));
      if (method === 'POST' && pathname === '/api/media/generate') return await handleMediaGenerate(req, res, await readJsonBody(req));
      if (method === 'POST' && pathname === '/api/video/generate') return await handleVideoGenerate(req, res, await readJsonBody(req));
      if (method === 'POST' && pathname === '/api/voice/generate') return await handleVoiceGenerate(req, res, await readJsonBody(req));
      if (method === 'GET' && pathname === '/api/network/review') return sendJson(res, 200, await handleNetworkReview('GET'));
      if (method === 'POST' && pathname === '/api/network/review') return sendJson(res, 200, await handleNetworkReview('POST'));
      if (pathname === '/api/leads' || pathname.startsWith('/api/leads/')) return await handleLeads(req, res, pathname, method);
      if (method === 'GET' && pathname === '/api/ecosystem') return sendJson(res, 200, await ecosystemSnapshot());
      if (method === 'GET' && pathname === '/api/memory') return sendJson(res, 200, { memory: listMemory(24), database: dbMap(), thinking: listThoughts(16) });
      if (method === 'GET' && pathname === '/api/automation/planner') {
        return sendJson(res, 200, await handleAutomationPlanner('GET'));
      }
      if (method === 'POST' && pathname === '/api/automation/planner') {
        try {
          return sendJson(res, 200, await handleAutomationPlanner('POST', await readJsonBody(req)));
        } catch (e) {
          if (e instanceof HttpError) return sendJson(res, e.status || 400, { error: e.message });
          throw e;
        }
      }
      if (method === 'POST' && pathname === '/api/week/plan') {
        const body = await readJsonBody(req);
        if (body.fallback || !Array.isArray(body.slots)) return sendJson(res, 200, prepareWeekFromReady());
        return sendJson(res, 200, applyWeekSlots(body.slots));
      }
      if (method === 'GET' && pathname === '/api/queue') return await handlePostingQueue(req, res, 'GET');
      if (method === 'POST' && pathname === '/api/queue') return await handlePostingQueue(req, res, 'POST');
      if (method === 'POST' && pathname === '/api/launch/due') {
        await runDueSchedules();
        return sendJson(res, 200, { ok: true, ...queueSnapshot(), tickedAt: new Date().toISOString() });
      }
      if (method === 'POST' && pathname === '/api/launch/publish') return sendJson(res, 200, await executePublish(await readJsonBody(req)));
      if (method === 'POST' && pathname === '/api/launch/crm') return sendJson(res, 200, await executeCrmHandoff(await readJsonBody(req)));
      const reportCompose = pathname.match(/^\/api\/crm\/contacts\/([^/]+)\/report\/compose$/);
      if (reportCompose && method === 'POST') return await handlePhotoReportCompose(req, res, reportCompose[1]);
      if (pathname === '/api/crm' || pathname.startsWith('/api/crm/')) {
        return await CRM.handleCrm({ req, res, pathname, method, urlObj, db: dbState, saveNow: saveDbNow, sendJson, readJsonBody });
      }
      if (pathname === '/api/n8n' || pathname.startsWith('/api/n8n/')) return await handleN8n(req, res, pathname, method, urlObj);
      if (method === 'POST' && pathname === '/api/launch/preview') return await handlePreviewPayload(req, res, await readJsonBody(req));
      return sendJson(res, 404, { error: 'Unknown API route: ' + pathname });
    }

    // Stored Media / Blob serving with HTTP 206 Range support for smooth MP4 & MP3 playback
    if (pathname.startsWith('/_blob/')) {
      const id = pathname.slice('/_blob/'.length);
      const meta = dbState.files?.[id];
      const filePath = meta ? join(filesDir, meta.filename) : null;
      if (filePath && existsSync(filePath)) {
        const stat = statSync(filePath);
        const total = stat.size;
        const mime = meta.mime || 'application/octet-stream';
        const range = req.headers.range;
        if (range) {
          const m = range.match(/bytes=(\d*)-(\d*)/);
          const start = m && m[1] ? parseInt(m[1], 10) : 0;
          const end = m && m[2] ? parseInt(m[2], 10) : total - 1;
          const chunk = readFileSync(filePath).subarray(start, end + 1);
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${total}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': chunk.length,
            'Content-Type': mime,
          });
          return res.end(chunk);
        }
        res.writeHead(200, {
          'Content-Length': total,
          'Accept-Ranges': 'bytes',
          'Content-Type': mime,
          'Cache-Control': 'public, max-age=3600',
        });
        return res.end(readFileSync(filePath));
      }
      res.writeHead(200, { 'Content-Type': 'image/png' });
      return res.end(readFileSync(join(root, 'tests/fixture-roof.png')));
    }

    const rel = pathname === '/' ? 'index.html' : pathname === '/book' ? 'book.html' : pathname.replace(/^\/+/, '');
    const file = join(site, rel);
    if (!file.startsWith(site) || !existsSync(file) || statSync(file).isDirectory()) {
      return sendJson(res, 404, { error: 'Not found' });
    }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    return res.end(readFileSync(file));
  } catch (err) {
    console.error('[Supreme Studio Server Error]', err);
    if (!res.headersSent) sendJson(res, Number(err?.status) >= 400 && Number(err?.status) < 600 ? Number(err.status) : 500, { error: err?.message || 'Internal server error' });
    else res.end();
  }
});
server.on('upgrade', proxyN8nUpgrade);
server.listen(port, '127.0.0.1', () => {
  console.log(`Supreme Roofing Studio v2 (LIVE MULTI-MODAL + FFMPEG MP4 + EDGE PNG): http://127.0.0.1:${port}/`);
});
