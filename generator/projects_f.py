#!/usr/bin/env python3
"""Fork-F project for saizul.com (FREE models only, fictional sample products only):
  listing = AI E-commerce Product Listing Generator (main + 3 subs + form entry)
Entry points: n8n Form (separate small workflow), GET webhook (custom web UI) and POST webhook (JSON API for the UI).
Usage: SZ_OUT=outdir python3 projects_f.py [listing]
"""
import sys, json
from szlib import *
from projects_a import multi_main, form_entry, arch_note
import ui_f

CATS = ["Fashion", "Electronics", "Grocery", "Beauty", "Home & Kitchen", "Other"]
MAX_PRODUCTS = 3

# helpers shared by every code node of this project (after szlib JS_LIB)
UTIL_JS = r"""
const lc = s => String(s ?? '').toLowerCase();
const digits = s => String(s ?? '').replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c));
const fmtTk = v => 'Tk ' + Math.round(Number(v) || 0).toLocaleString('en-IN');
const plain = s => digits(lc(s)).replace(/(\d),(\d)/g, '$1$2');
// claims a listing must not make unless the seller wrote them
const BAN = [/100\s*%\s*(?:original|authentic|genuine|pure|natural|organic|guaranteed)/i, /\b(?:authentic|genuine|original product|original quality)\b/i,
  /\bthe best\b|\bbest[- ](?:quality|price|seller|selling|in (?:bangladesh|bd|town|the market))\b/i, /\b(?:no\.?\s?1|number one)\b/i, /\bcheapest\b|\blowest price\b/i,
  /\bguarantee(?:d|s)?\b/i, /\blifetime\b/i, /\bfree (?:delivery|shipping|home delivery)\b/i, /\bcash on delivery\b/i,
  /\b(?:cures?|heals?|treats? (?:\w+ ){0,2}(?:disease|illness|infection|cough|cold|diabetes|pain)|prevents? (?:disease|illness|infection)|boosts? (?:your )?immunity|doctor[- ]recommended|clinically (?:proven|tested)|chemical[- ]free)\b/i,
  /\b(?:halal certified|bsti (?:approved|certified)|iso certified|certified organic|fda approved)\b/i, /\bwater ?proof\b|\bwater[- ]?resistan(?:t|ce)\b|\brain(?:proof)?\b/i, /\bpure\b|\bpurest\b|\b100\s*%\s*natural\b/i,
  /(?:১০০\s*%\s*খাঁটি|অরিজিনাল|খাঁটি|গ্যারান্টি|সেরা মানের|সবচেয়ে সস্তা|সবচেয়ে কম দাম|ফ্রি ডেলিভারি|ফ্রি হোম ডেলিভারি|ক্যাশ অন ডেলিভারি|রোগ নিরাময়|রোগ সারায়|রোগ প্রতিরোধ ক্ষমতা বাড়ায়|বৃষ্টি|ওয়াটারপ্রুফ|বিশুদ্ধ|শুদ্ধ|১০০\s*%\s*প্রাকৃতিক|ভেজালমুক্ত)/];
const UNITS = '(mah|hours?|hrs?|gb|tb|watts?|w|mm|cm|inch(?:es)?|kg|gm|grams?|g|ml|litres?|liters?|ltr|l|months?|years?|%|days?|pcs|pieces)';
// a number with a unit, or a taka amount, that is not in the seller's text
function badNumber(p, src) {
  const t = plain(p);
  const has = n => new RegExp('(^|[^\\d.])' + n.replace('.', '\\.') + '(?![\\d])').test(src);
  for (const m of t.matchAll(new RegExp('(\\d+(?:\\.\\d+)?)\\s*' + UNITS + '(?![a-z])', 'g'))) if (!has(m[1])) return m[0];
  for (const m of t.matchAll(/(?:৳|tk\.?|taka|bdt)\s*(\d{2,7})|(\d{2,7})\s*(?:৳|tk|taka|টাকা|bdt)/g)) { const n = m[1] || m[2]; if (!has(n)) return m[0]; }
  return '';
}
function banned(p, src) {
  for (const re of BAN) { const m = String(p).match(re); if (m && !src.includes(lc(m[0]).trim())) return m[0]; }
  return '';
}
// drop every sentence (or bullet) with a banned claim or an invented number; record why
function guardText(s, src, where, flags) {
  const parts = String(s ?? '').split(/(?<=[.!?।])\s+/); const keep = [];
  for (const p of parts) { if (!p.trim()) continue;
    const b = banned(p, src), n = b ? '' : badNumber(p, src);
    if (b) flags.push({ where, phrase: clip(b, 60), why: 'claim not in your product info' });
    else if (n) flags.push({ where, phrase: clip(n, 60), why: 'number not in your product info' });
    else keep.push(p); }
  return keep.join(' ').trim();
}
const stripContact = s => String(s ?? '').replace(/https?:\/\/\S+|www\.\S+/gi, '').replace(/(?:\+?88[\s-]?)?01[3-9]\d{2}[\s-]?\d{3}[\s-]?\d{3}/g, '').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '');
"""

GUARD = "if (!ctx || !ctx.items) throw new Error('Skipped because an earlier step failed.');\n"


def model_js():
    return "ctx.models = (ctx.models || []).concat(String(r.model || 'free model').replace(/^.*\\//, ''));\n"


def sub(wid, name, note, steps):
    """steps: list of (kind, node_name, js). kind = 'code' | 'brief' (must define gbody) | 'llm' | 'parse' (ctx from brief + r)."""
    wf = WF(name, wid)
    wf.note(note, [-460, -320], 440, 280)
    wf.sub_trigger([0, 0])
    names, x, brief = ["Called by parent workflow"], 0, None
    for kind, nm, js in steps:
        x += 220
        if kind == "code":
            wf.code(nm, "const ctx = $input.first().json.ctx;\n" + GUARD + UTIL_JS + js + "\nreturn [{ json: { ctx } }];", [x, 0])
        elif kind == "brief":
            brief = nm
            wf.code(nm, "const ctx = $input.first().json.ctx;\n" + GUARD + UTIL_JS + js + "\nreturn [{ json: { ctx, gbody } }];", [x, 0])
        elif kind == "llm":
            wf.llm(nm, [x, 0])
            # Groq free tier has a tokens-per-minute cap shared by all demos: retry the primary call longer before the fallback
            for n in wf.nodes:
                if n["name"] == nm:
                    n["maxTries"], n["waitBetweenTries"] = 4, 5000
        elif kind == "parse":
            wf.code(nm, "const ctx = $('%s').first().json.ctx; const r = $input.first().json;\n" % brief + model_js() + UTIL_JS + js + "\nreturn [{ json: { ctx } }];", [x, 0])
        names.append(nm)
    wf.chain(*names)
    return wf.dump()


LLM = "Free LLM (Groq gpt-oss → OpenRouter :free)"


