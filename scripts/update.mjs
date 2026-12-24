// Quarterly clip maintenance for Thai TV 90s–2000s.
//
//   node scripts/update.mjs              check every clip, drop dead ones, search for new ones, write the data files
//                                        (the workflow does this quarterly and runs --check-only in the other months)
//   node scripts/update.mjs --check-only only remove dead clips
//   node scripts/update.mjs --dry-run    report what would change, write nothing
//
// Environment:
//   YT_API_KEY        YouTube Data API v3 key. Without it, clips are checked through YouTube's public
//                     embed-info endpoint (oEmbed) and no new clips are searched.
//   QUOTA_BUDGET      API units this run may spend (default 9000; the free daily quota is 10000).
//   MAX_NEW_PER_CHANNEL  new clips a channel may gain per run (default 25).
//   MAX_REMOVE_SHARE  stop without removing anything if more than this share of clips looks dead (default 0.15),
//                     because that usually means YouTube or the network failed, not the clips.

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { accept, cleanTitle, allYearQueries, RECENT_QUERIES, SEARCH_REGION } from "./rules.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const F = { d00: path.join(ROOT, "data.js"), d90: path.join(ROOT, "data90.js"), state: path.join(ROOT, "data", "state.json"), log: path.join(ROOT, "UPDATES.md") };
const args = new Set(process.argv.slice(2));
const DRY = args.has("--dry-run"), CHECK_ONLY = args.has("--check-only");
const KEY = process.env.YT_API_KEY || "";
const BUDGET = +(process.env.QUOTA_BUDGET || 9000);
const MAX_NEW = +(process.env.MAX_NEW_PER_CHANNEL || 25);
const MAX_REMOVE_SHARE = +(process.env.MAX_REMOVE_SHARE || 0.15);
const YEAR_QUERIES_PER_RUN = +(process.env.YEAR_QUERIES_PER_RUN || 60);
const today = new Date().toISOString().slice(0, 10);
let units = 0;

// ---------- load data ----------
function load() {
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(F.d00, "utf8"), ctx);
  vm.runInContext(fs.readFileSync(F.d90, "utf8"), ctx);
  return { CH: ctx.window.CHANNELS, N90: ctx.window.CLIPS90 };
}
const { CH, N90 } = load();
const state = fs.existsSync(F.state) ? JSON.parse(fs.readFileSync(F.state, "utf8")) : {};
state.cursor ||= 0; state.removed ||= {};
const all = [];   // [clip, list it lives in, channel key]
for (const c of CH) for (const x of c.clips) all.push([x, c.clips, c.key]);
for (const k in N90) for (const x of N90[k]) all.push([x, N90[k], k]);
const have = new Set(all.map(a => a[0][0]));
console.log(`Loaded ${all.length} clips. API key: ${KEY ? "yes" : "no"}.${DRY ? " Dry run." : ""}`);

// ---------- helpers ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function api(endpoint, params, cost) {
  if (units + cost > BUDGET) throw new Error("budget");
  units += cost;
  const u = new URL("https://www.googleapis.com/youtube/v3/" + endpoint);
  for (const [k, v] of Object.entries({ ...params, key: KEY })) u.searchParams.set(k, v);
  for (let i = 0; i < 3; i++) {
    const r = await fetch(u);
    if (r.ok) return r.json();
    const body = await r.text();
    if (r.status === 403 && /quota/i.test(body)) throw new Error("quota");
    if (r.status >= 500) { await sleep(1500 * (i + 1)); continue; }
    throw new Error(`API ${endpoint} ${r.status}: ${body.slice(0, 200)}`);
  }
  throw new Error(`API ${endpoint} failed`);
}
const isoSecs = d => { const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(d || ""); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };
const decode = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
// why a video cannot play in the TV, or "" when it can
function problem(item) {
  if (!item) return "removed";
  const s = item.status || {}, rr = (item.contentDetails || {}).regionRestriction || {};
  if (s.uploadStatus && !["processed", "uploaded"].includes(s.uploadStatus)) return "removed";
  if (s.privacyStatus === "private") return "private";
  if (s.embeddable === false) return "embedding off";
  if ((rr.blocked || []).includes("TH") || (rr.allowed && !rr.allowed.includes("TH"))) return "blocked in Thailand";
  return "";
}
async function details(ids) {               // id -> videos.list item (status, contentDetails, snippet)
  const out = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const j = await api("videos", { part: "status,contentDetails,snippet", id: ids.slice(i, i + 50).join(","), maxResults: 50 }, 1);
    for (const it of j.items || []) out.set(it.id, it);
  }
  return out;
}
async function oembed(id) {                  // keyless check: "" fine, a reason, or null when unsure
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://www.youtube.com/watch?v=" + id)}`);
      if (r.ok) return "";
      if (r.status === 401 || r.status === 403) return "embedding off";
      if (r.status === 404 || r.status === 400) return "removed";
    } catch { }
    await sleep(800);
  }
  return null;
}

