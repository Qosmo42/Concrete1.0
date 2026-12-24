import { DEFAULT_SETTINGS } from "./cards.js";

export async function getSettings() {
  const s = await chrome.storage.sync.get("settings");
  return { ...DEFAULT_SETTINGS, ...(s.settings || {}) };
}

export async function saveSettings(settings) {
  await chrome.storage.sync.set({ settings });
}

// Avis de l'utilisateur sur l'acceptation d'Amex, par site : "accepted" | "refused"
export async function getAmexOverride(host) {
  const { amexOverrides = {} } = await chrome.storage.local.get("amexOverrides");
  return amexOverrides[host] || null;
}

export async function setAmexOverride(host, value) {
  const { amexOverrides = {} } = await chrome.storage.local.get("amexOverrides");
  if (value) amexOverrides[host] = value; else delete amexOverrides[host];
  await chrome.storage.local.set({ amexOverrides });
}

// Offres du flux partagé (téléchargées par le service worker)
export async function getFeed() {
  const { feed = { offers: [], fetchedAt: null, error: null } } = await chrome.storage.local.get("feed");
  return feed;
}

// Offres publiques livrées avec l'extension (offres.json), mises à jour à chaque version.
let bundledCache = null;
export async function getBundledOffers() {
  if (bundledCache) return bundledCache;
  try {
    const res = await fetch(chrome.runtime.getURL("offres.json"));
    const data = await res.json();
    bundledCache = (data.offers || []).filter(validateOffer).map((o) => ({ ...o, source: "intégrée" }));
  } catch { bundledCache = []; }
  return bundledCache;
}

export async function getAllOffers(settings) {
  const feed = await getFeed();
  const remote = (feed.offers || []).map((o) => ({ ...o, source: "flux" }));
  // Une offre du flux distant remplace l'offre intégrée de même id.
  const remoteIds = new Set(remote.map((o) => o.id));
  const bundled = (await getBundledOffers()).filter((o) => !remoteIds.has(o.id));
  // Les anciennes offres d'exemple (Nike, Uniqlo) sont maintenant dans offres.json.
  const mine = (settings.myOffers || []).filter((o) => !String(o.id).startsWith("seed_"));
  return [...mine, ...bundled, ...remote];
}

export function validateOffer(o) {
  return o && typeof o === "object" && Array.isArray(o.domains) && o.domains.length > 0 &&
    ["revolut", "amex"].includes(o.issuer) && (o.rates || o.cashback || typeof o.multiplier === "number");
}

export async function refreshFeed(url) {
  if (!url) {
    await chrome.storage.local.set({ feed: { offers: [], fetchedAt: null, error: null } });
    return;
  }
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    const list = Array.isArray(data) ? data : data.offers;
    if (!Array.isArray(list)) throw new Error("format inattendu (tableau « offers » manquant)");
    const offers = list.filter(validateOffer);
    await chrome.storage.local.set({ feed: { offers, fetchedAt: Date.now(), error: null } });
  } catch (e) {
    const feed = await getFeed();
    await chrome.storage.local.set({ feed: { ...feed, error: String(e.message || e) } });
  }
}
