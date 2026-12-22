// Model Radar v4 — live AI model intelligence dashboard (no AI assistant; no API keys required).
// Node built-ins only, no runtime dependencies. Public catalogs: OpenRouter /api/v1/models and models.dev /api.json.
// Local  : node server.mjs   (defaults: http://127.0.0.1:8792/)
// Deploy : set PORT/HOST=0.0.0.0, NODE_ENV=production and ALLOWED_HOSTS as host env/secrets.
// Env    : PORT / MODEL_RADAR_PORT (8792), HOST (127.0.0.1), NODE_ENV, ALLOWED_HOSTS, TRUST_PROXY,
//          REFRESH_MINUTES, REFRESH_COOLDOWN_MS, REFRESH_RATE_MAX, MODEL_RADAR_NO_OPEN=1
// Also exports the catalogue normaliser for scripts/export-static.mjs (static GitHub Pages build).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const SNAPSHOT_FILE = path.join(DATA_DIR, 'snapshot.json');
const CHANGES_FILE = path.join(DATA_DIR, 'changes.json');

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/models';
const MODELSDEV_URL = 'https://models.dev/api.json';
const REFRESH_MINUTES = Math.max(1, Number(process.env.REFRESH_MINUTES || 5));
const REFRESH_MS = REFRESH_MINUTES * 60000;
const FETCH_TIMEOUT_MS = 30000;
const NO_OPEN = process.env.MODEL_RADAR_NO_OPEN === '1' || process.argv.includes('--no-open');
const MAX_VARIANTS = 4;

// ---------------------------------------------------------------------------
// Company (model maker) mapping — OpenRouter id prefix -> lab identity.
// ---------------------------------------------------------------------------
const COMPANY_MAP = {
  anthropic: ['Anthropic', '#D97757'],
  openai: ['OpenAI', '#10A37F'],
  google: ['Google', '#4285F4'],
  deepseek: ['DeepSeek', '#4D6BFE'],
  'x-ai': ['xAI', '#C7D2E5'],
  meta: ['Meta', '#0866FF'],
  'meta-llama': ['Meta', '#0866FF'],
  mistralai: ['Mistral AI', '#FF7000'],
  qwen: ['Alibaba · Qwen', '#615CED'],
  'z-ai': ['Z.ai', '#5B7CFF'],
  moonshotai: ['Moonshot AI', '#B58CFF'],
  minimax: ['MiniMax', '#E2167E'],
  nvidia: ['NVIDIA', '#76B900'],
  amazon: ['Amazon', '#FF9900'],
  cohere: ['Cohere', '#D18EE2'],
  perplexity: ['Perplexity', '#1FB8CD'],
  xiaomi: ['Xiaomi', '#FF6900'],
  inclusionai: ['InclusionAI', '#22D3EE'],
  tencent: ['Tencent', '#4D8BFF'],
  stepfun: ['StepFun', '#38BDF8'],
  baidu: ['Baidu', '#4E6EF2'],
  'bytedance-seed': ['ByteDance', '#325AB4'],
  bytedance: ['ByteDance', '#325AB4'],
  thinkingmachines: ['Thinking Machines', '#E2E8F0'],
  'aion-labs': ['Aion Labs', '#A78BFA'],
  sakana: ['Sakana AI', '#F472B6'],
  liquid: ['Liquid AI', '#34D399'],
  upstage: ['Upstage', '#8B5CF6'],
  microsoft: ['Microsoft', '#00A4EF'],
  'ibm-granite': ['IBM', '#0F62FE'],
  rekaai: ['Reka AI', '#F59E0B'],
  'prime-intellect': ['Prime Intellect', '#22D3EE'],
  nousresearch: ['Nous Research', '#C084FC'],
  cognitivecomputations: ['Cognitive Computations', '#FB7185'],
  tngtech: ['TNG Technology', '#2DD4BF'],
  writer: ['Writer', '#14B8A6'],
  morph: ['Morph', '#94A3B8'],
  'nex-agi': ['Nex AGI', '#818CF8'],
  recursive: ['Recursive', '#38BDF8'],
  scaledown: ['ScaleDown', '#60A5FA'],
  unbiased: ['Unbiased', '#FBBF24'],
  juice: ['MagicPath', '#FB923C'],
  thedrummer: ['TheDrummer', '#A3E635'],
  'prism-ml': ['Prism ML', '#E879F9'],
  perceptron: ['Perceptron', '#2DD4BF'],
  'inference-net': ['Inference.net', '#93C5FD'],
  relace: ['Relace', '#F0ABFC'],
  radixark: ['RadixArk', '#FDBA74'],
  kt: ['KT', '#F87171'],
  ricursiveai: ['Ricursive AI', '#67E8F9'],
  'motif-technologies': ['Motif Technologies', '#C4B5FD'],
  'particle-ai': ['Particle AI', '#6EE7B7'],
  elorian: ['Elorian', '#FDE047'],
  reflection: ['Reflection', '#A5B4FC'],
  fireworks: ['Fireworks', '#F97316'],
  sao10k: ['Sao10K', '#F9A8D4'],
  gryphe: ['Gryphe', '#86EFAC'],
  typesafe: ['TypeSafe', '#7DD3FC'],
  ai21: ['AI21 Labs', '#EC4899'],
  'essential-ai': ['Essential AI', '#5EEAD4'],
  'arcee-ai': ['Arcee AI', '#FB923C'],
  inflection: ['Inflection', '#FCA5A5'],
  allenai: ['Allen AI', '#60A5FA'],
  opengvlab: ['OpenGVLab', '#A7F3D0'],
  'opengvlab-intern': ['OpenGVLab', '#A7F3D0'],
  switchyard: ['Switchyard', '#94A3B8'],
  openrouter: ['OpenRouter', '#6467F2'],
  kilo: ['Kilo', '#F5C518'],
  vercel: ['Vercel', '#E5E7EB'],
};

const FALLBACK_COLORS = ['#38BDF8', '#A78BFA', '#34D399', '#FBBF24', '#F472B6', '#FB923C', '#2DD4BF', '#93C5FD'];

