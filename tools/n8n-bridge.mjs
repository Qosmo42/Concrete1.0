// Bridge between the Studio and the shared n8n instance (public REST API v1).
// Ownership rule: a workflow belongs to Supreme Roofing only if it carries the owner tag.
// Every read and every write re-checks it server-side; the browser never talks to n8n directly.

import { supremeTemplates } from './n8n-templates.mjs';

export class N8nError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const cfg = () => ({
  base: String(process.env.N8N_API_URL || 'http://127.0.0.1:5678').trim().replace(/\/+$/, ''),
  key: String(process.env.N8N_API_KEY || '').trim(),
  tag: String(process.env.N8N_OWNER_TAG || 'supreme-roofing').trim().toLowerCase(),
  studioUrl: String(process.env.STUDIO_PUBLIC_URL || 'http://host.docker.internal:9920').trim().replace(/\/+$/, ''),
});

const SETTINGS_KEYS = [
  'executionOrder', 'timezone', 'saveDataErrorExecution', 'saveDataSuccessExecution',
  'saveManualExecutions', 'saveExecutionProgress', 'executionTimeout', 'errorWorkflow', 'callerPolicy',
];

async function call(method, path, body) {
  const { base, key } = cfg();
  if (!key) throw new N8nError(412, 'N8N_API_KEY is missing. Create it in n8n → Settings → n8n API and paste it under Connectors.');
  let r;
  try {
    r = await fetch(`${base}/api/v1${path}`, {
      method,
      headers: { 'X-N8N-API-KEY': key, Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(60000),
    });
  } catch (e) {
    throw new N8nError(502, `No se pudo conectar con n8n en ${base} (${e.cause?.code || e.message}).`);
  }
  const text = await r.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { message: text }; }
  if (!r.ok) {
    const msg = r.status === 401 ? 'n8n rechazó la API key (401). Revisa N8N_API_KEY.' : `n8n ${r.status}: ${data.message || text.slice(0, 200)}`;
    throw new N8nError(r.status, msg);
  }
  return data;
}

const tagNames = (wf) => (wf.tags || []).map((t) => String(t.name ?? t).toLowerCase());
export const isOwned = (wf) => tagNames(wf).includes(cfg().tag);

async function getOwned(id) {
  const wf = await call('GET', `/workflows/${encodeURIComponent(id)}`);
  if (!isOwned(wf)) throw new N8nError(403, 'Ese workflow no pertenece al ecosistema Supreme Roofing.');
  return wf;
}

const shortType = (t) => String(t || '').replace(/^n8n-nodes-base\./, '').replace(/^@n8n\/n8n-nodes-langchain\./, 'ai.');

function webhooksOf(wf) {
  const { base } = cfg();
  return (wf.nodes || [])
    .filter((n) => n.type === 'n8n-nodes-base.webhook' && !n.disabled)
    .map((n) => {
      const path = String(n.parameters?.path || n.webhookId || '').replace(/^\/+/, '');
      return { node: n.name, method: n.parameters?.httpMethod || 'GET', path, url: `${base}/webhook/${path}` };
    });
}

function roleOf(hooks) {
  const urls = hooks.map((h) => h.url);
  if (process.env.PUBLISH_WEBHOOK_URL && urls.includes(process.env.PUBLISH_WEBHOOK_URL.trim())) return 'publish';
  if (process.env.CRM_WEBHOOK_URL && urls.includes(process.env.CRM_WEBHOOK_URL.trim())) return 'crm';
  if (process.env.PROMPT_WEBHOOK_URL && urls.includes(process.env.PROMPT_WEBHOOK_URL.trim())) return 'prompts';
  if (process.env.ENGINE_WEBHOOK_URL && urls.includes(process.env.ENGINE_WEBHOOK_URL.trim())) return 'engine';
  if (process.env.ORCHESTRATOR_WEBHOOK_URL && urls.includes(process.env.ORCHESTRATOR_WEBHOOK_URL.trim())) return 'orchestrator';
  if (process.env.WEEK_WEBHOOK_URL && urls.includes(process.env.WEEK_WEBHOOK_URL.trim())) return 'week';
  if (process.env.REVIEW_WEBHOOK_URL && urls.includes(process.env.REVIEW_WEBHOOK_URL.trim())) return 'review';
  if (process.env.AUDITOR_WEBHOOK_URL && urls.includes(process.env.AUDITOR_WEBHOOK_URL.trim())) return 'auditor';
  if (process.env.SIGHT_WEBHOOK_URL && urls.includes(process.env.SIGHT_WEBHOOK_URL.trim())) return 'sight';
  if (process.env.DIRECTOR_WEBHOOK_URL && urls.includes(process.env.DIRECTOR_WEBHOOK_URL.trim())) return 'director';
  if (process.env.META_WEBHOOK_URL && urls.includes(process.env.META_WEBHOOK_URL.trim())) return 'meta';
  return null;
}

