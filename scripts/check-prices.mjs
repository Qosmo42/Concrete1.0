/**
 * PRICE CHECKER.  Run it with:  npm run prices
 *
 * Searches Amazon, Flipkart and Myntra for every product, keeps only listings that are clearly
 * the same product in the same size, and saves them to lib/prices.json for the website.
 * Nykaa and Tira turn automated visitors away, so their prices are kept by hand in
 * scripts/manual-prices.json. We say who we are and never try to get around a store's block.
 *
 *   npm run prices                  check everything
 *   npm run prices -- --match-only  re-apply the matching rules to the last download
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { targets } from "./price-targets.mjs";

const ROOT = new URL("..", import.meta.url), CACHE = new URL(".cache/price-listings.json", ROOT), OUT = new URL("lib/prices.json", ROOT);
const HEADERS = { "User-Agent": "GlowupGuruPriceCheck/1.0", "Accept-Language": "en-IN" };
const PAUSE = 3000; // be a polite visitor: one page per store every three seconds
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (s) => s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;|&#39;|&rsquo;|’/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const rupees = (s) => Math.round(Number(String(s).replace(/[^\d.]/g, "")));

const stores = {
  amazon: {
    url: (q) => `https://www.amazon.in/s?k=${encodeURIComponent(q)}`,
    read: (h) => h.split(/(?=<div[^>]*data-asin="[A-Z0-9]{10}"[^>]*data-component-type="s-search-result")/).slice(1).map((b) => {
      const heads = [...b.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => text(m[1]));
      const price = b.match(/class="a-price"[^>]*>\s*<span class="a-offscreen">₹([\d,.]+)/);
      return { title: heads.join(" "), price: price && rupees(price[1]), url: `https://www.amazon.in/dp/${b.match(/data-asin="(\w{10})"/)[1]}` };
    }),
  },
  flipkart: {
    url: (q) => `https://www.flipkart.com/search?q=${encodeURIComponent(q)}`,
    read: (h) => h.split(/(?=<div data-id="[A-Z0-9]{16}")/).slice(1).map((b) => {
      const link = b.match(/href="(\/[^"?]*\/p\/itm\w+)\?pid=(\w+)/), title = b.match(/title="([^"]+)"/);
      const price = b.match(/>₹(?:<!-- -->)?([\d,]+)</);
      const size = text(b).match(/\(?\b\d+(?:\.\d+)? ?(?:ml|g|gm)\b\)?/i);
      return { title: `${title ? text(title[1]) : ""} ${size ? size[0] : ""}`, price: price && rupees(price[1]), url: link && `https://www.flipkart.com${link[1]}?pid=${link[2]}` };
    }),
  },
  myntra: {
    url: (q) => `https://www.myntra.com/${q.toLowerCase().replace(/[^a-z0-9]+/g, "-")}?rawQuery=${encodeURIComponent(q)}`,
    read: (h) => {
      const m = h.match(/window\.__myx = (\{[\s\S]*?\})<\/script>/);
      return m ? (JSON.parse(m[1]).searchData?.results?.products ?? []).filter((p) => p.inventoryInfo?.some((i) => i.available)).map((p) => ({
        title: `${p.brand} ${p.productName} ${p.inventoryInfo.length === 1 ? p.inventoryInfo[0].brandSizeLabel ?? "" : ""}`, price: p.price, url: `https://www.myntra.com/${p.landingPageUrl}` })) : [];
    },
  },
};

async function download(only) {
  // --only=id,id refreshes just those products and keeps the rest of the last download.
  const found = only ? JSON.parse(await readFile(CACHE, "utf8").catch(() => '{"found":{}}')).found : {};
  await Promise.all(Object.entries(stores).map(async ([name, store]) => {
    let refused = 0;
    for (const [id, t] of Object.entries(targets).filter(([id]) => !only || only.includes(id))) {
      try {
        const res = await fetch(store.url(t.q), { headers: HEADERS, signal: AbortSignal.timeout(25000) });
        if (res.status === 403 || res.status === 429 || res.status === 503) { if (++refused >= 3) { console.log(`${name} asked us to stop. Leaving it alone.`); break; } await wait(15000); continue; }
        (found[id] ??= {})[name] = store.read(await res.text()).filter((x) => x.title && x.price && x.url).slice(0, 24);
      } catch (e) { console.log(`${name}, ${id}: ${e.message}`); }
      await wait(PAUSE);
    }
  }));
  await mkdir(new URL(".cache/", ROOT), { recursive: true });
  await writeFile(CACHE, JSON.stringify({ at: new Date().toISOString(), found }, null, 1));
}

const BUNDLE = /\b(combo|kit|set of|pack of [2-9]|pack of two|duo|bundle|sample|\d+ ?x ?\d+|refill|tester|[2-9] ?pcs)\b|\+ ?free|\bx ?[2-9]\b/i;
export const sizesIn = (title) => [...title.matchAll(/(\d+(?:\.\d+)?) ?-?(ml|g|gm|gms|grams?)\b/gi)].map((m) => Number(m[1]));
/** Same product, same size, not a bundle. Anything doubtful is dropped. */
export function sameProduct(title, t) {
  const has = (p) => new RegExp(p, "i").test(title);
  const sizes = sizesIn(title);
  return t.all.every(has) && !t.none.some(has) && !BUNDLE.test(title) && sizes.length > 0 && sizes.every((s) => Math.abs(s - t.size) <= t.size * 0.06);
}

