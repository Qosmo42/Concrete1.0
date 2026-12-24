// Finds and loads the effects in /effects. Every .js file there is an effect; nothing has to be registered.
// An effect that fails to load or has a mistake shows up in the list with the error message instead of breaking the app.

export const SETTING_TYPES = ["range", "toggle", "color", "select"];

// true when the local server runs (live reload, saved settings); false on a static host like GitHub Pages
export let liveServer = false;

/**
 * Lists the effect files. Asks the local server first; on a static host it reads effects/index.json,
 * which `npm run build:web` writes.
 * @returns {Promise<{id:string,url:string,version:number}[]>}
 */
export async function listEffects() {
  try {
    const res = await fetch("api/effects");
    if (res.ok && (res.headers.get("content-type") || "").includes("json")) {
      liveServer = true;
      return await res.json();
    }
  } catch {}
  liveServer = false;
  return (await fetch("effects/index.json")).json();
}

/** Imports one effect file. Returns { id, effect } or { id, error }. */
export async function loadEffect(entry) {
  try {
    const mod = await import(new URL(`${entry.url.replace(/^\//, "")}?v=${entry.version}`, document.baseURI).href);
    const effect = mod.default;
    const problems = checkEffect(effect, entry.id);
    if (problems.length) return { id: entry.id, error: problems.join("\n") };
    return { id: entry.id, effect: { type: "2d", fade: 0, settings: {}, ...effect } };
  } catch (err) {
    return { id: entry.id, error: `${err?.name || "Error"}: ${err?.message || err}` };
  }
}

/**
 * Checks an effect object and returns a list of problems in plain words (empty = fine).
 * The same check runs in the tests (npm test), so mistakes show up before a pull request is merged.
 */
export function checkEffect(effect, id = "effect") {
  const p = [];
  const file = `effects/${id}.js`;
  if (!effect || typeof effect !== "object") return [`${file} needs "export default { ... }"`];
  if (typeof effect.name !== "string" || !effect.name.trim()) p.push(`${file}: give the effect a name, e.g. name: "My effect"`);
  const type = effect.type ?? "2d";
  if (type !== "2d" && type !== "shader") p.push(`${file}: type must be "2d" or "shader"`);
  if (type === "2d" && typeof effect.draw !== "function") p.push(`${file}: a 2d effect needs a draw(ctx, frame) function`);
  if (type === "shader" && (typeof effect.fragment !== "string" || !/void\s+main\s*\(/.test(effect.fragment)))
    p.push(`${file}: a shader effect needs a fragment string with void main()`);
  if (effect.fade != null && !(effect.fade >= 0 && effect.fade < 1)) p.push(`${file}: fade must be between 0 and 0.99`);
  for (const [key, s] of Object.entries(effect.settings || {})) {
    const where = `${file}: setting "${key}"`;
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key)) p.push(`${where} must be a simple name like barCount`);
    if (!SETTING_TYPES.includes(s?.type)) { p.push(`${where} needs type ${SETTING_TYPES.join(", ")}`); continue; }
    if (s.default === undefined) p.push(`${where} needs a default value`);
    if (s.type === "range" && !(typeof s.min === "number" && typeof s.max === "number" && s.min < s.max)) p.push(`${where} needs min < max`);
    if (s.type === "range" && !(s.default >= s.min && s.default <= s.max)) p.push(`${where}: default must be between min and max`);
    if (s.type === "color" && !/^#[0-9a-fA-F]{6}$/.test(s.default)) p.push(`${where}: default must be a color like "#ff3366"`);
    if (s.type === "select" && !(Array.isArray(s.options) && s.options.includes(s.default))) p.push(`${where}: default must be one of options`);
    if (s.type === "toggle" && typeof s.default !== "boolean") p.push(`${where}: default must be true or false`);
  }
  return p;
}

/** Current values of an effect's settings: defaults, overridden by what the user saved. */
export function settingValues(effect, saved = {}) {
  const out = {};
  for (const [key, s] of Object.entries(effect.settings || {})) out[key] = saved[key] ?? s.default;
  return out;
}
