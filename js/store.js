// Keeps the records: in memory while the site is open, encrypted in this browser's storage.
import { CONFIG } from "./config.js?v=202612201311";
import { emptyState, sampleState, defaultLists, defaultSettings } from "./defaults.js?v=202612201311";
import { verifyPin, pinCheckValue, deriveDataKey, encryptJSON, decryptJSON, randomB64, ITERATIONS } from "./crypto.js?v=202612201311";
import { todayISO, reqNum } from "./logic.js?v=202612201311";

const K = { vault: "d365acl.vault", localPin: "d365acl.localpin", user: "d365acl.user", tries: "d365acl.tries" };

let state = null;
let key = null;
let salt = null;
let pin = null;
const listeners = new Set();

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { listeners.forEach((fn) => fn(state)); }

export function getState() { return state; }
export function isUnlocked() { return !!key; }
export function userName() { return localStorage.getItem(K.user) || ""; }
export function setUserName(n) { localStorage.setItem(K.user, String(n || "").trim().slice(0, 60)); }

// ------------------------------------------------------------------ PIN
// Which PIN opens this browser: a PIN changed on this browser wins, until a newer PIN is
// published for everyone in config.js (then the published one wins).
export function sitePin() {
  let local = null;
  try {
    const p = JSON.parse(localStorage.getItem(K.localPin) || "null");
    if (p && p.salt && p.check) local = p;
  } catch { /* ignore */ }
  const hasConfig = !!(CONFIG.pinSalt && CONFIG.pinCheck);
  if (local && (!hasConfig || local.cfg === CONFIG.pinCheck)) return { ...local, fromConfig: false };
  if (hasConfig) return { salt: CONFIG.pinSalt, check: CONFIG.pinCheck, fromConfig: true };
  return null;
}
export function hasPublishedPin() { return !!(CONFIG.pinSalt && CONFIG.pinCheck); }
export function hasVault() { return !!localStorage.getItem(K.vault); }

export function lockoutLeft() {
  const t = JSON.parse(localStorage.getItem(K.tries) || '{"n":0,"until":0}');
  return Math.max(0, Math.ceil((t.until - Date.now()) / 1000));
}
function failedTry() {
  const t = JSON.parse(localStorage.getItem(K.tries) || '{"n":0,"until":0}');
  t.n += 1;
  if (t.n >= 5) t.until = Date.now() + Math.min(300, 30 * 2 ** (t.n - 5)) * 1000;
  localStorage.setItem(K.tries, JSON.stringify(t));
}
function goodTry() { localStorage.removeItem(K.tries); }

export async function makePinLines(newPin) {
  const s = randomB64(16);
  return { pinSalt: s, pinCheck: await pinCheckValue(newPin, s) };
}

// Create a PIN for this browser only (used while config.js has no PIN).
export async function createLocalPin(newPin) {
  const lines = await makePinLines(newPin);
  localStorage.setItem(K.localPin, JSON.stringify({ salt: lines.pinSalt, check: lines.pinCheck, cfg: CONFIG.pinCheck || "" }));
  return lines;
}

// Returns "ok" | "wrong" | "locked" | "needs-old-pin"
export async function unlock(enteredPin) {
  if (lockoutLeft() > 0) return "locked";
  const sp = sitePin();
  if (!sp || !(await verifyPin(enteredPin, sp.salt, sp.check))) { failedTry(); return "wrong"; }
  goodTry();
  const vault = readVault();
  if (vault) {
    try {
      const k = await deriveDataKey(enteredPin, vault.salt, vault.iterations || ITERATIONS);
      state = normalize(await decryptJSON(vault, k));
      key = k; salt = vault.salt; pin = enteredPin;
    } catch {
      pin = enteredPin;
      return "needs-old-pin";
    }
  } else {
    pin = enteredPin;
    salt = randomB64(16);
    key = await deriveDataKey(enteredPin, salt);
    state = (await loadSharedFile(enteredPin)) || normalize(sampleState(todayISO()));
    await save("Opened the site for the first time on this browser");
  }
  emit();
  return "ok";
}

// The PIN changed since this browser saved its records: open them with the old PIN.
export async function migrateWithOldPin(oldPin) {
  const vault = readVault();
  try {
    const k = await deriveDataKey(oldPin, vault.salt, vault.iterations || ITERATIONS);
    state = normalize(await decryptJSON(vault, k));
  } catch { return false; }
  salt = randomB64(16);
  key = await deriveDataKey(pin, salt);
  await save("Re-encrypted the records with the new PIN");
  emit();
  return true;
}

export function lock() { key = null; pin = null; salt = null; state = null; emit(); }

function readVault() {
  try { return JSON.parse(localStorage.getItem(K.vault) || "null"); } catch { return null; }
}

async function loadSharedFile(p) {
  if (!CONFIG.sharedDataFile) return null;
  try {
    const res = await fetch(CONFIG.sharedDataFile, { cache: "no-store" });
    if (!res.ok) return null;
    const blob = await res.json();
    const k = await deriveDataKey(p, blob.salt, blob.iterations || ITERATIONS);
    return normalize(await decryptJSON(blob, k));
  } catch { return null; }
}

// Get the shared records file again and merge it into this browser's records.
export async function fetchShared() {
  if (!CONFIG.sharedDataFile) throw new Error("No shared records file is set in config.js.");
  const res = await fetch(CONFIG.sharedDataFile, { cache: "no-store" });
  if (!res.ok) throw new Error("The shared records file couldn't be loaded.");
  const blob = await res.json();
  let other;
  try {
    const k = await deriveDataKey(pin, blob.salt, blob.iterations || ITERATIONS);
    other = normalize(await decryptJSON(blob, k));
  } catch { throw new Error("The shared records file doesn't open with this PIN."); }
  return mergeFrom(other, "Merged the shared records file");
}