function summarize(wf) {
  const nodes = wf.nodes || [];
  const activeNodes = nodes.filter((n) => n.type !== 'n8n-nodes-base.stickyNote');
  const hooks = webhooksOf(wf);
  return {
    id: wf.id,
    name: wf.name,
    active: !!wf.active,
    createdAt: wf.createdAt,
    updatedAt: wf.updatedAt,
    nodeCount: activeNodes.length,
    triggers: activeNodes.filter((n) => /trigger|webhook/i.test(n.type) && !n.disabled).map((n) => ({ name: n.name, type: shortType(n.type) })),
    webhooks: hooks,
    tags: tagNames(wf),
    role: roleOf(hooks),
    editorUrl: `/n8n-live/workflow/${wf.id}`,
  };
}

function cleanSettings(s) {
  const out = {};
  for (const k of SETTINGS_KEYS) if (s && s[k] !== undefined && s[k] !== null) out[k] = s[k];
  return out;
}

export function validateWorkflow(wf) {
  if (!String(wf.name || '').trim()) throw new N8nError(400, 'El workflow necesita un nombre.');
  if (!Array.isArray(wf.nodes) || !wf.nodes.length) throw new N8nError(400, 'El workflow necesita al menos un nodo.');
  const names = new Set();
  for (const n of wf.nodes) {
    if (!n || typeof n.name !== 'string' || !n.name.trim()) throw new N8nError(400, 'Hay un nodo sin nombre.');
    if (names.has(n.name)) throw new N8nError(400, `Nombre de nodo repetido: "${n.name}".`);
    names.add(n.name);
    if (typeof n.type !== 'string' || typeof n.typeVersion !== 'number') throw new N8nError(400, `El nodo "${n.name}" no tiene tipo/versión válidos.`);
    if (!Array.isArray(n.position) || n.position.length !== 2) throw new N8nError(400, `El nodo "${n.name}" no tiene posición válida.`);
    if (!n.parameters || typeof n.parameters !== 'object' || Array.isArray(n.parameters)) throw new N8nError(400, `Los parámetros de "${n.name}" deben ser un objeto JSON.`);
  }
  for (const [src, byType] of Object.entries(wf.connections || {})) {
    if (!names.has(src)) throw new N8nError(400, `Conexión desde un nodo que no existe: "${src}".`);
    for (const outputs of Object.values(byType || {})) {
      for (const out of outputs || []) {
        for (const c of out || []) {
          if (!c || !names.has(c.node)) throw new N8nError(400, `"${src}" conecta a un nodo que no existe: "${c && c.node}".`);
        }
      }
    }
  }
}

// ───────── Public operations
export async function status() {
  const { base, key, tag, studioUrl } = cfg();
  const out = { base, editorUrl: '/n8n-live/', configured: !!key, reachable: false, authOk: false, tag, studioUrl, error: '' };
  try {
    const r = await fetch(`${base}/healthz`, { signal: AbortSignal.timeout(4000) });
    out.reachable = r.ok;
  } catch (e) {
    out.error = `n8n is not responding at ${base}`;
    return out;
  }
  if (!key) return out;
  try {
    await call('GET', '/workflows?limit=1');
    out.authOk = true;
  } catch (e) {
    out.error = e.message;
  }
  return out;
}

export async function listWorkflows() {
  const { tag } = cfg();
  const all = [];
  let cursor = '';
  for (let page = 0; page < 20; page++) {
    const q = new URLSearchParams({ tags: tag, limit: '100' });
    if (cursor) q.set('cursor', cursor);
    const d = await call('GET', `/workflows?${q}`);
    all.push(...(d.data || []));
    cursor = d.nextCursor || '';
    if (!cursor) break;
  }
  return all.filter(isOwned).map(summarize).sort((a, b) => a.name.localeCompare(b.name));
}

export async function getWorkflow(id) {
  const wf = await getOwned(id);
  return { ...summarize(wf), nodes: wf.nodes || [], connections: wf.connections || {}, settings: cleanSettings(wf.settings) };
}