# ============================================================================================
# SW1 · Attributes: AI extraction, code normalisation (price, colours, sizes, units) + validation
# ============================================================================================
def sw1():
    sub("szCsListAttr0001", "CS-PL · Product listing · 1 Attributes (AI extract + code normalise)",
        "## Sub-workflow 1 · Attributes\nA fast free model reads each product (English, Bangla or Banglish, or a CSV row) and extracts name, category, colours, sizes, price, material, specs, weight, warranty and search keywords.\n\n"
        "**Code is the judge:** it re-reads the seller's text for the price and old price (tk, taka, ৳, টাকা, dam, ager dam), maps colours from Bangla and Banglish (lal, kalo, nil, সাদা) to standard names, "
        "orders sizes (S to 3XL, shoe sizes, free size), converts weight and volume (gm, kg, গ্রাম, litre) to grams, drops any spec whose numbers are not in the text and checks the required fields for each category. "
        "Then it builds SKUs, handles and every colour x size variant.",
        [("brief", "Build extraction prompt", r"""
const CATS = __CATS__;
""".replace("__CATS__", json.dumps(CATS)) + gbody(
            "`You are a catalog data specialist for an online shop in Bangladesh. Read each product below (it can be English, Bangla in Bengali script, Banglish, or a CSV row; contact details are masked) and extract facts only. Never invent a value that is not written: use an empty string, 0 or [] when it is missing.\nPRODUCTS: ${JSON.stringify(ctx.items)}\nReturn items, one per product with the same n. Fields: n, name (clean English product name, no price, no brand unless written), name_bn (the product name in Bangla script, translate if needed), category (one of: ${CATS.join(', ')}), product_type (1-3 words, e.g. Panjabi, Wireless earbuds, Honey), brand (only if written, else empty), material (fabric or material if written), colours (list, as written), sizes (list, as written), price_bdt (selling price, number), compare_at_bdt (old or regular price if a discount is written, else 0), weight_text (net weight or volume as written), dimensions_text (size or dimensions as written), specs (list of {name, value} for technical or product facts exactly as the seller wrote them, max 8, short; do not reinterpret words), warranty_text (as written), stock_qty (number or 0), origin (place or country if written), usage (care, storage or how-to-use instructions if written, short English), audience (who it is for, only if written), search_keywords (3-6 phrases shoppers in Bangladesh type on Google or marketplaces to find this product, English, lower case).`",
            schema=S({"items": LIST({"n": NUM, "name": STR, "name_bn": STR, "category": STR, "product_type": STR, "brand": STR, "material": STR, "colours": ARR, "sizes": ARR,
                                     "price_bdt": NUM, "compare_at_bdt": NUM, "weight_text": STR, "dimensions_text": STR, "specs": LIST({"name": STR, "value": STR}),
                                     "warranty_text": STR, "stock_qty": NUM, "origin": STR, "usage": STR, "audience": STR, "search_keywords": ARR})}),
            temp=0.1, fast=True, max_tokens=3500)),
         ("llm", LLM, ""),
         ("parse", "Normalise + validate (code)", r"""
const CATS = __CATS__;
const a = gjson(r) || {}; const by = {}; for (const it of arr(a.items)) by[Number(it.n)] = it;
const CMAP = { 'off white': 'Off-white', 'off-white': 'Off-white', 'navy blue': 'Navy', 'sky blue': 'Sky blue', 'royal blue': 'Royal blue', 'bottle green': 'Bottle green', 'olive green': 'Olive',
  red: 'Red', lal: 'Red', 'লাল': 'Red', maroon: 'Maroon', 'মেরুন': 'Maroon', black: 'Black', kalo: 'Black', 'কালো': 'Black', white: 'White', sada: 'White', shada: 'White', 'সাদা': 'White',
  blue: 'Blue', nil: 'Blue', neel: 'Blue', 'নীল': 'Blue', navy: 'Navy', green: 'Green', sobuj: 'Green', 'সবুজ': 'Green', olive: 'Olive', mint: 'Mint', yellow: 'Yellow', holud: 'Yellow', 'হলুদ': 'Yellow',
  pink: 'Pink', golapi: 'Pink', 'গোলাপি': 'Pink', grey: 'Grey', gray: 'Grey', 'ধূসর': 'Grey', brown: 'Brown', 'বাদামি': 'Brown', beige: 'Beige', cream: 'Cream', orange: 'Orange', komola: 'Orange', 'কমলা': 'Orange',
  purple: 'Purple', begun: 'Purple', 'বেগুনি': 'Purple', gold: 'Gold', 'সোনালি': 'Gold', silver: 'Silver', 'রুপালি': 'Silver', natural: 'Natural', khaki: 'Khaki', teal: 'Teal', peach: 'Peach' };
const normColour = c => { const k = lc(c).trim().replace(/\s+/g, ' '); if (!k) return ''; if (CMAP[k]) return CMAP[k];
  const w = Object.keys(CMAP).sort((x, y) => y.length - x.length).find(x => /[ঀ-৿]/.test(x) ? k.includes(x) : new RegExp('\\b' + x + '\\b').test(k));
  return w ? CMAP[w] : clip(k.replace(/\b\w/g, m => m.toUpperCase()), 24); };
const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL'];
const normSize = s => { let k = String(s).toUpperCase().replace(/\s+/g, '').replace('EXTRALARGE', 'XL').replace('LARGE', 'L').replace('MEDIUM', 'M').replace('SMALL', 'S');
  if (/^(FREE|FREESIZE|ONESIZE|ফ্রিসাইজ)$/.test(k)) return 'Free size'; if (k === '2XL') k = 'XXL'; if (k === 'XXXL') k = '3XL';
  if (SIZE_ORDER.includes(k)) return k; const n = k.match(/^(\d{2})(?:IN|INCH|")?$/); return n ? n[1] : ''; };
const sortSizes = l => [...new Set(l)].sort((x, y) => { const ix = SIZE_ORDER.indexOf(x), iy = SIZE_ORDER.indexOf(y); return (ix < 0 ? 100 + (Number(x) || 0) : ix) - (iy < 0 ? 100 + (Number(y) || 0) : iy); });
const CATCODE = { Fashion: 'FA', Electronics: 'EL', Grocery: 'GR', Beauty: 'BE', 'Home & Kitchen': 'HK', Other: 'OT' };
const CATKW = [['Fashion', /panjabi|punjabi|saree|sari|kurti|kameez|three ?piece|t-?shirt|shirt|polo|jeans|trouser|hijab|abaya|shoe|sandal|sneaker|lungi|shawl|শাড়ি|পাঞ্জাবি|কুর্তি|জুতা/],
  ['Electronics', /earbud|headphone|earphone|charger|power ?bank|speaker|smart ?watch|bluetooth|mah|usb|type-c|router|keyboard|mouse/],
  ['Grocery', /honey|modhu|মধু|\brice\b|chal\b|চাল|oil\b|\btel\b|তেল|ghee|ঘি|\btea\b|চা পাতা|\bdal\b|ডাল|masala|মসলা|dates|khejur|খেজুর|spice|flour|atta/],
  ['Beauty', /cream|serum|lotion|shampoo|soap|face ?wash|lipstick|perfume|attar|sunscreen/],
  ['Home & Kitchen', /runner|cushion|bedsheet|curtain|mug|plate|bowl|kitchen|lamp|basket|mat\b|rug|jute|nakshi kantha|kantha|blanket/]];
const slug = s => lc(s).normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'product';
const initials = s => String(s).replace(/\(.*?\)/g, '').split(/[^A-Za-z0-9]+/).filter(w => w && !/^(the|and|of|for|with)$/i.test(w)).slice(0, 3).map(w => w[0].toUpperCase()).join('') || 'PR';
ctx.products = ctx.items.map(src => {
  const g = by[src.n] || {}; const t = src.text; const T = plain(t); const how = {}; const warn = [];
  const inText = v => { const s = lc(v).trim(); return !!s && (lc(t).includes(s) || T.includes(plain(v))); };
  // ---- category
  let category = CATS.find(c => lc(c) === lc(g.category).trim()) || 'Other';
  if (category === 'Other') { const k = CATKW.find(([, re]) => re.test(lc(t))); if (k) { category = k[0]; how.category = 'code: keywords'; } }
  // ---- price (code wins over AI)
  const prices = [...T.matchAll(/(?:৳|tk\.?|taka|bdt|price|dam|daam|দাম|মূল্য|regular|regular_price|price_bdt)\s*(?:[:=]|is|holo)?\s*(\d{2,7}(?:\.\d+)?)(k\b)?|(\d{2,7}(?:\.\d+)?)\s*(k\b)?\s*(?:৳|tk|taka|টাকা|bdt|\/-)/g)]
    .map(m => Number(m[1] || m[3]) * ((m[2] || m[4]) ? 1000 : 1)).filter(v => v >= 10 && v <= 5e6);
  let price = 0, compare = 0;
  if (src.csv) { price = Number(String(src.csv.price || '').replace(/[^\d.]/g, '')) || 0; compare = Number(String(src.csv.regular_price || src.csv.compare_at || '').replace(/[^\d.]/g, '')) || 0; if (price) how.price = 'code: CSV column'; }
  if (!price && prices.length) {
    if (prices.length >= 2 && /regular|old|ager|আগের|was|mrp|discount|offer|sale|ছাড়|compare/.test(lc(t))) { price = Math.min(...prices); compare = Math.max(...prices); how.price = 'code: price + old price'; }
    else { price = prices[0]; how.price = 'code: taka amount'; } }
  if (!price && Number(g.price_bdt) > 0 && inText(String(Math.round(g.price_bdt)))) { price = Math.round(g.price_bdt); how.price = 'AI (checked in text)'; }
  if (!compare && Number(g.compare_at_bdt) > price && inText(String(Math.round(g.compare_at_bdt)))) compare = Math.round(g.compare_at_bdt);
  if (compare && compare <= price) compare = 0;
  if (!price) warn.push('No price found: add the selling price before publishing.');
  // ---- colours and sizes: AI list + values on a colour / size line, normalised by code
  const lineVals = re => { const m = lc(t).match(re); return m ? m[1].split(/[,/|;]|\s+and\s+|\s+ar\s+|\s+o\s+|\s+ও\s+/).map(s => s.trim()).filter(Boolean) : []; };
  let colours = [...new Set(arr(g.colours).concat(lineVals(/(?:colou?rs?|rong|রং|রঙ)\s*[:\-]?\s*([^\n.;]+)/)).map(normColour).filter(Boolean))].slice(0, 8);
  let sizeRaw = arr(g.sizes).concat(lineVals(/(?:sizes?|সাইজ|saiz)\s*[:\-]?\s*([^\n.;]+)/));
  const range = lc(t).match(/(?:size|সাইজ)\s*[:\-]?\s*(\d{2})\s*(?:-|to|থেকে|theke)\s*(\d{2})/);
  if (range && Number(range[2]) - Number(range[1]) <= 10) for (let i = Number(range[1]); i <= Number(range[2]); i++) sizeRaw.push(String(i));
  let sizes = sortSizes(sizeRaw.flatMap(s => /\d\s*(?:x|×|by)\s*\d/i.test(s) ? [] : String(s).split(/\s+/)).map(normSize).filter(z => z && (category === 'Fashion' || !/^\d+$/.test(z)))).slice(0, 10);
  if (/free ?size|ফ্রি সাইজ/.test(lc(t)) && !sizes.length) sizes = ['Free size'];
  if (colours.length || sizes.length) how.variants = 'code: normalised';
  // ---- weight / volume
  let weight_label = '', grams = 0;
  if (category !== 'Electronics' || /weight|ওজন/.test(lc(t))) {
    const wm = T.match(/(\d+(?:\.\d+)?)\s*(kg|kilo|কেজি|gm|grams?|g|গ্রাম|ml|মিলি|litres?|liters?|ltr|l|লিটার)(?![a-z])/);
    if (wm) { const v = Number(wm[1]), u = wm[2];
      if (/^(kg|kilo|কেজি)$/.test(u)) { grams = v * 1000; weight_label = v + ' kg'; }
      else if (/^(gm|grams?|g|গ্রাম)$/.test(u)) { grams = v; weight_label = v + ' g'; }
      else if (/^(ml|মিলি)$/.test(u)) { grams = v; weight_label = v + ' ml'; }
      else { grams = v * 1000; weight_label = v + ' L'; }
      how.weight = 'code: ' + wm[0] + ' -> ' + weight_label; } }
  // ---- dimensions, warranty, stock, origin
  let dims = String(g.dimensions_text || '').trim();
  if (!/\d/.test(plain(dims)) || !(plain(dims).match(/\d+(?:\.\d+)?/g) || []).every(n => T.includes(n))) dims = '';
  if (!dims) { const dm = T.match(/(\d+(?:\.\d+)?)\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)(?:\s*(?:x|×)\s*(\d+(?:\.\d+)?))?\s*(inch(?:es)?|in\b|cm|mm|ft|")?/) || T.match(/length\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(inch(?:es)?|cm)/);
    if (dm) { dims = dm[0].trim(); how.dimensions = 'code'; } }
  let warranty = '';
  const wr = T.match(/(\d+)\s*(?:-\s*)?(months?|mas|mash|মাস|years?|yr|bochor|বছর)\s*(?:er\s*)?(?:official\s*)?(?:warranty|guarantee|ওয়ারেন্টি|ওয়ারেন্টি)/) || T.match(/(?:warranty|ওয়ারেন্টি|ওয়ারেন্টি)\s*[:\-]?\s*(\d+)\s*(months?|mas|মাস|years?|বছর)/);
  if (wr) { const n = Number(wr[1]); const yr = /year|yr|bochor|বছর/.test(wr[2]); warranty = n + (yr ? (n > 1 ? ' years' : ' year') : (n > 1 ? ' months' : ' month')) + ' warranty'; how.warranty = 'code'; }
  else if (g.warranty_text && inText(g.warranty_text)) warranty = clip(g.warranty_text, 60);
  let stock = 0; const st = T.match(/(?:stock|স্টক|qty|quantity)\s*[:\-]?\s*(\d{1,5})/);
  if (st) { stock = Number(st[1]); how.stock = 'code'; } else if (Number(g.stock_qty) > 0 && inText(String(g.stock_qty))) stock = Math.round(g.stock_qty);
  const origin = g.origin && (inText(g.origin) || /[ঀ-৿]/.test(t) && /উৎস|origin|থেকে|from/i.test(t)) ? clip(g.origin, 60) : (src.csv && src.csv.origin ? clip(src.csv.origin, 60) : '');
  // ---- specs: keep only if every number in the value is in the seller's text
  const specs = [];
  for (const s of arr(g.specs).slice(0, 10)) { const v = String(s.value || '').trim(), n = String(s.name || '').trim(); if (!v || !n) continue;
    const nums = plain(v).match(/\d+(?:\.\d+)?/g) || [];
    if (nums.every(x => new RegExp('(^|[^\\d.])' + x.replace('.', '\\.') + '(?![\\d])').test(T))) specs.push({ name: clip(n, 40), value: clip(v, 80) });
    else warn.push('Dropped spec "' + clip(n + ': ' + v, 60) + '" because its number is not in your text.'); }
  const name = clip(String(g.name || '').trim() || t.split('\n')[0].replace(/^(product|name|title)\s*[:\-]\s*/i, ''), 90);
  const brand = g.brand && inText(g.brand) ? clip(g.brand, 40) : '';
  const material = clip(String(g.material || '').trim(), 60);
  const usage = clip(String(g.usage || '').trim(), 200);
  // ---- required fields per category
  const REQ = { Fashion: [['price', 'Price'], ['colours', 'Colour'], ['sizes', 'Size'], ['material', 'Fabric or material']],
    Electronics: [['price', 'Price'], ['specs2', 'At least 2 specs'], ['warranty', 'Warranty']],
    Grocery: [['price', 'Price'], ['weight', 'Net weight or volume'], ['origin', 'Origin']],
    Beauty: [['price', 'Price'], ['weight', 'Net volume or weight'], ['usage', 'How to use']],
    'Home & Kitchen': [['price', 'Price'], ['material', 'Material'], ['dims', 'Size or dimensions']], Other: [['price', 'Price']] };
  const have = { price: !!price, colours: colours.length > 0, sizes: sizes.length > 0, material: !!material, specs2: specs.length >= 2, warranty: !!warranty, weight: !!weight_label, origin: !!origin, usage: !!usage, dims: !!dims };
  const req = REQ[category] || REQ.Other;
  const missing = req.filter(([k]) => !have[k]).map(([, l]) => l);
  const readiness = Math.round(100 * (req.length - missing.length) / req.length);
  // ---- SKU, handle, variants
  const base = ctx.prefix + '-' + CATCODE[category] + '-' + initials(name) + String(src.n).padStart(2, '0');
  const cc = c => c.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'CLR';
  const variants = [];
  for (const c of (colours.length ? colours : [null])) for (const s of (sizes.length ? sizes : [null])) {
    if (variants.length >= 24) break;
    variants.push({ sku: base + (c ? '-' + cc(c) : '') + (s ? '-' + s.replace(/\s+/g, '').toUpperCase() : ''), colour: c || '', size: s || '', price, compare, grams });
  }
  if (stock) { const each = Math.floor(stock / variants.length); variants.forEach((v, i) => v.qty = each + (i < stock - each * variants.length ? 1 : 0)); }
  else { variants.forEach(v => v.qty = 0); warn.push('No stock quantity found: variants are set to 0, update stock before publishing.'); }
  if (variants.length >= 24) warn.push('Variant list capped at 24 in this demo.');
  return { n: src.n, text: t, src: plain(t + '\n' + weight_label + '\n' + warranty + '\n' + (price ? fmtTk(price) + ' ' + price : '') + '\n' + (compare ? fmtTk(compare) + ' ' + compare : '')),
    name, name_bn: clip(String(g.name_bn || '').trim(), 90), category, type: clip(String(g.product_type || category).trim(), 40), brand, material, colours, sizes,
    price, compare, price_label: price ? fmtTk(price) : 'no price', compare_label: compare ? fmtTk(compare) : '', discount: compare ? Math.round(100 * (compare - price) / compare) : 0,
    weight_label, grams, dims, specs, warranty, stock, origin, usage, audience: clip(String(g.audience || '').trim(), 80),
    keywords: [...new Set(arr(g.search_keywords).map(k => lc(k).replace(/[^a-z0-9 \-]/g, '').trim()).filter(k => k.length > 2))].slice(0, 6),
    missing, readiness, sku: base, handle: slug(name), variants, parsed_by: how, warnings: warn };
});
""".replace("__CATS__", json.dumps(CATS)))])