async function match() {
  const { at, found } = JSON.parse(await readFile(CACHE, "utf8"));
  const manual = JSON.parse(await readFile(new URL("scripts/manual-prices.json", ROOT), "utf8").catch(() => "{}"));
  const products = {}, report = [];
  for (const [id, t] of Object.entries(targets)) {
    const offers = Object.entries(found[id] ?? {}).flatMap(([store, list]) => {
      const ok = list.filter((x) => sameProduct(x.title, t)).sort((a, b) => a.price - b.price);
      if (!ok.length) return [];
      // A price far below the store's other listings for the same item is usually a wrong or doubtful one.
      const middle = ok[Math.floor(ok.length / 2)].price;
      const pick = ok.find((x) => x.price >= middle * 0.6) ?? ok[0];
      return [{ store, price: pick.price, url: pick.url, title: pick.title, checked: at.slice(0, 10), how: "checked" }];
    });
    const seen = (manual[id] ?? []).map((m) => ({ ...m, how: "search" })); // last seen, not confirmed today
    // Less than half of what the next store asks is more likely a fake or a mix-up than a bargain.
    offers.sort((a, b) => a.price - b.price);
    while (offers.length > 1 && offers[0].price < offers[1].price * 0.5) console.log(`Skipped a doubtful price: ${id}, ${offers[0].store}, ₹${offers.shift().price}`);
    if (offers.length + seen.length) products[id] = { size: t.size, offers: [...offers, ...seen].map(({ store, price, url, how }) => ({ store, price, url, how })) };
    report.push(`${id} (${t.size})\n` + offers.map((o) => `   ${o.store} ₹${o.price}  ${o.title.slice(0, 160)}`).join("\n"));
  }
  await writeFile(OUT, JSON.stringify({ checkedAt: at, products }, null, 1) + "\n");
  await writeFile(new URL(".cache/price-report.txt", ROOT), report.join("\n")); // read this to double-check the matches
  await writeFile(new URL("lib/prices-date.json", ROOT), JSON.stringify({ checkedAt: at.slice(0, 10) }) + "\n"); // tiny file the browser can load
  console.log(`${Object.keys(products).length} of ${Object.keys(targets).length} products have at least one price.`);
}

if (process.argv[1] && import.meta.url.endsWith(encodeURI(process.argv[1].split("/").pop()))) {
  const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",");
  if (!process.argv.includes("--match-only")) await download(only);
  await match();
}