function titleCase(s) {
  return String(s).split(/[-_\s]+/).filter(Boolean).map(w => {
    if (/^ai$/i.test(w)) return 'AI';
    if (/^agi$/i.test(w)) return 'AGI';
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join(' ');
}

const KEY_ALIAS = { 'meta-llama': 'meta', bytedance: 'bytedance-seed' };

function companyFor(prefix) {
  const key = KEY_ALIAS[prefix] || prefix;
  const hit = COMPANY_MAP[prefix] || COMPANY_MAP[key];
  const name = hit ? hit[0] : titleCase(prefix);
  const color = hit ? hit[1] : FALLBACK_COLORS[hashStr(key) % FALLBACK_COLORS.length];
  return { key, name, color };
}

function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const normStr = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const iso = epochSec => new Date(Number(epochSec || 0) * 1000).toISOString();

function cleanText(s) {
  return String(s || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]{1,3}/g, '')
    .replace(/#{1,6}\s*/g, '')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripNameCompany(rawName) {
  const s = String(rawName || '').trim();
  const i = s.indexOf(': ');
  if (i > 0 && i <= 28) return s.slice(i + 2).trim();
  return s;
}

function perMillion(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return Number((n * 1e6).toFixed(6));
}

function niceCutoff(v) {
  if (!v) return null;
  const s = String(v);
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-01$/.test(s)) return s.slice(0, 7);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return s;
}

const INPUT_MODS = { text: 'text', image: 'image', file: 'pdf', pdf: 'pdf', audio: 'audio', video: 'video' };
const OUTPUT_MODS = { text: 'text', image: 'image', audio: 'audio', video: 'video', embeddings: 'embeddings' };

function normMods(list, map) {
  const out = [];
  for (const raw of (list || [])) {
    const k = map[String(raw).toLowerCase()];
    if (k && !out.includes(k)) out.push(k);
  }
  return out;
}

const ENDPOINT_LABELS = {
  '/api/v1/chat/completions': 'Chat Completions',
  '/api/v1/completions': 'Completions',
  '/api/v1/messages': 'Anthropic Messages',
  '/api/v1/responses': 'OpenAI Responses',
  '/api/v1/embeddings': 'Embeddings',
  '/api/v1/images/generations': 'Images',
  '/api/v1/audio/speech': 'Speech (TTS)',
  '/api/v1/audio/transcriptions': 'Transcriptions',
};

const AA_KEYS = {
  intelligence_index: 'intelligence',
  coding_agent_index: 'codingAgent',
  coding_index: 'coding',
  agentic_index: 'agentic',
  engineering_index: 'engineering',
  cyber_index: 'cyber',
  finance_and_accounting_index: 'finance',
  strategy_and_ops_index: 'strategy',
  legal_index: 'legal',
  healthcare_and_medical_index: 'healthcare',
  economics_index: 'economics',
  decision_index: 'decision',
  multilingual_index: 'multilingual',
  openness_index: 'openness',
};

// ---------------------------------------------------------------------------
// models.dev lookup index (enrichment)
// ---------------------------------------------------------------------------
const PROV_TO_PREFIX = {
  anthropic: 'anthropic', openai: 'openai', google: 'google', xai: 'x-ai', deepseek: 'deepseek',
  meta: 'meta', mistral: 'mistralai', cohere: 'cohere', moonshotai: 'moonshotai', alibaba: 'qwen',
  zhipuai: 'z-ai', minimax: 'minimax', nvidia: 'nvidia', perplexity: 'perplexity', microsoft: 'microsoft',
  ai21: 'ai21', 'arcee-ai': 'arcee-ai', inflection: 'inflection', 'essential-ai': 'essential-ai',
};

function buildMdIndex(md) {
  const canon = new Map();
  const byId = new Map();
  const byName = new Map();
  let providerCount = 0;
  let modelCount = 0;
  if (!md || typeof md !== 'object') return { canon, byId, byName, providerCount, modelCount };
  for (const [pid, prov] of Object.entries(md)) {
    if (!prov || typeof prov !== 'object') continue;
    providerCount++;
    const prefix = PROV_TO_PREFIX[pid];
    for (const m of Object.values(prov.models || {})) {
      if (!m || typeof m !== 'object' || !m.id) continue;
      modelCount++;
      const cid = m.canonical_model_id;
      if (cid && !canon.has(cid)) canon.set(cid, m);
      if (prefix) {
        const k1 = prefix + '/' + m.id;
        if (!byId.has(k1)) byId.set(k1, m);
        const k2 = prefix + '|' + normStr(m.name);
        if (k2.length > 2 && !byName.has(k2)) byName.set(k2, m);
        const k3 = prefix + '|' + normStr(m.id);
        if (k3.length > 2 && !byName.has(k3)) byName.set(k3, m);
      }
    }
  }
  return { canon, byId, byName, providerCount, modelCount };
}

function lookupMd(idx, base) {
  if (!idx) return null;
  if (idx.canon.has(base)) return idx.canon.get(base);
  if (idx.byId.has(base)) return idx.byId.get(base);
  const slash = base.indexOf('/');
  if (slash < 0) return null;
  const prefix = base.slice(0, slash);
  let short = base.slice(slash + 1);
  let m = idx.byName.get(prefix + '|' + normStr(short));
  if (m) return m;
  const noDate = short.replace(/-\d{4}-\d{2}-\d{2}$/, '');
  if (noDate !== short) m = idx.byName.get(prefix + '|' + normStr(noDate));
  return m || null;
}

// ---------------------------------------------------------------------------
// Normalisation
// ---------------------------------------------------------------------------
// OpenRouter reports token prices as USD per token; web_search and request are USD per request.
function rawUsd(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

function pricingFrom(raw, src) {
  const p = raw || {};
  const input = perMillion(p.prompt);
  const output = perMillion(p.completion);
  const request = rawUsd(p.request);
  return {
    input,
    output,
    cacheRead: perMillion(p.input_cache_read),
    cacheWrite: perMillion(p.input_cache_write),
    cacheWrite1h: perMillion(p.input_cache_write_1h),
    audioCache: perMillion(p.input_audio_cache),
    image: perMillion(p.image),
    imageOutput: perMillion(p.image_output),
    audio: perMillion(p.audio),
    audioOutput: perMillion(p.audio_output),
    internalReasoning: perMillion(p.internal_reasoning),
    webSearch: rawUsd(p.web_search), // USD per web-search request
    request,                         // USD per request
    free: input === 0 && output === 0 && !(request > 0),
    source: src || 'openrouter',
  };
}

function variantInfo(raw, tag) {
  const p = pricingFrom(raw.pricing);
  return {
    id: raw.id,
    tag,
    name: stripNameCompany(raw.name),
    input: p.input,
    output: p.output,
    cacheRead: p.cacheRead,
    free: p.free,
  };
}

function extractBenchmarks(raw) {
  const b = raw && raw.benchmarks;
  if (!b) return { aa: null, designArena: null };
  let aa = null;
  if (b.artificial_analysis && typeof b.artificial_analysis === 'object') {
    const picked = {};
    for (const [k, key] of Object.entries(AA_KEYS)) {
      const v = b.artificial_analysis[k];
      if (typeof v === 'number' && Number.isFinite(v)) picked[key] = v;
    }
    if (Object.keys(picked).length) aa = picked;
  }
  let designArena = null;
  if (Array.isArray(b.design_arena) && b.design_arena.length) {
    const entries = b.design_arena
      .filter(e => e && typeof e.elo === 'number')
      .map(e => ({ arena: String(e.arena || ''), category: String(e.category || ''), elo: e.elo, rank: typeof e.rank === 'number' ? e.rank : null, winRate: typeof e.win_rate === 'number' ? e.win_rate : null }))
      .sort((a, c) => c.elo - a.elo);
    if (entries.length) {
      const top = entries[0];
      designArena = { count: entries.length, topElo: top.elo, topCategory: top.category, topArena: top.arena, topRank: top.rank, topWinRate: top.winRate, entries: entries.slice(0, 8) };
    }
  }
  return { aa, designArena };
}

function reasoningFrom(raw, md) {
  const r = raw.reasoning;
  const supported = Boolean(r) || (raw.supported_parameters || []).some(p => p === 'reasoning' || p === 'include_reasoning' || p === 'reasoning_effort') || Boolean(md && md.reasoning);
  if (!supported) return { supported: false, mandatory: false, efforts: [], defaultEffort: null, canDisable: true };
  let efforts = [];
  let mandatory = Boolean(r && r.mandatory);
  let defaultEffort = (r && r.default_effort) || null;
  let toggle = false;
  if (r && Array.isArray(r.supported_efforts)) efforts = r.supported_efforts.slice();
  const opts = (md && Array.isArray(md.reasoning_options)) ? md.reasoning_options : [];
  for (const o of opts) {
    if (!o || typeof o !== 'object') continue;
    if (o.type === 'effort' && Array.isArray(o.values)) {
      for (const v of o.values) if (!efforts.includes(v)) efforts.push(v);
    }
    if (o.type === 'toggle') toggle = true;
  }
  if (!efforts.length && toggle) mandatory = false;
  return { supported: true, mandatory, efforts, defaultEffort, canDisable: !mandatory };
}

function buildCatalog(orModels, mdIndex) {
  const groups = new Map();
  const skipped = { routers: 0, other: 0 };

  // Pass 1 — base entries (no leading ~). Router entries such as openrouter/auto are kept
  // as models of their provider (kind: 'router').
  for (const raw of orModels) {
    if (!raw || !raw.id) continue;
    if (raw.id.startsWith('~')) continue;
    const ci = raw.id.indexOf(':');
    const base = ci >= 0 ? raw.id.slice(0, ci) : raw.id;
    const tag = ci >= 0 ? raw.id.slice(ci + 1) : 'standard';
    let g = groups.get(base);
    if (!g) { g = { base, entries: [], aliasList: [] }; groups.set(base, g); }
    g.entries.push({ raw, tag });
  }
  // Pass 2 — ~ alias pointers attach to their target when possible
  for (const raw of orModels) {
    if (!raw || !raw.id || !raw.id.startsWith('~')) continue;
    const targetRaw = raw.alias_target && raw.alias_target.slug ? String(raw.alias_target.slug) : '';
    const target = targetRaw.replace(/^~/, '').split(':')[0];
    if (target && groups.has(target)) {
      groups.get(target).aliasList.push({ id: raw.id, name: stripNameCompany(raw.name) });
      continue;
    }
    const bare = raw.id.replace(/^~/, '');
    const ci = bare.indexOf(':');
    const base = ci >= 0 ? bare.slice(0, ci) : bare;
    const tag = ci >= 0 ? bare.slice(ci + 1) : 'standard';
    let g = groups.get(base);
    if (!g) { g = { base, entries: [], aliasList: [] }; groups.set(base, g); }
    g.entries.push({ raw, tag, aliasOnly: true });
    g.aliasList.push({ id: raw.id, name: stripNameCompany(raw.name) });
  }

  const models = [];
  const labAgg = new Map();
  for (const g of groups.values()) {
    const rank = t => (t === 'standard' ? 0 : t === 'free' ? 1 : t === 'batch' ? 2 : t === 'tee' ? 3 : 4);
    g.entries.sort((a, b) => rank(a.tag) - rank(b.tag));
    const primary = g.entries[0];
    const raw = primary.raw;
    const base = g.base;
    const prefix = base.split('/')[0];
    const co = companyFor(prefix);
    const md = lookupMd(mdIndex, base) || lookupMd(mdIndex, raw.canonical_slug || '');

    const inputs = normMods(raw.architecture && raw.architecture.input_modalities, INPUT_MODS);
    const outputs = normMods(raw.architecture && raw.architecture.output_modalities, OUTPUT_MODS);
    if (md && md.modalities) {
      for (const m of normMods(md.modalities.input, INPUT_MODS)) if (!inputs.includes(m)) inputs.push(m);
      for (const m of normMods(md.modalities.output, OUTPUT_MODS)) if (!outputs.includes(m)) outputs.push(m);
    }
    const MOD_ORDER = ['text', 'image', 'pdf', 'audio', 'video', 'embeddings'];
    inputs.sort((a, b) => MOD_ORDER.indexOf(a) - MOD_ORDER.indexOf(b));
    outputs.sort((a, b) => MOD_ORDER.indexOf(a) - MOD_ORDER.indexOf(b));
    const params = Array.isArray(raw.supported_parameters) ? raw.supported_parameters.slice().sort() : [];
    const reasoning = reasoningFrom(raw, md);
    const pricing = pricingFrom(raw.pricing);
    const variants = [];
    for (const e of g.entries) {
      if (variants.length >= MAX_VARIANTS) break;
      if (variants.some(v => v.tag === e.tag)) continue;
      variants.push(variantInfo(e.raw, e.tag));
    }
    const openWeights = Boolean(raw.is_open_weight || (md && md.open_weights));
    const caps = {
      textIn: inputs.includes('text'),
      imageIn: inputs.includes('image'),
      pdfIn: inputs.includes('pdf'),
      audioIn: inputs.includes('audio'),
      videoIn: inputs.includes('video'),
      textOut: outputs.includes('text'),
      imageOut: outputs.includes('image'),
      audioOut: outputs.includes('audio'),
      videoOut: outputs.includes('video'),
      reasoning: reasoning.supported,
      tools: params.includes('tools') || params.includes('tool_choice') || Boolean(md && md.tool_call),
      structured: params.some(p => p === 'response_format' || p === 'structured_outputs' || p === 'strict_tool_schemas') || Boolean(md && md.structured_output),
      webSearch: params.includes('web_search_options'),
      caching: pricing.cacheRead !== null || pricing.cacheWrite !== null,
      openWeights,
    };
    const listedAt = iso(raw.created);
    const releaseDate = (md && md.release_date) ? String(md.release_date) : listedAt.slice(0, 10);
    let benchmarks = extractBenchmarks(raw);
    if ((!benchmarks.aa && !benchmarks.designArena) && g.entries.length > 1) {
      for (const e of g.entries.slice(1)) {
        const b2 = extractBenchmarks(e.raw);
        if (b2.aa || b2.designArena) { benchmarks = b2; break; }
      }
    }
    const endpoints = Array.isArray(raw.endpoints) ? raw.endpoints.map(e => ENDPOINT_LABELS[e] || e) : [];
    const model = {
      id: base,
      name: stripNameCompany(raw.name) || base,
      company: co.key,
      companyName: co.name,
      companyColor: co.color,
      description: cleanText(raw.description).slice(0, 1400),
      listedAt,
      releaseDate,
      createdEpoch: raw.created || 0,
      context: raw.context_length || (md && md.limit && md.limit.context) || null,
      maxOutput: (raw.top_provider && raw.top_provider.max_completion_tokens) || (md && md.limit && md.limit.output) || null,
      pricing,
      inputs,
      outputs,
      caps,
      reasoning: {
        supported: reasoning.supported,
        mandatory: reasoning.mandatory,
        canDisable: reasoning.canDisable,
        efforts: reasoning.efforts,
        defaultEffort: reasoning.defaultEffort,
      },
      params,
      endpoints,
      variants,
      aliases: Array.from(new Set(g.aliasList.map(a => a.name))).slice(0, 4),
      openWeights,
      knowledgeCutoff: niceCutoff((md && md.knowledge) || raw.knowledge_cutoff),
      tokenizer: (raw.architecture && raw.architecture.tokenizer) || null,
      moderated: Boolean(raw.top_provider && raw.top_provider.is_moderated),
      huggingFaceId: raw.hugging_face_id || null,
      openrouterUrl: 'https://openrouter.ai/' + base.split('/').map(encodeURIComponent).join('/'),
      source: md ? 'openrouter+models.dev' : 'openrouter',
      kind: prefix === 'openrouter' ? 'router' : 'model',
      platforms: [],
      benchmarks: benchmarks.aa || benchmarks.designArena ? { aa: benchmarks.aa, designArena: benchmarks.designArena } : null,
    };
    models.push(model);
    let l = labAgg.get(co.key);
    if (!l) { l = { key: co.key, name: co.name, color: co.color, count: 0, kind: model.kind }; labAgg.set(co.key, l); }
    l.count++;
  }

  models.sort((a, b) => b.createdEpoch - a.createdEpoch || a.name.localeCompare(b.name));
  const labs = [...labAgg.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { models, labs, skipped, variantCount: models.reduce((s, m) => s + m.variants.length, 0) };
}

// ---------------------------------------------------------------------------
// Access platforms (gateways, routers, clouds, first-party APIs) from models.dev
// ---------------------------------------------------------------------------
const FIRST_PARTY_IDS = new Set([
  'anthropic', 'openai', 'google', 'deepseek', 'xai', 'mistral', 'cohere', 'moonshotai', 'alibaba', 'alibaba-cn',
  'zhipuai', 'z-ai', 'minimax', 'nvidia', 'perplexity', 'meta', 'microsoft', 'ai21', 'inflection', 'arcee-ai',
  'essential-ai', 'stepfun', 'baidu', 'xiaomi', 'inclusionai', 'tencent', 'bytedance', 'bytedance-seed', 'ibm',
  'writer', 'liquid', 'sakana', 'upstage', 'reka', 'nousresearch', 'prime-intellect', 'tngtech', 'kilo', 'vercel',
]);
// OpenRouter and Kilo are gateways first, even though they also appear as model authors / SDKs.
FIRST_PARTY_IDS.delete('kilo'); FIRST_PARTY_IDS.delete('vercel');

const CLOUD_IDS = new Set([
  'amazon-bedrock', 'azure', 'azure-cognitive-services', 'google-vertex', 'google-vertex-anthropic', 'groq',
  'togetherai', 'fireworks-ai', 'deepinfra', 'cerebras', 'novita-ai', 'siliconflow', 'huggingface', 'databricks',
  'digitalocean', 'salad-cloud', 'prime', 'nearai', 'cloudflare-workers-ai', 'sambanova', 'hyperbolic', 'lambda',
  'baseten', 'modal', 'runpod', 'replicate', 'fal', 'stepfun-ai',
]);

const PLATFORM_CATEGORIES = ['router', 'cloud', 'first-party'];

function platformCategory(pid, prov) {
  if (FIRST_PARTY_IDS.has(pid)) return 'first-party';
  if (CLOUD_IDS.has(pid)) return 'cloud';
  return 'router';
}

function buildPlatforms(providers, models) {
  const baseSet = new Set(models.map(m => m.id));
  const modelPlatforms = new Map();
  const platforms = [];
  for (const [pid, prov] of Object.entries(providers || {})) {
    if (!prov || typeof prov !== 'object') continue;
    const matched = new Set();
    let listed = 0;
    for (const [key, m] of Object.entries(prov.models || {})) {
      listed++;
      const cands = [m && m.canonical_model_id, key, key.replace(/:(batch|free|tee)$/, '')];
      const hit = cands.find(c => c && baseSet.has(c));
      if (hit) {
        matched.add(hit);
        if (!modelPlatforms.has(hit)) modelPlatforms.set(hit, new Set());
        modelPlatforms.get(hit).add(pid);
      }
    }
    const category = platformCategory(pid, prov);
    platforms.push({
      id: pid,
      name: prov.name || pid,
      category,
      listed,
      matched: matched.size,
      coverage: models.length ? Number((matched.size / models.length).toFixed(4)) : 0,
      api: prov.api || null,
      doc: prov.doc || null,
      env: Array.isArray(prov.env) ? prov.env.slice(0, 4).map(String) : [],
      npm: prov.npm || null,
      modelIds: [...matched],
    });
  }
  platforms.sort((a, b) => b.matched - a.matched || b.listed - a.listed || a.name.localeCompare(b.name));
  for (const m of models) m.platforms = [...(modelPlatforms.get(m.id) || [])];
  return platforms;
}

// ---------------------------------------------------------------------------
// Change detection (what's new / repriced since last snapshot)
// ---------------------------------------------------------------------------
function fmtUsd(v) {
  if (v === null || v === undefined) return 'n/a';
  if (v === 0) return 'Free';
  if (v < 0.01) return '$' + v.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  if (v < 0.1) return '$' + v.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  if (v < 10) { const r = Math.round(v * 100) / 100; return '$' + (Number.isInteger(r) ? r.toFixed(0) : r.toFixed(2)); }
  if (v < 100) { const r = Math.round(v * 100) / 100; return '$' + (Number.isInteger(r) ? r.toFixed(0) : r.toFixed(2)); }
  return '$' + Math.round(v).toLocaleString('en-US');
}

// Short price phrase for the live change feed (handles per-request-only models).
function pricePhrase(m) {
  const p = m.pricing || {};
  if (p.request > 0 && p.input === 0 && p.output === 0) return '$' + Number(p.request).toFixed(2) + ' per request';
  if (p.free) return 'Free';
  return fmtUsd(p.input) + ' in / ' + fmtUsd(p.output) + ' out per 1M';
}

function seedChanges(models) {
  const newest = models.slice().sort((a, b) => b.createdEpoch - a.createdEpoch).slice(0, 10);
  return newest.map(m => ({
    type: 'new', seeded: true, at: m.listedAt, modelId: m.id, name: m.name, companyName: m.companyName,
    detail: 'Listed · ' + pricePhrase(m),
  }));
}

function diffCatalogs(prevModels, nextModels, nowIso) {
  const changes = [];
  const prev = new Map(prevModels.map(m => [m.id, m]));
  const next = new Map(nextModels.map(m => [m.id, m]));
  for (const m of nextModels) {
    const p = prev.get(m.id);
    if (!p) {
      changes.push({ type: 'new', at: nowIso, modelId: m.id, name: m.name, companyName: m.companyName, detail: 'Added to catalog · ' + pricePhrase(m) });
      continue;
    }
    if (p.pricing.input !== m.pricing.input || p.pricing.output !== m.pricing.output) {
      changes.push({ type: 'price', at: nowIso, modelId: m.id, name: m.name, companyName: m.companyName, detail: 'Input ' + fmtUsd(p.pricing.input) + ' → ' + fmtUsd(m.pricing.input) + ' · Output ' + fmtUsd(p.pricing.output) + ' → ' + fmtUsd(m.pricing.output) + ' per 1M' });
    }
    if (p.context !== m.context || p.maxOutput !== m.maxOutput) {
      changes.push({ type: 'updated', at: nowIso, modelId: m.id, name: m.name, companyName: m.companyName, detail: 'Context ' + (p.context || '?') + ' → ' + (m.context || '?') + ' · Max output ' + (p.maxOutput || '?') + ' → ' + (m.maxOutput || '?') });
    }
    const capsA = p.caps || {}, capsB = m.caps || {};
    const gained = Object.keys(capsB).filter(k => capsB[k] && !capsA[k]);
    if (gained.length) changes.push({ type: 'updated', at: nowIso, modelId: m.id, name: m.name, companyName: m.companyName, detail: 'New capability flags: ' + gained.join(', ') });
  }
  for (const p of prevModels) {
    if (!next.has(p.id)) changes.push({ type: 'removed', at: nowIso, modelId: p.id, name: p.name, companyName: p.companyName, detail: 'No longer listed in the source catalog' });
  }
  return changes;
}

// ---------------------------------------------------------------------------
// State + refresh loop
// ---------------------------------------------------------------------------
let snapshot = {
  meta: {
    app: 'Model Radar', version: 1, versionId: null, fetchedAt: null, lastAttemptAt: null,
    nextRefreshAt: null, refreshMinutes: REFRESH_MINUTES, refreshing: false, lastError: null,
    consecutiveFailures: 0,
    sources: { openrouter: { ok: false, ms: null, count: 0, fetchedAt: null, error: null }, modelsdev: { ok: false, ms: null, count: 0, fetchedAt: null, error: null } },
    counts: { models: 0, labs: 0, variants: 0, rawOpenRouter: 0, rawModelsDev: 0 },
    changes: [],
  },
  models: [],
  labs: [],
};
let changes = [];
let version = 0;
const sseClients = new Set();
let refreshing = null;
let timer = null;

function broadcast(event, data) {
  const payload = 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n';
  for (const res of sseClients) {
    try { res.write(payload); } catch { /* dropped client */ }
  }
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { 'Accept': 'application/json', 'User-Agent': 'ai-model-radar/1.0 (local dashboard)' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function doRefresh(reason) {
  const started = Date.now();
  snapshot.meta.refreshing = true;
  snapshot.meta.lastAttemptAt = new Date().toISOString();
  broadcast('status', { refreshing: true, reason });
  const [orRes, mdRes] = await Promise.allSettled([fetchJson(OPENROUTER_URL), fetchJson(MODELSDEV_URL)]);

  const sources = { ...snapshot.meta.sources };
  let orModels = null;
  let mdIndex = null;
  let mdRaw = null;

  if (orRes.status === 'fulfilled') {
    const data = orRes.value;
    const list = Array.isArray(data) ? data : (data && Array.isArray(data.data) ? data.data : null);
    if (!list || !list.length) {
      sources.openrouter = { ok: false, ms: Date.now() - started, count: 0, fetchedAt: new Date().toISOString(), error: 'Unexpected response shape' };
    } else {
      orModels = list;
      sources.openrouter = { ok: true, ms: Date.now() - started, count: list.length, fetchedAt: new Date().toISOString(), error: null };
    }
  } else {
    sources.openrouter = { ok: false, ms: Date.now() - started, count: 0, fetchedAt: sources.openrouter.fetchedAt, error: String(orRes.reason && orRes.reason.message || orRes.reason).slice(0, 200) };
  }

  if (mdRes.status === 'fulfilled') {
    mdIndex = buildMdIndex(mdRes.value);
    mdRaw = mdRes.value;
    if (mdIndex.modelCount > 0) {
      sources.modelsdev = { ok: true, ms: Date.now() - started, count: mdIndex.modelCount, providers: mdIndex.providerCount, fetchedAt: new Date().toISOString(), error: null };
    } else {
      mdIndex = null;
      sources.modelsdev = { ok: false, ms: Date.now() - started, count: 0, fetchedAt: sources.modelsdev.fetchedAt, error: 'Empty catalog' };
    }
  } else {
    sources.modelsdev = { ok: false, ms: Date.now() - started, count: 0, fetchedAt: sources.modelsdev.fetchedAt, error: String(mdRes.reason && mdRes.reason.message || mdRes.reason).slice(0, 200) };
  }

  const nowIso = new Date().toISOString();
  if (orModels) {
    const prevModels = snapshot.models || [];
    const built = buildCatalog(orModels, mdIndex);
    if (built.models.length) {
      const basePlatforms = (mdRaw ? buildPlatforms(mdRaw, built.models) : (snapshot.platforms || []));
      const prevFetched = snapshot.meta.fetchedAt;
      const prevPlatforms = snapshot.platforms || [];
      if (!prevModels.length) {
        changes = seedChanges(built.models);
      } else {
        const diff = diffCatalogs(prevModels, built.models, nowIso);
        if (diff.length) changes = diff.concat(changes).slice(0, 240);
      }
      version++;
      const platformChanges = diffPlatforms(prevPlatforms, basePlatforms, nowIso);
      if (platformChanges.length) changes = platformChanges.concat(changes).slice(0, 240);
      const catCounts = { router: 0, cloud: 0, 'first-party': 0 };
      for (const p of basePlatforms) catCounts[p.category] = (catCounts[p.category] || 0) + 1;
      snapshot = {
        meta: {
          app: 'Model Radar',
          version: 1,
          versionId: nowIso + '#' + version,
          fetchedAt: nowIso,
          lastAttemptAt: nowIso,
          nextRefreshAt: Date.now() + REFRESH_MS,
          refreshMinutes: REFRESH_MINUTES,
          refreshing: false,
          lastError: null,
          consecutiveFailures: 0,
          sources,
          counts: {
            models: built.models.length,
            labs: built.labs.length,
            variants: built.variantCount,
            rawOpenRouter: sources.openrouter.count,
            rawModelsDev: mdIndex ? mdIndex.modelCount : (snapshot.meta.counts.rawModelsDev || 0),
            providersModelsDev: mdIndex ? mdIndex.providerCount : (snapshot.meta.counts.providersModelsDev || 0),
            platforms: basePlatforms.length,
            platformCategories: catCounts,
            platformsListedModels: basePlatforms.reduce((s, p) => s + p.listed, 0),
            platformLinks: basePlatforms.reduce((s, p) => s + p.matched, 0),
          },
          changes: changes.slice(0, 120),
        },
        models: built.models,
        labs: built.labs,
        platforms: basePlatforms,
      };
      persist();
      const newCount = changes.filter(c => c.at === nowIso && c.type === 'new').length;
      const platformNew = platformChanges.filter(c => c.type === 'new-platform').length;
      console.log('[' + nowIso + '] refresh ok (' + reason + ') · ' + built.models.length + ' models / ' + built.labs.length + ' labs / ' + basePlatforms.length + ' platforms · ' + newCount + ' new model(s)' + (platformNew ? ', ' + platformNew + ' new platform(s)' : '') + ' · ' + (Date.now() - started) + 'ms' + (prevFetched ? '' : ' · initial load'));
      broadcast('updated', { versionId: snapshot.meta.versionId, at: nowIso, newCount, changeCount: changes.filter(c => c.at === nowIso).length });
    }
  } else {
    // OpenRouter unavailable — keep previous catalog, record the failure.
    snapshot.meta.refreshing = false;
    snapshot.meta.lastAttemptAt = nowIso;
    snapshot.meta.lastError = 'OpenRouter: ' + (sources.openrouter.error || 'unavailable');
    snapshot.meta.consecutiveFailures = (snapshot.meta.consecutiveFailures || 0) + 1;
    snapshot.meta.nextRefreshAt = Date.now() + Math.min(REFRESH_MS, 60000);
    snapshot.meta.sources = sources;
    console.warn('[' + nowIso + '] refresh failed (' + reason + '): ' + snapshot.meta.lastError);
    broadcast('status', { refreshing: false, error: snapshot.meta.lastError });
  }
  return snapshot;
}

function diffPlatforms(prev, next, nowIso) {
  if (!prev || !prev.length) return [];
  const have = new Set(prev.map(p => p.id));
  const out = [];
  for (const p of next) {
    if (!have.has(p.id) && p.listed > 0) {
      out.push({ type: 'new-platform', at: nowIso, modelId: null, platformId: p.id, name: p.name, companyName: 'Platform', detail: 'New platform tracked · ' + p.listed + ' models listed' });
    }
  }
  return out;
}

function refreshNow(reason) {
  if (refreshing) return refreshing;
  refreshing = doRefresh(reason).catch(err => {
    snapshot.meta.refreshing = false;
    snapshot.meta.lastError = String(err && err.message || err);
    console.warn('[refresh] unexpected error:', err);
    broadcast('status', { refreshing: false, error: snapshot.meta.lastError });
    return snapshot;
  }).finally(() => { refreshing = null; });
  return refreshing;
}

function persist() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(snapshot));
    fs.writeFileSync(CHANGES_FILE, JSON.stringify(changes.slice(0, 240)));
  } catch (e) {
    console.warn('[persist] ' + e.message);
  }
}

function loadPersisted() {
  try {
    if (fs.existsSync(SNAPSHOT_FILE)) {
      const s = JSON.parse(fs.readFileSync(SNAPSHOT_FILE, 'utf8'));
      if (s && Array.isArray(s.models) && s.models.length) {
        snapshot = s;
        snapshot.meta.refreshing = false;
        snapshot.meta.nextRefreshAt = Date.now() + 1500;
      }
    }
    if (fs.existsSync(CHANGES_FILE)) {
      const c = JSON.parse(fs.readFileSync(CHANGES_FILE, 'utf8'));
      if (Array.isArray(c)) changes = c;
    }
    if ((!snapshot.meta.changes || !snapshot.meta.changes.length) && changes.length) snapshot.meta.changes = changes.slice(0, 120);
  } catch (e) {
    console.warn('[load] ignoring stale snapshot: ' + e.message);
  }
}

// ---------------------------------------------------------------------------
// HTTP server
// ---------------------------------------------------------------------------
const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'application/javascript; charset=utf-8'],
  '/ai.js': ['ai.js', 'application/javascript; charset=utf-8'],
  '/charts.js': ['charts.js', 'application/javascript; charset=utf-8'],
  '/config.js': ['config.js', 'application/javascript; charset=utf-8'],
  '/favicon.svg': ['favicon.svg', 'image/svg+xml'],
};