# ============================================================================================
# SW2 · Copy: AI writes bilingual SEO copy, code checks lengths, keyword use and claims
# ============================================================================================
def sw2():
    sub("szCsListCopy0002", "CS-PL · Product listing · 2 SEO copy EN + BN (AI) + checks (code)",
        "## Sub-workflow 2 · Listing copy\nThe free LLM writes, for every product and only from the normalised facts: a focus keyword, an English SEO title, a Bangla title, 5 feature bullets, 3 Bangla bullets, an English and a Bangla description, a meta description, tags and alt text for every colour.\n\n"
        "**Code checks everything:** sentences with unverifiable claims (100% original, best, guaranteed, free delivery, health claims) or numbers that are not in the seller's text are removed and listed. "
        "Titles and meta descriptions are trimmed to search-result limits, and a 10-point SEO checklist (title length, keyword in title and meta, description length, keyword density, bullets, alt text, required fields) scores each listing out of 100.",
        [("brief", "Build copy prompt", r"""
const facts = ctx.products.map(p => ({ n: p.n, name: p.name, name_bn: p.name_bn, category: p.category, type: p.type, brand: p.brand, material: p.material, colours: p.colours, sizes: p.sizes,
  price: p.price_label, old_price: p.compare_label, weight_or_volume: p.weight_label, dimensions: p.dims, specs: p.specs, warranty: p.warranty, origin: p.origin, usage: p.usage, audience: p.audience, search_keywords: p.keywords }));
""" + gbody(
            "`You are an e-commerce SEO copywriter for ${ctx.store}, a fictional online shop in Bangladesh. Tone: ${ctx.tone}. Write product listings ONLY from the facts below. Never add a fact, number, material, origin, certification, delivery or payment promise that is not in the data. Do not write these unless the exact words are in the facts: 100% original, authentic, genuine, best, No.1, cheapest, guaranteed, lifetime, free delivery, cash on delivery, any health or medical claim, any comparison with other brands. Do not mention the price in the description or bullets.\nFACTS: ${JSON.stringify(facts)}\nReturn items, one per product with the same n. Fields: n, focus_keyword (the main English search phrase for the product type, lower case, 2-3 words, e.g. wireless earbuds, cotton panjabi, sundarban honey; no place names like bangladesh or dhaka unless they are part of the product name), seo_title (English, 45-65 characters, contains the focus keyword near the start and the most useful attribute such as fabric, capacity or weight; no store name, no price, no ALL CAPS), title_bn (the same title in Bangla script, max 70 characters), bullets (exactly 5 English bullet points, each max 110 characters, each starts with a short benefit followed by the fact), bullets_bn (exactly 3 bullet points in Bangla script), description (English, exactly 3 paragraphs separated by a blank line, each paragraph 45-60 words, so 135-180 words in total separated by a blank line, contains the exact focus keyword once or twice naturally), description_bn (Bangla script, 70-110 words), meta_description (English, 135-155 characters, count them, includes the focus keyword and a soft call to action, no price), tags (5-8 short lower-case tags), alt_texts (one English image alt text per colour in the same order as colours, or exactly one if there are no colours; each max 110 characters, describes what the photo shows plainly).`",
            schema=S({"items": LIST({"n": NUM, "focus_keyword": STR, "seo_title": STR, "title_bn": STR, "bullets": ARR, "bullets_bn": ARR, "description": STR, "description_bn": STR,
                                     "meta_description": STR, "tags": ARR, "alt_texts": ARR})}), temp=0.4, max_tokens=7000)),
         ("llm", LLM, ""),
         ("parse", "Claim guard + SEO checks (code)", r"""
const a = gjson(r) || {}; const by = {}; for (const it of arr(a.items)) by[Number(it.n)] = it;
const trimTo = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const c = s.slice(0, n); const i = c.lastIndexOf(' '); return (i > n * 0.6 ? c.slice(0, i) : c).replace(/[\s,;:\-|]+$/, ''); };
const words = s => (String(s).match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
ctx.products = ctx.products.map(p => {
  const g = by[p.n] || {}; const flags = []; const src = p.src;
  const fallbackTitle = [p.brand, p.name, p.material || p.weight_label || (p.specs[0] ? p.specs[0].value : '')].filter(Boolean).join(' ');
  let fk = lc(g.focus_keyword).replace(/[^a-z0-9 \-]/g, '').replace(/\s+/g, ' ').trim() || p.keywords[0] || lc(p.type);
  if (fk.split(' ').length > 5) fk = fk.split(' ').slice(0, 4).join(' ');
  // titles
  // title: remove a banned word instead of dropping the whole title
  let title = stripContact(g.seo_title).replace(/\s+/g, ' ').trim();
  for (let k = 0; k < 4; k++) { const b = banned(title, src) || badNumber(title, src); if (!b) break; flags.push({ where: 'SEO title', phrase: clip(b, 60), why: 'removed from the title: ' + (banned(title, src) ? 'claim' : 'number') + ' not in your product info' });
    title = title.replace(b, '').replace(/\s{2,}/g, ' ').replace(/\s+([,:])/g, '$1').replace(/([–\-|:])\s*([–\-|:])/g, '$1').replace(/^[\s–\-|:,]+|[\s–\-|:,]+$/g, '').trim(); }
  title = title.replace(/[.!]+$/, '') || fallbackTitle;
  if (title === title.toUpperCase() && /[A-Z]{4}/.test(title)) title = title.toLowerCase().replace(/\b\w/g, m => m.toUpperCase());
  const longTitle = title.length > 65; if (longTitle) { const c = title.slice(0, 66); const e = Math.max(c.lastIndexOf(' – '), c.lastIndexOf(' - '), c.lastIndexOf(', '), c.lastIndexOf(' | ')); title = e >= 40 ? c.slice(0, e).trim() : trimTo(title, 65); }
  const title_bn = trimTo(guardText(stripContact(g.title_bn), src, 'Bangla title', flags) || p.name_bn || p.name, 80);
  // bullets: drop any bullet with a claim or invented number, keep 5 (code fills from facts if needed)
  const gb = (list, where, max) => arr(list).map(b => String(b).replace(/^[\s•\-*\d.)]+/, '').trim()).filter(Boolean).map(b => {
    const c = banned(b, src) || badNumber(b, src); if (c) { flags.push({ where, phrase: clip(c, 60), why: banned(b, src) ? 'claim not in your product info' : 'number not in your product info' }); return ''; } return clip(b, max); }).filter(Boolean);
  let bullets = gb(g.bullets, 'Bullets', 140).slice(0, 5);
  const factBullets = [p.material && 'Material: ' + p.material, p.colours.length && 'Colours: ' + p.colours.join(', '), p.sizes.length && 'Sizes: ' + p.sizes.join(', '),
    p.weight_label && 'Net weight or volume: ' + p.weight_label, p.dims && 'Size: ' + p.dims, p.warranty && 'Warranty: ' + p.warranty, ...p.specs.map(s => s.name + ': ' + s.value), p.origin && 'Origin: ' + p.origin].filter(Boolean);
  let filled = 0; for (const f of factBullets) { if (bullets.length >= 5) break; if (!bullets.some(b => lc(b).includes(lc(f.split(': ')[1] || f)))) { bullets.push(f); filled++; } }
  const bullets_bn = gb(g.bullets_bn, 'Bangla bullets', 160).slice(0, 4);
  // descriptions and meta
  const description = String(g.description || '').split(/\n\s*\n/).map(par => guardText(stripContact(par), src, 'Description', flags)).filter(Boolean).join('\n\n');
  const description_bn = String(g.description_bn || '').split(/\n\s*\n/).map(par => guardText(stripContact(par), src, 'Bangla description', flags)).filter(Boolean).join('\n\n');
  let meta = guardText(stripContact(g.meta_description), src, 'Meta description', flags);
  if (meta.length < 60) { meta = trimTo(title + '. ' + String(bullets[0] || '').replace(/[.!\s]+$/, '') + '. Order online from ' + ctx.store.replace(/\s*\(.*?\)/g, '') + '.', 158); flags.push({ where: 'Meta description', phrase: 'rebuilt', why: 'meta was empty after the guard, rebuilt by code from the title' }); }
  const longMeta = meta.length > 160; if (longMeta) { const c = meta.slice(0, 160); const e = Math.max(c.lastIndexOf('. '), c.lastIndexOf('! '), c.endsWith('.') || c.endsWith('!') ? c.length - 1 : -1); meta = e >= 115 ? c.slice(0, e + 1) : trimTo(meta, 157) + '.'; }
  const tags = [...new Set(arr(g.tags).map(x => lc(x).replace(/[^a-z0-9 \-]/g, '').trim()).filter(x => x && x.length <= 30).concat(fk ? [fk] : []))].slice(0, 8);
  let alts = arr(g.alt_texts).map(x => trimTo(guardText(stripContact(x), src, 'Alt text', flags), 125)).filter(Boolean);
  const need = Math.max(1, p.colours.length);
  for (let i = alts.length; i < need; i++) alts.push(trimTo(p.name + (p.colours[i] ? ' in ' + p.colours[i] : '') + ', product photo', 125));
  alts = alts.slice(0, need);
  // SEO checklist (10 checks, 100 points)
  const dw = words(description); const kwN = fk ? (lc(description).match(new RegExp(fk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length : 0;
  const density = dw ? Math.round(1000 * kwN / dw) / 10 : 0;
  const C = [];
  const chk = (check, ok, pts, detail) => C.push({ check, pass: !!ok, points: ok ? pts : 0, max: pts, detail });
  chk('Title length 45-65 characters', title.length >= 45 && title.length <= 65, 15, title.length + ' characters' + (longTitle ? ' (trimmed by code)' : ''));
  chk('Focus keyword in title', fk && lc(title).includes(fk), 15, fk ? '"' + fk + '"' : 'no focus keyword');
  chk('Meta description 130-160 characters', meta.length >= 120 && meta.length <= 160, 15, meta.length + ' characters' + (longMeta ? ' (trimmed by code)' : ''));
  chk('Focus keyword in meta description', fk && lc(meta).includes(fk), 10, fk && lc(meta).includes(fk) ? 'found' : 'not found in the meta description');
  chk('Description 100+ words', dw >= 100, 10, dw + ' words after the claim guard');
  chk('Keyword density 0.5-2.5%', density >= 0.5 && density <= 2.5, 10, density + '% (' + kwN + 'x in the description)');
  chk('5 feature bullets', bullets.length >= 5, 10, bullets.length + ' bullets' + (filled ? ', ' + filled + ' filled from your facts by code' : ''));
  chk('Alt text for every colour', alts.length >= need, 5, alts.length + ' of ' + need);
  chk('No unverifiable claims left', true, 5, flags.length ? flags.length + ' sentence(s) removed by the guard' : 'none found');
  chk('Required catalog fields', !p.missing.length, 5, p.missing.length ? 'missing: ' + p.missing.join(', ') : 'complete for ' + p.category);
  const seo = C.reduce((s, x) => s + x.points, 0);
  return Object.assign(p, { focus_keyword: fk, title, title_bn, bullets, bullets_bn, description, description_bn, meta, tags, alts, seo_score: seo, seo_checks: C, density, flags });
});
""")])