// ------------------------------------------------------------------ saving
export async function save(action, ref = "", detail = "") {
  if (!key) throw new Error("Locked");
  if (action) {
    state.log.unshift({ at: new Date().toISOString(), by: userName() || "Unknown", action, ref, detail });
    if (state.log.length > 5000) state.log.length = 5000;
  }
  const blob = await encryptJSON(state, key, salt);
  try {
    localStorage.setItem(K.vault, JSON.stringify(blob));
  } catch (e) {
    throw new Error("This browser has no room left to save the records. Download a backup, then clear old activity in Settings.");
  }
  emit();
}

export async function update(mutator, action, ref = "", detail = "") {
  mutator(state);
  await save(action, ref, detail);
}

// ------------------------------------------------------------------ records
export function uid() { return randomB64(9).replace(/[+/=]/g, "x"); }

export function nextRequestId(s = state) {
  const max = Math.max(s.counters.req || 0, ...s.requests.map((r) => reqNum(r.id)));
  return "REQ-" + String(max + 1).padStart(5, "0");
}
export function nextReviewId(s = state) {
  const max = Math.max(s.counters.rev || 0, ...s.reviews.map((r) => reqNum(r.id)));
  return "REV-" + String(max + 1).padStart(5, "0");
}

export function normalize(s) {
  const base = emptyState();
  const out = { ...base, ...s };
  out.settings = { ...defaultSettings(), ...(s.settings || {}) };
  const dl = defaultLists();
  out.lists = { ...dl, ...(s.lists || {}) };
  for (const k of Object.keys(dl)) if (!Array.isArray(out.lists[k])) out.lists[k] = dl[k];
  out.requests = (s.requests || []).map((r) => ({ roles: [], ...r, uid: r.uid || uid(), roles: Array.isArray(r.roles) ? r.roles : [] }));
  out.reviews = (s.reviews || []).map((v) => ({ removeRoles: [], ...v, uid: v.uid || uid() }));
  out.counters = { req: 0, rev: 0, ...(s.counters || {}) };
  out.log = Array.isArray(s.log) ? s.log : [];
  return out;
}

// ------------------------------------------------------------------ backup and import
export async function backupBlob() {
  return encryptJSON(state, key, salt);
}

export async function readBackupFile(text, filePin) {
  let blob;
  try { blob = JSON.parse(text); } catch { throw new Error("This isn't a backup file from this website."); }
  if (blob.format === "d365-access-control") return normalize(blob);
  if (blob.format !== "d365-access-control-encrypted") throw new Error("This isn't a backup file from this website.");
  const k = await deriveDataKey(filePin || pin, blob.salt, blob.iterations || ITERATIONS);
  try { return normalize(await decryptJSON(blob, k)); } catch { throw new Error("WRONG_PIN"); }
}

export async function replaceAll(newState, why) {
  state = normalize(newState);
  await save(why || "Replaced all records from a backup file");
}

// Adds records from another browser's backup. Same record (same uid): the newer edit wins.
// Different records with the same number get the next free number.
export async function mergeFrom(other, why) {
  const summary = { added: 0, updated: 0, renumbered: 0 };
  const mergeList = (mine, theirs, nextId) => {
    for (const rec of theirs) {
      const i = mine.findIndex((x) => x.uid === rec.uid);
      if (i >= 0) {
        if ((rec.updatedAt || "") > (mine[i].updatedAt || "")) { mine[i] = rec; summary.updated++; }
      } else {
        const copy = { ...rec };
        if (mine.some((x) => x.id === copy.id)) { copy.id = nextId(); summary.renumbered++; }
        mine.push(copy); summary.added++;
      }
    }
  };
  mergeList(state.requests, other.requests, () => nextRequestId());
  mergeList(state.reviews, other.reviews, () => nextReviewId());
  state.counters.req = Math.max(state.counters.req, other.counters.req || 0, ...state.requests.map((r) => reqNum(r.id)));
  state.counters.rev = Math.max(state.counters.rev, other.counters.rev || 0, ...state.reviews.map((r) => reqNum(r.id)));
  const seen = new Set(state.log.map((l) => l.at + l.action + l.ref));
  for (const l of other.log || []) if (!seen.has(l.at + l.action + l.ref)) state.log.push(l);
  state.log.sort((a, b) => b.at.localeCompare(a.at));
  state.sample = false;
  await save(why || "Merged records from a backup file", "", `${summary.added} added, ${summary.updated} updated, ${summary.renumbered} renumbered`);
  return summary;
}

// Change the PIN this browser uses for its records (and its own PIN if config.js has none).
export async function reencryptWithPin(newPin) {
  await createLocalPin(newPin);
  pin = newPin;
  salt = randomB64(16);
  key = await deriveDataKey(newPin, salt);
  await save("Changed the PIN on this browser");
}

export function currentPinMatches(p) { return !!pin && p === pin; }

// Change the PIN for this browser: check the current one, then re-lock the records with the new one.
export async function changePin(current, next) {
  if (!currentPinMatches(current)) return "wrong";
  await reencryptWithPin(next);
  return "ok";
}

export function wipeBrowser() {
  Object.values(K).forEach((k) => localStorage.removeItem(k));
  lock();
}