// ---------------------------------------------------------------------------
// Hardening: security headers, rate limiting, input validation
// ---------------------------------------------------------------------------
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; manifest-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'";

function securityHeaders() {
  const h = {
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'geolocation=(), microphone=(), camera=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Permitted-Cross-Domain-Policies': 'none',
  };
  if (process.env.NODE_ENV === 'production') h['Strict-Transport-Security'] = 'max-age=63072000; includeSubDomains';
  return h;
}

const TRUST_PROXY = process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true';
const RATE_LIMITS = {
  refresh: { windowMs: 60 * 60 * 1000, max: Math.max(1, Number(process.env.REFRESH_RATE_MAX || 5)) },
};
const REFRESH_COOLDOWN_MS = Math.max(10000, Number(process.env.REFRESH_COOLDOWN_MS || 60000));
const rateBuckets = new Map();
let lastRefreshStart = 0;

function clientIp(req) {
  if (TRUST_PROXY) {
    const cf = String(req.headers['cf-connecting-ip'] || '').trim();
    if (cf) return cf;
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (xff) return xff;
  }
  return req.socket.remoteAddress || 'unknown';
}

function rateLimit(scope, ip) {
  const cfg = RATE_LIMITS[scope];
  const key = scope + '|' + ip;
  const now = Date.now();
  let b = rateBuckets.get(key);
  if (!b || now >= b.reset) {
    b = { count: 0, reset: now + cfg.windowMs };
    rateBuckets.set(key, b);
  }
  b.count += 1;
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets) if (now >= v.reset) rateBuckets.delete(k);
  }
  if (b.count > cfg.max) return { ok: false, retry: Math.max(1, Math.ceil((b.reset - now) / 1000)) };
  return { ok: true, retry: 0 };
}