export async function saveWorkflow(id, patch = {}) {
  const cur = await getOwned(id);
  const next = {
    name: patch.name ?? cur.name,
    nodes: patch.nodes ?? cur.nodes,
    connections: patch.connections ?? cur.connections,
    settings: cleanSettings(patch.settings ?? cur.settings),
  };
  validateWorkflow(next);
  await call('PUT', `/workflows/${encodeURIComponent(id)}`, next);
  return getWorkflow(id);
}

export async function setActive(id, active) {
  await getOwned(id);
  await call('POST', `/workflows/${encodeURIComponent(id)}/${active ? 'activate' : 'deactivate'}`);
  return getWorkflow(id);
}

export async function removeWorkflow(id) {
  const wf = await getOwned(id);
  if (wf.active) await call('POST', `/workflows/${encodeURIComponent(id)}/deactivate`);
  await call('DELETE', `/workflows/${encodeURIComponent(id)}`);
  return { ok: true, id };
}

async function ownerTagId() {
  const { tag } = cfg();
  const d = await call('GET', '/tags?limit=250');
  const hit = (d.data || []).find((t) => String(t.name).toLowerCase() === tag);
  if (hit) return hit.id;
  const created = await call('POST', '/tags', { name: tag });
  return created.id;
}

async function createOwned({ name, nodes, connections, settings }) {
  const def = { name, nodes, connections, settings: cleanSettings(settings) };
  validateWorkflow(def);
  const created = await call('POST', '/workflows', def);
  await call('PUT', `/workflows/${encodeURIComponent(created.id)}/tags`, [{ id: await ownerTagId() }]);
  return getWorkflow(created.id);
}

export async function duplicateWorkflow(id) {
  const wf = await getOwned(id);
  const suffix = Date.now().toString(36).slice(-4);
  const nodes = (wf.nodes || []).map((n) => {
    const copy = { ...n, id: globalThis.crypto.randomUUID(), parameters: structuredClone(n.parameters || {}) };
    if (n.type === 'n8n-nodes-base.webhook') {
      copy.webhookId = globalThis.crypto.randomUUID();
      copy.parameters.path = `${String(n.parameters?.path || 'hook').replace(/\/+$/, '')}-copy-${suffix}`;
    } else if (/chatTrigger/i.test(n.type)) {
      copy.webhookId = globalThis.crypto.randomUUID();
    }
    return copy;
  });
  return createOwned({ name: `${wf.name} (copia)`, nodes, connections: wf.connections || {}, settings: wf.settings });
}

function preserveTriggerIds(currentNodes, nextNodes) {
  const byName = Object.fromEntries((currentNodes || []).map((n) => [n.name, n]));
  for (const n of nextNodes || []) {
    const old = byName[n.name];
    if (!old) continue;
    if (n.type === 'n8n-nodes-base.webhook' || /chatTrigger/i.test(n.type)) {
      if (old.webhookId) n.webhookId = old.webhookId;
      if (old.parameters?.path) n.parameters.path = old.parameters.path;
    }
  }
  return nextNodes;
}

export async function installTemplates({ activate = true, replace = false } = {}) {
  const { studioUrl } = cfg();
  const existing = await listWorkflows();
  const report = [];
  const ids = {};
  for (const key of supremeTemplates({ studioUrl }).map((x) => x.key)) {
    // re-render each template with the ids created so far, so Execute Workflow nodes point at real workflows
    const t = supremeTemplates({ studioUrl, ids }).find((x) => x.key === key);
    const have = existing.find((w) => w.name === t.name);
    if (have && !replace) { ids[key] = have.id; report.push({ key: t.key, name: t.name, id: have.id, created: false }); continue; }
    if (have && replace) {
      const cur = await getOwned(have.id);
      const nodes = preserveTriggerIds(cur.nodes, t.nodes);
      const next = { name: t.name, nodes, connections: t.connections, settings: cleanSettings(t.settings) };
      validateWorkflow(next);
      if (cur.active) await call('POST', `/workflows/${encodeURIComponent(have.id)}/deactivate`);
      await call('PUT', `/workflows/${encodeURIComponent(have.id)}`, next);
      let activeNow = false;
      if (activate) {
        await call('POST', `/workflows/${encodeURIComponent(have.id)}/activate`);
        activeNow = true;
      }
      ids[key] = have.id;
      report.push({ key: t.key, name: t.name, id: have.id, created: false, replaced: true, active: activeNow });
      continue;
    }
    const wf = await createOwned(t);
    ids[key] = wf.id;
    let activeNow = false;
    if (activate) {
      await call('POST', `/workflows/${encodeURIComponent(wf.id)}/activate`);
      activeNow = true;
    }
    report.push({ key: t.key, name: t.name, id: wf.id, created: true, active: activeNow });
  }
  return report;
}