// ---------- 1. find dead clips ----------
const dead = new Map();   // id -> reason
let unsure = 0;
if (KEY) {
  const ids = [...have];
  try {
    const info = await details(ids);
    for (const id of ids) { const p = problem(info.get(id)); if (p) dead.set(id, p); }
  } catch (e) { console.log("Check stopped:", e.message); unsure = ids.length; }
} else {
  const ids = [...have]; let i = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (i < ids.length) { const id = ids[i++]; const p = await oembed(id); if (p === null) unsure++; else if (p) dead.set(id, p); }
  }));
}
let removed = [];
const share = dead.size / have.size;
if (unsure > have.size * 0.05) console.log(`Skipping removals: ${unsure} clips could not be checked.`);
else if (share > MAX_REMOVE_SHARE) console.log(`Skipping removals: ${dead.size} of ${have.size} look dead (${(share * 100).toFixed(1)}%), above the ${MAX_REMOVE_SHARE * 100}% safety limit.`);
else {
  for (const [x, list, k] of all) if (dead.has(x[0])) { list.splice(list.indexOf(x), 1); removed.push([k, x, dead.get(x[0])]); state.removed[x[0]] = today; have.delete(x[0]); }
  console.log(`Removed ${removed.length} dead clips.`);
}

// ---------- 2. search for new clips ----------
const added = [];
let searched = 0;
if (KEY && !CHECK_ONLY) {
  const found = new Map();   // id -> [channel, title]
  const since = state.lastSearch ? new Date(state.lastSearch).toISOString() : new Date(Date.now() - 120 * 864e5).toISOString();
  const yq = allYearQueries();
  const jobs = [];
  for (const k in RECENT_QUERIES) for (const q of RECENT_QUERIES[k]) jobs.push([k, q, { order: "date", publishedAfter: since }]);
  for (let i = 0; i < Math.min(YEAR_QUERIES_PER_RUN, yq.length); i++) { const [k, q] = yq[(state.cursor + i) % yq.length]; jobs.push([k, q, {}]); }
  try {
    for (const [k, q, extra] of jobs) {
      if (units + 100 + 20 > BUDGET) break;          // keep a little for the details call
      const j = await api("search", { part: "snippet", type: "video", maxResults: 50, q, regionCode: "TH", relevanceLanguage: "th", ...SEARCH_REGION[k], videoEmbeddable: "true", ...extra }, 100);
      searched++;
      for (const it of j.items || []) {
        const id = it.id && it.id.videoId; if (!id || have.has(id) || state.removed[id] || found.has(id)) continue;
        found.set(id, [k, decode(it.snippet.title || "")]);
      }
    }
  } catch (e) { console.log("Search stopped:", e.message); }
  state.cursor = (state.cursor + searched) % yq.length;
  if (searched) state.lastSearch = new Date().toISOString();
  // durations and playability for every candidate
  let info = new Map();
  try { info = await details([...found.keys()]); } catch (e) { console.log("Details stopped:", e.message); }
  const byCh = {}, seenTitles = new Set(all.map(a => a[0][1].toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")));
  for (const [id, [k, t]] of found) {
    const it = info.get(id); if (!it || problem(it)) continue;
    const title = decode(it.snippet.title || t), y = accept(k, title, isoSecs(it.contentDetails.duration));
    if (!y) continue;
    const label = cleanTitle(title), tk = label.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    if (seenTitles.has(tk)) continue; seenTitles.add(tk);
    (byCh[k] ||= []).push([id, label, y]);
  }
  // cap per channel, spreading picks across years
  for (const k in byCh) {
    const byYear = {}; for (const x of byCh[k]) (byYear[x[2]] ||= []).push(x);
    const ys = Object.keys(byYear).sort(), pick = [];
    while (pick.length < MAX_NEW && ys.some(y => byYear[y].length)) for (const y of ys) if (byYear[y].length && pick.length < MAX_NEW) pick.push(byYear[y].shift());
    for (const x of pick) {
      if (x[2] < 2000) (N90[k] ||= []).push(x); else CH.find(c => c.key === k).clips.push(x);
      have.add(x[0]); added.push([k, x]);
    }
  }
  console.log(`Searched ${searched} queries, ${found.size} candidates, added ${added.length}.`);
} else if (!KEY && !CHECK_ONLY) console.log("No YT_API_KEY: skipping the search for new clips.");

// ---------- 3. write ----------
const fmt = arr => arr.map(x => "    " + JSON.stringify(x)).join(",\n");
function writeData() {
  for (const c of CH) c.clips.sort((a, b) => (a[2] || 0) - (b[2] || 0));
  for (const k in N90) N90[k].sort((a, b) => (a[2] || 0) - (b[2] || 0));
  const d = `// Thai TV, 2000–2009. Every entry is a YouTube video id + label + year (CE).\n// Maintained by scripts/update.mjs (runs quarterly on GitHub Actions); hand edits are kept.\nwindow.CHANNELS = [\n`
    + CH.map(c => `  { n: ${c.n}, key: ${JSON.stringify(c.key)}, th: ${JSON.stringify(c.th)}, en: ${JSON.stringify(c.en)}, clips: [\n${fmt(c.clips)}\n  ]}`).join(",\n") + "\n];\n";
  const e = `// Thai TV, 1990–1999: extra clips per channel key, merged into window.CHANNELS by the page. [id, label, year CE]\nwindow.CLIPS90 = {\n`
    + Object.keys(N90).map(k => `  ${k}: [\n${fmt(N90[k])}\n  ]`).join(",\n") + "\n};\n";
  fs.writeFileSync(F.d00, d); fs.writeFileSync(F.d90, e);
}
const total = [...have].length;
let md = `\n## ${today}\n\n${total} clips after this run. Removed ${removed.length}, added ${added.length}`
  + (KEY ? `, ${searched} searches, ${units} API units.` : " (no API key: no search).") + "\n";
if (removed.length) md += "\n<details><summary>Removed</summary>\n\n" + removed.map(([k, x, why]) => `- ${k}: ${x[1]} (${x[0]}): ${why}`).join("\n") + "\n\n</details>\n";
if (added.length) md += "\n<details><summary>Added</summary>\n\n" + added.map(([k, x]) => `- ${k} ${x[2]}: ${x[1]} (${x[0]})`).join("\n") + "\n\n</details>\n";
console.log(md);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
if (DRY) { console.log("Dry run: nothing written."); process.exit(0); }
if (removed.length || added.length) writeData();
state.lastCheck = new Date().toISOString();
fs.mkdirSync(path.dirname(F.state), { recursive: true });
fs.writeFileSync(F.state, JSON.stringify(state, null, 1) + "\n");
const head = "# Clip updates\n\nWritten by the update workflow. Newest first.\n";
const old = fs.existsSync(F.log) ? fs.readFileSync(F.log, "utf8").replace(head, "") : "";
fs.writeFileSync(F.log, head + md + old);