function rateLimitResponse(res, retry) {
  return sendJson(res, 429, { error: 'Too many requests. Try again shortly.' }, { 'Retry-After': String(retry) });
}

function sendJson(res, status, obj, extra = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...securityHeaders(),
    ...extra,
  });
  res.end(JSON.stringify(obj));
}

let PORT = Number(process.env.PORT || process.env.MODEL_RADAR_PORT || 8792);
const HOST = process.env.HOST || '127.0.0.1';

async function pickFreePort(preferred) {
  const net = await import('node:net');
  for (let p = preferred; p <= preferred + 12; p++) {
    const free = await new Promise(resolve => {
      const srv = net.createServer();
      srv.once('error', () => resolve(false));
      srv.once('listening', () => srv.close(() => resolve(true)));
      srv.listen(p, '127.0.0.1');
    });
    if (free) return p;
  }
  return preferred;
}

function metaForClient() {
  const m = { ...snapshot.meta };
  delete m.changes;
  m.refreshIntervalMs = REFRESH_MS;
  return m;
}

// Browsers send Origin on cross-site POSTs. Reject cross-origin refresh triggers (CSRF protection).
function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // non-browser clients (curl, smoke tests) carry no Origin
  try {
    const o = new URL(origin);
    return o.host.toLowerCase() === String(req.headers.host || '').toLowerCase();
  } catch { return false; }
}