export const templateCatalog = () => supremeTemplates({ studioUrl: cfg().studioUrl }).map(({ key, name, description, nodes }) => ({
  key, name, description, nodeCount: nodes.filter((n) => n.type !== 'n8n-nodes-base.stickyNote').length,
}));

export async function listExecutions(id, limit = 20) {
  await getOwned(id);
  const d = await call('GET', `/executions?workflowId=${encodeURIComponent(id)}&limit=${Math.min(100, Number(limit) || 20)}`);
  return (d.data || []).map((e) => ({
    id: e.id,
    status: e.status || (e.finished ? 'success' : 'error'),
    mode: e.mode,
    startedAt: e.startedAt,
    stoppedAt: e.stoppedAt,
    durationMs: e.startedAt && e.stoppedAt ? new Date(e.stoppedAt) - new Date(e.startedAt) : null,
  }));
}

const clip = (v, n = 1200) => {
  const s = JSON.stringify(v, null, 2) ?? '';
  return s.length > n ? s.slice(0, n) + '\n…' : s;
};

export async function getExecution(execId) {
  const e = await call('GET', `/executions/${encodeURIComponent(execId)}?includeData=true`);
  await getOwned(e.workflowId);
  const runData = e.data?.resultData?.runData || {};
  const nodes = Object.entries(runData).map(([node, runs]) => {
    const last = runs[runs.length - 1] || {};
    const items = (last.data?.main || []).flat().filter(Boolean);
    return {
      node,
      status: last.error ? 'error' : (last.executionStatus || 'success'),
      ms: last.executionTime ?? null,
      items: items.length,
      sample: items.length ? clip(items[0].json) : '',
      error: last.error ? (last.error.message || String(last.error)) : '',
    };
  }).sort((a, b) => (runData[a.node]?.[0]?.startTime || 0) - (runData[b.node]?.[0]?.startTime || 0));
  return {
    id: e.id,
    workflowId: e.workflowId,
    status: e.status,
    mode: e.mode,
    startedAt: e.startedAt,
    stoppedAt: e.stoppedAt,
    lastNode: e.data?.resultData?.lastNodeExecuted || '',
    error: e.data?.resultData?.error?.message || '',
    nodes,
  };
}

export async function runWebhook(id, { node, payload } = {}) {
  const wf = await getOwned(id);
  if (!wf.active) throw new N8nError(409, 'Activa el workflow para poder probar su URL de producción.');
  const hooks = webhooksOf(wf);
  const hook = hooks.find((h) => h.node === node) || hooks[0];
  if (!hook) throw new N8nError(400, 'Este workflow no tiene un Webhook. Los de horario se prueban desde el editor de n8n.');
  const t0 = Date.now();
  const method = String(hook.method || 'GET').toUpperCase();
  let r;
  try {
    r = await fetch(hook.url, {
      method,
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(payload ?? {}),
      signal: AbortSignal.timeout(30000),
    });
  } catch (e) {
    throw new N8nError(502, `El webhook no respondió (${e.cause?.code || e.message}).`);
  }
  const text = await r.text();
  let response;
  try { response = JSON.parse(text); } catch { response = text; }
  return { ok: r.ok, status: r.status, ms: Date.now() - t0, url: hook.url, method, response };
}

// Deliver a Studio payload to an n8n (or any) webhook and turn the reply into a receipt.
export async function deliverToWebhook(url, payload) {
  const t0 = Date.now();
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30000),
  });
  const text = await r.text();
  let reply;
  try { reply = JSON.parse(text); } catch { reply = { raw: text.slice(0, 400) }; }
  if (Array.isArray(reply)) reply = reply[0] || {};
  if (!r.ok) throw new Error(`Webhook HTTP ${r.status}${reply.message ? ': ' + reply.message : ''}`);
  if (reply.status === 'rejected') throw new Error(`n8n rechazó la pieza: ${(reply.problems || []).join('; ') || 'sin detalle'}`);
  return { ms: Date.now() - t0, reply, published: reply.published === true };
}