# ============================================================================================
# SW3 · Export: code builds Shopify, WooCommerce and Facebook catalog CSV; AI writes launch posts + FAQ
# ============================================================================================
def sw3():
    sub("szCsListExpo0003", "CS-PL · Product listing · 3 Store CSV exports (code) + launch posts and FAQ (AI)",
        "## Sub-workflow 3 · Export + launch\n**Code** builds three import files from the checked listings: a Shopify product CSV (one row per colour x size variant, SEO title, meta description, alt text), "
        "a WooCommerce CSV (variable product plus variations with parent SKU) and a Facebook / Instagram catalog CSV (item_group_id, colour, size, BDT price and sale price).\n\n"
        "The free LLM then writes a launch post for Facebook and Instagram in English and Bangla, hashtags and 3 buyer FAQs per product. Guards remove phone numbers, links, invented numbers and unverifiable claims; the price must match the listing.",
        [("code", "Build Shopify, WooCommerce, FB CSV", r"""
const q = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const toCsv = rows => rows.map(r => r.map(q).join(',')).join('\n');
const html = p => p.description.split('\n\n').map(x => '<p>' + x + '</p>').join('') + '<ul>' + p.bullets.map(b => '<li>' + b + '</li>').join('') + '</ul>';
const domain = ctx.store_slug + '.example';
const SH = [['Handle', 'Title', 'Body (HTML)', 'Vendor', 'Type', 'Tags', 'Published', 'Option1 Name', 'Option1 Value', 'Option2 Name', 'Option2 Value', 'Variant SKU', 'Variant Grams',
  'Variant Inventory Tracker', 'Variant Inventory Qty', 'Variant Price', 'Variant Compare At Price', 'Variant Requires Shipping', 'Variant Taxable', 'Image Src', 'Image Alt Text', 'SEO Title', 'SEO Description', 'Status']];
const WO = [['Type', 'SKU', 'Name', 'Published', 'Short description', 'Description', 'Regular price', 'Sale price', 'Categories', 'Tags', 'Stock', 'Parent',
  'Attribute 1 name', 'Attribute 1 value(s)', 'Attribute 1 visible', 'Attribute 1 global', 'Attribute 2 name', 'Attribute 2 value(s)', 'Attribute 2 visible', 'Attribute 2 global', 'Images']];
const FB = [['id', 'item_group_id', 'title', 'description', 'availability', 'condition', 'price', 'sale_price', 'link', 'image_link', 'brand', 'color', 'size', 'product_type', 'inventory']];
const money = v => v ? Number(v).toFixed(2) : '';
for (const p of ctx.products) {
  const o1 = p.colours.length ? 'Color' : (p.sizes.length ? 'Size' : 'Title'), o2 = p.colours.length && p.sizes.length ? 'Size' : '';
  const img = 'https://' + domain + '/images/' + p.handle + '.jpg';
  const regular = p.compare > p.price ? p.compare : p.price, sale = p.compare > p.price ? p.price : '';
  p.variants.forEach((v, i) => {
    const v1 = p.colours.length ? v.colour : (p.sizes.length ? v.size : 'Default Title'), v2 = o2 ? v.size : '';
    const first = i === 0;
    SH.push([p.handle, first ? p.title : '', first ? html(p) : '', first ? (p.brand || ctx.store) : '', first ? p.type : '', first ? p.tags.join(', ') : '', first ? 'TRUE' : '',
      first ? o1 : '', v1, first ? o2 : '', v2, v.sku, Math.round(v.grams || 0), 'shopify', v.qty, money(v.price), p.compare > p.price ? money(p.compare) : '', 'TRUE', 'TRUE',
      first ? img : '', first ? p.alts[0] : '', first ? p.title : '', first ? p.meta : '', first ? 'draft' : '']);
  });
  const attrs = [];
  if (p.colours.length) attrs.push(['Color', p.colours]); if (p.sizes.length) attrs.push(['Size', p.sizes]);
  const simple = p.variants.length === 1;
  const a = (i, vals) => attrs[i] ? [attrs[i][0], vals ? vals[i] : attrs[i][1].join(', '), '1', '0'] : ['', '', '', ''];
  WO.push([simple ? 'simple' : 'variable', p.sku, p.title, '0', p.bullets.slice(0, 3).join(' · '), html(p), simple ? money(regular) : '', simple ? money(sale) : '', p.category + ' > ' + p.type, p.tags.join(', '),
    simple ? p.variants[0].qty : '', '', ...a(0), ...a(1), img]);
  if (!simple) for (const v of p.variants) {
    const vals = []; if (p.colours.length) vals.push(v.colour); if (p.sizes.length) vals.push(v.size);
    WO.push(['variation', v.sku, p.title + ' - ' + vals.join(', '), '1', '', '', money(regular), money(sale), '', '', v.qty, p.sku, ...a(0, vals), ...a(1, vals), '']);
  }
  for (const v of p.variants) FB.push([v.sku, p.sku, clip(p.title, 150), clip(p.description.replace(/\n+/g, ' '), 5000), v.qty > 0 || !p.stock ? 'in stock' : 'out of stock', 'new',
    money(regular) + ' BDT', sale ? money(sale) + ' BDT' : '', 'https://' + domain + '/products/' + p.handle, img, p.brand || ctx.store, v.colour, v.size, p.category + ' > ' + p.type, v.qty]);
}
ctx.csv = { shopify: toCsv(SH), woocommerce: toCsv(WO), facebook: toCsv(FB) };
ctx.csv_rows = { shopify: SH.length - 1, woocommerce: WO.length - 1, facebook: FB.length - 1 };
ctx.domain = domain;
"""),
         ("brief", "Build launch prompt", r"""
const L = ctx.products.map(p => ({ n: p.n, title: p.title, title_bn: p.title_bn, price: p.price_label, old_price: p.compare_label, discount_percent: p.discount || 0, colours: p.colours, sizes: p.sizes,
  bullets: p.bullets, material: p.material, weight_or_volume: p.weight_label, warranty: p.warranty, origin: p.origin, usage: p.usage }));
""" + gbody(
            "`Write launch content for ${ctx.store}, a fictional online shop in Bangladesh, using ONLY these listings. Tone: ${ctx.tone}. Never add facts, numbers, discounts, delivery times, delivery charges, payment methods, phone numbers or links that are not in the data. Do not write: 100% original, authentic, genuine, best, No.1, cheapest, guaranteed, lifetime, free delivery, cash on delivery, any health claim.\nLISTINGS: ${JSON.stringify(L)}\nReturn items, one per product with the same n. Fields: n, caption_en (Facebook and Instagram launch post in English, max 70 words, friendly, mentions the price exactly as given (and the old price only if given), ends with a call to action to message the page or tap Shop now; no links, no emoji), caption_bn (the same post in Bangla script, max 60 words, same facts), hashtags (4-6 hashtags, no spaces, each starts with #), faq (exactly 3 items {q, a}: questions buyers in Bangladesh really ask about this kind of product, such as size, fabric, care, battery, warranty, storage or delivery; answer only from the data, and if the data does not answer it say: Please message us and we will confirm.).`",
            schema=S({"items": LIST({"n": NUM, "caption_en": STR, "caption_bn": STR, "hashtags": ARR, "faq": LIST({"q": STR, "a": STR})})}), temp=0.6, max_tokens=4500)),
         ("llm", LLM, ""),
         ("parse", "Guard posts + FAQ (code)", r"""
const a = gjson(r) || {}; const by = {}; for (const it of arr(a.items)) by[Number(it.n)] = it;
ctx.products = ctx.products.map(p => {
  const g = by[p.n] || {}; const flags = [];
  const cap = (s, where, fb) => { const c = guardText(stripContact(s).replace(/\s+\n/g, '\n'), p.src, where, flags); return c || fb; };
  const fbEn = p.title + '. ' + (p.colours.length ? 'Colours: ' + p.colours.join(', ') + '. ' : '') + 'Price ' + p.price_label + '. Message us to order.';
  let caption_en = cap(g.caption_en, 'Post (English)', fbEn), caption_bn = cap(g.caption_bn, 'Post (Bangla)', '');
  if (p.price && !plain(caption_en).includes(String(p.price))) { caption_en += ' Price: ' + p.price_label + '.'; flags.push({ where: 'Post (English)', phrase: p.price_label, why: 'price added by code' }); }
  const hashtags = [...new Set(arr(g.hashtags).map(h => '#' + String(h).replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '')).filter(h => h.length > 2))].slice(0, 6);
  const faq = arr(g.faq).slice(0, 3).map(x => ({ q: clip(stripContact(x.q), 160), a: guardText(stripContact(x.a), p.src, 'FAQ', flags) || 'Please message us and we will confirm.' })).filter(x => x.q);
  return Object.assign(p, { caption_en: clip(caption_en, 900), caption_bn: clip(caption_bn, 900), hashtags, faq, flags: p.flags.concat(flags) });
});
""")])