const server = http.createServer(async (req, res) => {
  const host = String(req.headers.host || '').toLowerCase();
  const allowedHosts = (process.env.ALLOWED_HOSTS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const localHosts = ['127.0.0.1:' + PORT, 'localhost:' + PORT, '[::1]:' + PORT].map(s => s.toLowerCase());
  const loopbackBind = ['127.0.0.1', 'localhost', '::1'].includes(String(HOST).toLowerCase());
  // ALLOWED_HOSTS wins when set; otherwise a loopback-bound server only answers to localhost names (DNS-rebinding guard).
  const hostOk = allowedHosts.length ? (allowedHosts.includes(host) || localHosts.includes(host)) : (!loopbackBind || localHosts.includes(host));
  if (!hostOk) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', ...securityHeaders() });
    return res.end('Forbidden host');
  }
  const url = new URL(req.url, 'http://127.0.0.1:' + PORT);
  const pathname = url.pathname;

  if (req.method === 'GET' && STATIC[pathname]) {
    try {
      const buf = fs.readFileSync(path.join(PUBLIC_DIR, STATIC[pathname][0]));
      res.writeHead(200, { 'Content-Type': STATIC[pathname][1], 'Cache-Control': 'no-store', ...securityHeaders() });
      return res.end(buf);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('Missing file');
    }
  }

  if (pathname === '/favicon.ico') { res.writeHead(302, { Location: '/favicon.svg' }); return res.end(); }

  if (req.method === 'GET' && pathname === '/api/models') {
    const meta = { ...metaForClient(), changes: (snapshot.meta.changes || changes).slice(0, 80) };
    return sendJson(res, 200, { meta, models: snapshot.models, labs: snapshot.labs, platforms: snapshot.platforms || [] });
  }
  if (req.method === 'GET' && pathname === '/api/status') {
    return sendJson(res, 200, metaForClient());
  }
  if (req.method === 'GET' && pathname === '/api/events') {
    if (sseClients.size >= 500) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', ...securityHeaders() });
      return res.end('Too many connections');
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
      ...securityHeaders(),
    });
    res.write('retry: 3000\n\n');
    res.write('event: hello\ndata: ' + JSON.stringify({ versionId: snapshot.meta.versionId, refreshing: snapshot.meta.refreshing }) + '\n\n');
    sseClients.add(res);
    const keep = setInterval(() => { try { res.write(': keep-alive\n\n'); } catch {} }, 20000);
    req.on('close', () => { clearInterval(keep); sseClients.delete(res); });
    return;
  }
  if (req.method === 'POST' && pathname === '/api/refresh') {
    if (!isSameOrigin(req)) return sendJson(res, 403, { error: 'Cross-origin request rejected' });
    const rl = rateLimit('refresh', clientIp(req));
    if (!rl.ok) return rateLimitResponse(res, rl.retry);
    if (Date.now() - lastRefreshStart < REFRESH_COOLDOWN_MS) {
      return rateLimitResponse(res, Math.max(1, Math.ceil((REFRESH_COOLDOWN_MS - (Date.now() - lastRefreshStart)) / 1000)));
    }
    if (!refreshing) lastRefreshStart = Date.now();
    if (!refreshing) refreshNow('manual');
    return sendJson(res, 202, { ok: true, refreshing: true });
  }
  if (req.method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, models: snapshot.models.length, fetchedAt: snapshot.meta.fetchedAt, versionId: snapshot.meta.versionId });
  }
  sendJson(res, 404, { error: 'Not found' });
});

