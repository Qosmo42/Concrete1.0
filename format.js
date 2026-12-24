// Recording file format, shared by the extension (import) and the MCP server (mcp/server.js).
// Accepts two shapes:
//   simple (what people and AIs write): { "name": "...", "steps": [{ "action": "click", "text": "Delete" }, ...] }
//   exported (what the extension saves): { "profiles": { "<name>": { "clicks": [...], "settings": {...} } } }
const STEP_TYPES = ['goto', 'click', 'dblclick', 'right', 'type'];
const SETTING_KEYS = ['repeat', 'speed', 'interval', 'jitter', 'countdown', 'limit'];

const cleanSettings = s => Object.fromEntries(SETTING_KEYS.filter(k => s?.[k] != null).map(k => [k, Math.max(0, +s[k] || 0)]));

// Only http(s): a javascript: URL in an imported file would run code in the page
function httpUrl(u) {
  try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; }
}

function fromSimple(s, i) {
  const where = `step ${i + 1}`;
  if (!s || !STEP_TYPES.includes(s.action)) throw new Error(`${where}: "action" must be one of ${STEP_TYPES.join(', ')}`);
  const wait = s.wait == null ? (s.action === 'goto' ? 0 : 800) : Math.max(0, +s.wait || 0);
  if (s.action === 'goto') {
    const url = httpUrl(s.url);
    if (!url) throw new Error(`${where}: goto needs an http(s) "url"`);
    return { type: 'goto', url, sel: '', tag: '', text: '', x: 0, y: 0, wait };
  }
  if (!s.text && !s.selector) throw new Error(`${where}: give the visible "text" (or a CSS "selector") of what to ${s.action}`);
  if (s.action === 'type' && typeof s.value !== 'string') throw new Error(`${where}: type needs a "value" string`);
  const step = { type: s.action, sel: String(s.selector || ''), tag: String(s.tag || '').toUpperCase(), text: String(s.text || '').trim(), x: 0, y: 0, wait };
  if (s.action === 'type') step.value = s.value;
  return step;
}

// A step from an exported file: keep known fields only, drop anything broken or unsafe
function fromNative(c) {
  if (!c || typeof c.sel !== 'string' || typeof c.wait !== 'number') return null;
  const type = c.type || 'click';
  if (!STEP_TYPES.includes(type)) return null;
  const step = { type, sel: c.sel, tag: String(c.tag || ''), text: String(c.text || ''), x: +c.x || 0, y: +c.y || 0, wait: Math.max(0, c.wait) };
  if (type === 'goto' && !(step.url = httpUrl(c.url))) return null;
  if (type === 'type') step.value = String(c.value ?? '');
  return step;
}

// Any accepted file -> { name: { clicks, settings } }. Throws a readable error.
function toProfiles(data) {
  const out = {};
  const add = (name, p) => {
    name = String(name).trim().slice(0, 80);
    if (!name || name === '__proto__') throw new Error(`Bad profile name "${name}"`);
    const clicks = Array.isArray(p?.steps) ? p.steps.map(fromSimple)
      : Array.isArray(p?.clicks) ? p.clicks.map(fromNative).filter(Boolean) : null;
    if (!clicks) throw new Error(`"${name}" has no "steps" list`);
    if (!clicks.length) throw new Error(`"${name}" has no usable steps`);
    out[name] = { clicks, settings: cleanSettings(p.settings) };
  };
  if (data?.profiles && typeof data.profiles === 'object') for (const [n, p] of Object.entries(data.profiles)) add(n, p);
  else if (Array.isArray(data?.steps)) add(data.name || 'Imported', data);
  else throw new Error('Expected { "name", "steps": [...] } or an exported { "profiles": {...} } file');
  return out;
}

if (typeof module !== 'undefined') module.exports = { STEP_TYPES, SETTING_KEYS, toProfiles };