# ============================================================================================
# Main workflow + form entry
# ============================================================================================
def listing():
    sw1(); sw2(); sw3()
    wf = WF("CASE · AI E-commerce Product Listing Generator (public demo · main)", "szCsListMain0001")
    arch_note(wf, "## AI E-commerce Product Listing Generator\nEntry points: n8n form `/form/demo-product-listing`, custom web UI `GET /webhook/product-listing` and its JSON API `POST /webhook/product-listing-api`.\n\n"
              "Start (Bangla digits to English, mask phone/email/links, split products or read CSV, rate limit) → **SW1** attributes (AI extract + code normalise price, colours, sizes, units, required fields, SKUs, variants) → "
              "**SW2** SEO copy in English and Bangla (AI) + claim guard and 10-point SEO checklist (code) → **SW3** Shopify, WooCommerce and Facebook catalog CSV (code) + launch posts and FAQ (AI) → listing cards or JSON.\n\n"
              "Fictional products only · free models (Groq gpt-oss, OpenRouter :free). Production: read products from a Google Sheet, supplier PDF or WhatsApp, push drafts to Shopify / WooCommerce by API, sync the Meta catalog, post the launch caption.", h=420)
    multi_main(wf, "product-listing", "product-listing-api", ui_f.page_html(), r"""
const bn2en = s => String(s ?? '').replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c));
let raw = bn2en(pick(f, 'products', 'Product details')).replace(/\r/g, '').trim();
if (raw.length < 20) throw new Error('Please paste at least one product with its name, price and a few details. / অন্তত একটি পণ্যের নাম, দাম ও কিছু তথ্য দিন।');
raw = clip(raw, 4000);
// privacy: mask contact details before any AI call
raw = raw.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/(?:\+?88[\s-]?)?01[3-9]\d{2}[\s-]?\d{3}[\s-]?\d{3}/g, '[phone]').replace(/https?:\/\/\S+/g, '[link]');
const notes = []; let items = [];
const lines = raw.split('\n').filter(l => l.trim());
const head = (lines[0] || '').toLowerCase();
const csvRow = line => { const out = []; let cur = '', qt = false; for (let i = 0; i < line.length; i++) { const c = line[i];
  if (qt) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else qt = false; } else cur += c; }
  else if (c === '"') qt = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out.map(s => s.trim()); };
const hc = csvRow(lines[0] || '').length;
if (lines.length >= 2 && hc >= 3 && !/[:।]/.test(lines[0]) && /\b(name|title|product)\b/.test(head) && lines.slice(1).filter(l => csvRow(l).length === hc).length >= Math.ceil((lines.length - 1) / 2)) {
  const H = csvRow(lines[0]).map(h => h.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_|_$/g, ''));
  for (const l of lines.slice(1)) { const c = csvRow(l); const rec = {}; H.forEach((h, j) => { if (c[j]) rec[h] = c[j]; });
    const text = H.filter(h => rec[h]).map(h => h.replace(/_/g, ' ') + ': ' + rec[h].replace(/\|/g, ', ')).join('\n');
    if (text.length >= 12) items.push({ text, csv: rec }); }
  notes.push('Read ' + items.length + ' products from CSV columns: ' + H.join(', '));
} else items = raw.split(/\n\s*(?:-{3,}|={3,})\s*\n|\n\s*\n/).map(t => t.trim()).filter(t => t.length >= 12).map(text => ({ text }));
if (!items.length) throw new Error('Could not find a product. Put each product in its own block (blank line between products) or paste a CSV with a header row.');
if (items.length > __MAX__) { notes.push('This free demo processes the first __MAX__ products (' + items.length + ' found).'); items = items.slice(0, __MAX__); }
items = items.map((x, i) => Object.assign({ n: i + 1 }, x));
const store = clip(String(pick(f, 'store', 'Store name (fictional)') || 'Demo Store BD (fictional)').trim(), 60);
const store_slug = store.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'demo-store';
let prefix = String(pick(f, 'prefix', 'SKU prefix') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
if (!prefix) prefix = store.replace(/\(.*?\)/g, '').split(/\s+/).filter(Boolean).map(w => w[0]).join('').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'SKU';
const TONES = ['Friendly', 'Premium', 'Simple and clear'];
const tone = TONES.includes(pick(f, 'tone', 'Tone')) ? pick(f, 'tone', 'Tone') : 'Friendly';
return [{ json: { ctx: { via, t0, items, store, store_slug, prefix, tone, notes, models: [] } } }];""".replace("__MAX__", str(MAX_PRODUCTS)),
               [("SW1 · Attributes (AI + code normalise)", "szCsListAttr0001", False),
                ("SW2 · SEO copy EN + BN + checks", "szCsListCopy0002", False),
                ("SW3 · Store CSV + launch posts", "szCsListExpo0003", False)],
               r"""
const strip = p => ({ n: p.n, name: p.name, name_bn: p.name_bn, category: p.category, type: p.type, brand: p.brand, material: p.material, colours: p.colours, sizes: p.sizes,
  price: p.price, compare: p.compare, price_label: p.price_label, compare_label: p.compare_label, discount: p.discount, weight_label: p.weight_label, dims: p.dims, specs: p.specs,
  warranty: p.warranty, stock: p.stock, origin: p.origin, usage: p.usage, keywords: p.keywords, missing: p.missing, readiness: p.readiness, sku: p.sku, handle: p.handle,
  variants: p.variants, parsed_by: p.parsed_by, warnings: p.warnings, focus_keyword: p.focus_keyword, title: p.title, title_bn: p.title_bn, bullets: p.bullets, bullets_bn: p.bullets_bn,
  description: p.description, description_bn: p.description_bn, meta: p.meta, tags: p.tags, alts: p.alts, seo_score: p.seo_score, seo_checks: p.seo_checks, density: p.density,
  flags: p.flags, caption_en: p.caption_en, caption_bn: p.caption_bn, hashtags: p.hashtags, faq: p.faq });
const PR = ctx.products.map(strip);
const result = { seconds: Math.round((Date.now() - ctx.t0) / 1000), models: [...new Set(ctx.models || [])], store: ctx.store, domain: ctx.domain, prefix: ctx.prefix, tone: ctx.tone, notes: ctx.notes,
  products: PR, csv: ctx.csv, csv_rows: ctx.csv_rows,
  totals: { products: PR.length, variants: PR.reduce((s, p) => s + p.variants.length, 0), avg_seo: Math.round(PR.reduce((s, p) => s + p.seo_score, 0) / PR.length), removed: PR.reduce((s, p) => s + p.flags.filter(f => /claim|number/.test(f.why)).length, 0) } };
const sc = v => v >= 85 ? '#1f9d55' : v >= 65 ? '#c27c0e' : '#d93a3f';
const html = '<div style="text-align:center">' + BADGE(PR.length + ' listings', '#0a84ff') + ' ' + BADGE(result.totals.variants + ' variants', '#5e5ce6') + ' ' + BADGE('SEO ' + result.totals.avg_seo + '/100', sc(result.totals.avg_seo)) + ' ' + BADGE(result.seconds + ' s', '#1f9d55') + '</div>' +
  PR.map(p => '<div ' + CARD + '><b>' + esc(p.title) + '</b>' + P(esc(p.title_bn)) + P('<b>' + esc(p.price_label) + '</b>' + (p.compare_label ? ' <s>' + esc(p.compare_label) + '</s> (' + p.discount + '% off)' : '') + ' · ' + esc(p.category + ' · ' + p.variants.length + ' variants · SKU ' + p.sku)) +
    UL(p.bullets) + P(nl2br(p.description)) + H('Bangla') + UL(p.bullets_bn) + P(nl2br(p.description_bn)) +
    H('SEO ' + p.seo_score + '/100 · focus keyword "' + esc(p.focus_keyword) + '"') + GRID(['Check', 'Points', 'Detail'], p.seo_checks.map(c => [esc(c.check), c.points + ' / ' + c.max, esc(c.detail)])) +
    P('<small>Meta: ' + esc(p.meta) + '</small>') + (p.missing.length ? P('<b>Missing fields:</b> ' + esc(p.missing.join(', '))) : '') +
    (p.flags.length ? H('Guard notes') + UL(p.flags.map(f => f.where + ': "' + f.phrase + '" ' + f.why)) : '') +
    H('Launch post') + P(nl2br(p.caption_en)) + P(nl2br(p.caption_bn)) + P(esc(p.hashtags.join(' '))) + H('FAQ') + UL(p.faq.map(x => x.q + ' ' + x.a)) + '</div>').join('') +
  '<div ' + CARD + '><b>Store import files</b>' + P('Shopify CSV ' + ctx.csv_rows.shopify + ' rows · WooCommerce CSV ' + ctx.csv_rows.woocommerce + ' rows · Facebook catalog CSV ' + ctx.csv_rows.facebook + ' rows. Download them from the web UI: https://n8n.saizul.com/webhook/product-listing') +
  '<pre style="white-space:pre;overflow-x:auto;font-size:11px;background:#f5f7fb;padding:10px;border-radius:10px;text-align:left">' + esc(ctx.csv.shopify.split('\n').slice(0, 5).join('\n')) + '</pre></div>' + FOOT;""",
               "Listings ready", rate=(15, 60))
    wf.dump()
    form_entry("szCsListForm0001", "CS-PL · Product listing · Form entry (public n8n form)", "szCsListMain0001",
               "AI E-commerce Product Listing Generator · live demo",
               "Paste up to 3 products (rough notes in English, Bangla or Banglish, or a CSV). Four connected workflows normalise the attributes, write SEO listings in English and Bangla, remove unverifiable claims and build Shopify, WooCommerce and Facebook catalog files. Richer view with downloads: https://n8n.saizul.com/webhook/product-listing",
               "demo-product-listing", [
                   field("Product details", "products", "textarea", required=True, extra={"defaultValue": ui_f.SAMPLES[0]["text"]}),
                   field("Store name (fictional)", "store", extra={"defaultValue": "Dhaka Loom (fictional)"}),
                   field("SKU prefix", "prefix", extra={"defaultValue": "DL"}),
                   field("Tone", "tone", "dropdown", options=["Friendly", "Premium", "Simple and clear"]),
               ], "Generate listings", "Listings ready")
    return wf.id


ALL = {"listing": listing}

if __name__ == "__main__":
    for k in sys.argv[1:] or list(ALL):
        ALL[k]()
    print("built", sys.argv[1:] or list(ALL), "into", OUT)