server.requestTimeout = 15000;
server.headersTimeout = 10000;
server.keepAliveTimeout = 65000;

async function main() {
  PORT = await pickFreePort(PORT);
  loadPersisted();
  const hadCache = snapshot.models.length > 0;
  if (hadCache) {
    console.log('Loaded cached snapshot: ' + snapshot.models.length + ' models from ' + snapshot.meta.fetchedAt);
    // Listen immediately, then refresh in the background.
    server.listen(PORT, HOST, () => announce());
    refreshNow('startup');
  } else {
    console.log('Fetching live model catalogs (OpenRouter + models.dev)…');
    await refreshNow('initial');
    if (!snapshot.models.length) console.warn('WARNING: initial fetch failed — the UI will show an error until a refresh succeeds. ' + (snapshot.meta.lastError || ''));
    server.listen(PORT, HOST, () => announce());
  }
  timer = setInterval(() => {
    const due = !snapshot.meta.nextRefreshAt || Date.now() >= snapshot.meta.nextRefreshAt;
    if (due && !refreshing) refreshNow('scheduled');
  }, 15000);
  timer.unref?.();
}

function announce() {
  const url = 'http://127.0.0.1:' + PORT + '/';
  console.log('Model Radar v4 is live at ' + url);
  console.log('  Catalog : ' + snapshot.models.length + ' models from ' + snapshot.labs.length + ' labs');
  console.log('  Refresh : every ' + REFRESH_MINUTES + ' min (auto) · manual via UI or POST /api/refresh');
  console.log('  Sources : OpenRouter /api/v1/models + models.dev /api.json');
  if (process.env.NODE_ENV === 'production' && !(process.env.ALLOWED_HOSTS || '').trim()) console.warn('[warn] ALLOWED_HOSTS not set; Host header check is disabled (recommended for production).');
  if (!NO_OPEN) {
    try {
      if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      else if (process.platform === 'darwin') spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
      else spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    } catch { /* browser launch is best-effort */ }
  }
}

process.on('SIGINT', () => { try { server.close(); } catch {} process.exit(0); });
process.on('SIGTERM', () => { try { server.close(); } catch {} process.exit(0); });

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) main().catch(err => { console.error('Fatal startup error:', err); process.exit(1); });

export { buildMdIndex, buildCatalog, buildPlatforms, seedChanges, diffCatalogs, diffPlatforms, doRefresh };
