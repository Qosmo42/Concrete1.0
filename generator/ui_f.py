"""Custom web UI for the fork-F project (AI E-commerce Product Listing Generator).
Served by the n8n main workflow through Respond to Webhook. Apple-like light glass, responsive, no emoji/icons on buttons."""
import json as _json
from ui_b import page

N8N = "https://n8n.saizul.com"
API = N8N + "/webhook/product-listing-api"
REPO = "https://github.com/saizul/n8n-ai-product-listing-generator"

SAMPLES = [
    {"label": "Fashion (Banglish)", "store": "Dhaka Loom (fictional)", "prefix": "DL",
     "text": "Product: Premium cotton panjabi, Eid collection\n"
             "Fabric 100% cotton, regular fit, chest e hater embroidery kaj\n"
             "Colour: sada, nil, maroon\n"
             "Size: M, L, XL, XXL\n"
             "Dam 1450 tk, ager dam 1800 tk\n"
             "Stock 60 pis. Machine wash kora jabe, ulta kore iron korben."},
    {"label": "Electronics (English)", "store": "Gadget Haat (fictional)", "prefix": "GH",
     "text": "NovaBeat Air X2 wireless earbuds (fictional brand)\n"
             "Bluetooth 5.3, ENC mic for clear calls, 13 mm drivers\n"
             "Battery: 40 hours total with the case, 6 hours per charge, Type-C charging, 10 min charge gives 1 hour playback\n"
             "IPX4 sweat resistant\n"
             "Colours: black, white\n"
             "Price 1,990 taka (regular 2,490)\n"
             "6 months warranty. Stock: 120"},
    {"label": "Grocery (Bangla)", "store": "Shonar Chaak (fictional)", "prefix": "SC",
     "text": "সুন্দরবনের খলিশা ফুলের মধু\n"
             "নেট ওজন ৫০০ গ্রাম, কাচের বোতল\n"
             "উৎস: সুন্দরবন, সাতক্ষীরা\n"
             "দাম ৬৫০ টাকা\n"
             "ঠান্ডা ও শুকনো জায়গায় রাখুন। স্টক ৪০টি।"},
    {"label": "CSV (3 products)", "store": "Nakshi Ghor (fictional)", "prefix": "NG",
     "text": "name,category,price,regular_price,colours,sizes,material,details,origin,stock\n"
             "Block print kurti,Fashion,890,1100,Pink|Mint|Yellow,S|M|L|XL,Cotton voile,\"Hand block print, 3/4 sleeve, length 40 inch\",,45\n"
             "Jute table runner,Home & Kitchen,550,,Natural|Off-white,,Jute,\"Size 13 x 72 inch, handmade\",Bangladesh,30\n"
             "Ghani-pressed mustard oil,Grocery,420,,,,,\"1 litre bottle, cold-pressed in a wooden ghani\",Sirajganj,80"},
]

EXTRA_CSS = r"""
#out{min-width:0}.lst,.card,.copy,.tbl{min-width:0;max-width:100%}.copy p,.copy li,.post{overflow-wrap:anywhere}
textarea{min-height:230px;font-size:13.5px}
.samples{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.lst{background:#fff;border:1px solid var(--line);border-radius:24px;padding:20px;margin:14px 0;box-shadow:0 16px 40px -28px rgba(16,40,90,.35)}
.lh{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px;align-items:start}
@media(max-width:560px){.lh{grid-template-columns:1fr}.pr{align-items:flex-start!important}}
.lh .meta{font-size:12.5px;color:var(--mute);margin-bottom:4px}
.lh h3{margin:0;font-size:20px;line-height:1.25;color:var(--ink);letter-spacing:-.015em;max-width:680px}
.lh .bnt{margin-top:4px;font-size:15px;color:var(--ink2)}
.pr{display:flex;flex-direction:column;align-items:flex-end;gap:4px;white-space:nowrap}
.pr b{display:block;font-size:24px;color:var(--ink);letter-spacing:-.02em}
.pr s{color:#8a97aa;font-size:13.5px}.pr .off{display:inline-block;margin-left:6px;background:#e6f6ec;color:#17733f;font-size:11.5px;font-weight:700;padding:2px 7px;border-radius:8px}
.seo{display:inline-flex;align-items:center;gap:8px;margin-top:8px}
.ring{width:54px;height:54px}
.tabs{display:flex;gap:6px;margin:14px 0 8px}
.tabs button{padding:7px 12px;font-size:12.5px;border-radius:10px}
.tabs button.on{background:var(--ink);color:#fff;border-color:var(--ink)}
.copy ul{margin:4px 0 10px 18px;padding:0;line-height:1.6;font-size:14px}
.copy p{margin:6px 0;line-height:1.6;font-size:14px;color:var(--ink2)}
.serp{border:1px solid var(--line);border-radius:14px;padding:12px 14px;background:#fbfcfe;margin-top:10px}
.serp .u{font-size:12px;color:#3c6e47}.serp .t{font-size:17px;color:#1a0dab;margin:2px 0;line-height:1.3}.serp .d{font-size:13px;color:#4d5156;line-height:1.5}
.checks{display:grid;grid-template-columns:1fr 1fr;gap:6px 14px;margin-top:6px}
@media(max-width:720px){.checks{grid-template-columns:1fr}}
.ck{display:flex;gap:8px;align-items:flex-start;font-size:13px;line-height:1.45}
.ck i{flex:none;width:9px;height:9px;border-radius:50%;margin-top:5px}
.ck small{display:block;color:var(--mute)}
.attr td:first-child{color:var(--mute);width:36%}
.vt td,.vt th{font-size:12.5px;padding:7px 9px;white-space:nowrap}
.flags li{color:#8a5a00}
.dl{display:flex;gap:10px;flex-wrap:wrap;margin:10px 0}
.dl button{flex:1;min-width:180px;text-align:left;padding:14px 16px}
.dl button b{display:block;font-size:14.5px}.dl button span{font-size:12px;color:var(--mute);font-weight:500}
pre.csv{white-space:pre;overflow-x:auto;font-size:11.5px;line-height:1.5;background:#f5f7fb;border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:8px 0 0;max-height:210px}
.post{background:#f6f9ff;border:1px solid #dfe8fb;border-radius:14px;padding:12px 14px;white-space:pre-wrap;font-size:13.5px;line-height:1.55;color:var(--ink2);margin-top:6px}
.hd{display:flex;justify-content:space-between;align-items:center;gap:8px}
.hd h4{margin:0;font-size:14.5px;color:var(--ink)}
.sec{border-top:1px solid #eef2f7;margin-top:14px;padding-top:12px}
"""

BODY = r"""<div class="wrap">
<div class="top"><span class="kick">LIVE n8n DEMO · 4 CONNECTED WORKFLOWS</span><span class="brand">by <a href="https://saizul.com/" target="_blank" rel="noopener">Saizul Amin</a></span></div>
<h1>AI E-commerce Product Listing Generator</h1>
<p class="lead">Paste rough product notes the way sellers write them (English, Bangla or Banglish) or a small CSV. Four n8n workflows normalise the attributes in code, write SEO listings in English and Bangla, remove claims you cannot prove, score every listing on a 10-point SEO checklist and build ready-to-import Shopify, WooCommerce and Facebook catalog files.</p>
<p class="bn">বাংলা, ইংরেজি বা বাংলিশে পণ্যের তথ্য দিন: SEO টাইটেল, বিবরণ, বাংলা কপি, ভ্যারিয়েন্ট আর Shopify, WooCommerce ও Facebook ক্যাটালগ ফাইল পাবেন।</p>
<div class="flow"><span>Product notes or CSV</span><i>→</i><span class="ai">SW1 · Attributes (AI + code normalise)</span><i>→</i><span class="ai">SW2 · SEO copy EN + BN + claim guard</span><i>→</i><span class="ai">SW3 · Store CSV + launch posts</span><i>→</i><span>Listing cards</span></div>
<div class="grid">
<div class="glass panel">
<label for="pd">Product details (up to 3 products)</label><textarea id="pd" maxlength="4000" placeholder="One product per block, blank line between products. Or paste a CSV with a header row (name, price, colours, sizes ...)."></textarea>
<div class="hint">Write it the way you would message a designer: name, price, old price, colours, sizes, fabric or specs, stock. Phone numbers, emails and links are masked before the AI sees the text. Use fictional products only.</div>
<div class="samples" id="samples"></div>
<div class="row2"><div><label for="store">Store name (fictional)</label><input id="store" value="Dhaka Loom (fictional)" maxlength="60"></div>
<div><label for="prefix">SKU prefix</label><input id="prefix" value="DL" maxlength="5"></div></div>
<label for="tone">Tone</label><select id="tone"><option>Friendly</option><option>Premium</option><option>Simple and clear</option></select>
<div class="btns"><button id="go" class="primary">Generate listings</button><button id="clear">Clear</button></div>
<div class="hint" style="margin-top:12px">Exports: Shopify product CSV, WooCommerce product CSV (variable products with variations) and a Facebook / Instagram catalog CSV, with one row per colour and size.</div>
</div>
<div id="out"><div class="glass empty"><b>Listing previews and store files appear here</b>Pick a sample (Banglish fashion, English electronics, Bangla grocery or a CSV) or paste your own, then press Generate listings.</div></div>
</div>
__FOOT__
</div>"""

JS = r"""
const API = '__API__';
const SAMPLES = __SAMPLES__;
$('#samples').innerHTML = SAMPLES.map((s, i) => '<button class="sm" data-i="' + i + '">Sample: ' + esc(s.label) + '</button>').join('');
document.querySelectorAll('#samples button').forEach(b => b.onclick = () => { const s = SAMPLES[+b.dataset.i]; $('#pd').value = s.text; $('#store').value = s.store; $('#prefix').value = s.prefix; });
$('#clear').onclick = () => { $('#pd').value = ''; };
let LAST = null;
$('#go').onclick = async () => {
  const btn = $('#go'); if (!$('#pd').value.trim()) { const s = SAMPLES[0]; $('#pd').value = s.text; $('#store').value = s.store; $('#prefix').value = s.prefix; }
  btn.disabled = true; btn.textContent = 'Working…';
  const timer = runSteps(['Masking contact details and splitting products', 'SW1 · Extracting attributes', 'SW1 · Normalising price, colours, sizes and units', 'SW2 · Writing English and Bangla copy', 'SW2 · Claim guard and SEO checks', 'SW3 · Building Shopify, WooCommerce and Facebook files', 'SW3 · Launch posts and FAQ']);
  try {
    const j = await callApi(API, { products: $('#pd').value, store: $('#store').value, prefix: $('#prefix').value, tone: $('#tone').value });
    clearInterval(timer); LAST = j.result || j; render(LAST);
  } catch (e) { clearInterval(timer); $('#out').innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
  btn.disabled = false; btn.textContent = 'Generate listings';
};
const sc = v => v >= 85 ? '#1f9d55' : v >= 65 ? '#c27c0e' : '#d93a3f';
function ring(v){ const r = 22, c = 2 * Math.PI * r; return '<svg class="ring" viewBox="0 0 54 54"><circle cx="27" cy="27" r="' + r + '" fill="none" stroke="#eef1f6" stroke-width="6"/><circle cx="27" cy="27" r="' + r + '" fill="none" stroke="' + sc(v) + '" stroke-width="6" stroke-linecap="round" stroke-dasharray="' + (c * v / 100).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 27 27)"/><text x="27" y="32" text-anchor="middle" font-size="15" font-weight="800" fill="#0f1b2d">' + v + '</text></svg>'; }
function download(name, text){ const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
const para = s => String(s || '').split(/\n\s*\n/).map(x => '<p>' + esc(x) + '</p>').join('');
function card(p, i, r){
  const en = '<div class="copy" id="en' + i + '"><ul>' + arr(p.bullets).map(b => '<li>' + esc(b) + '</li>').join('') + '</ul>' + para(p.description) + '</div>';
  const bn = '<div class="copy" id="bn' + i + '" style="display:none"><p style="font-weight:650;color:#0f1b2d">' + esc(p.title_bn) + '</p><ul>' + arr(p.bullets_bn).map(b => '<li>' + esc(b) + '</li>').join('') + '</ul>' + para(p.description_bn) + '</div>';
  const attrs = [['Category', p.category + ' · ' + p.type], ['Brand', p.brand || 'not given'], ['Material', p.material || 'not given'], ['Colours', p.colours.join(', ') || 'none'], ['Sizes', p.sizes.join(', ') || 'none'],
    ['Weight or volume', p.weight_label || 'not given'], ['Dimensions', p.dims || 'not given'], ['Warranty', p.warranty || 'not given'], ['Origin', p.origin || 'not given'], ['Stock', p.stock || 'not given'], ['Base SKU', p.sku], ['Handle', p.handle]];
  const how = Object.entries(p.parsed_by || {}).map(e => e[0] + ': ' + e[1]);
  return '<div class="lst"><div class="lh"><div><div class="meta">Listing ' + p.n + ' · ' + esc(p.category) + ' · ' + p.variants.length + ' variant' + (p.variants.length > 1 ? 's' : '') + '</div><h3>' + esc(p.title) + '</h3><div class="bnt">' + esc(p.title_bn) + '</div>' +
    '<div style="margin-top:8px">' + p.colours.map(c => '<span class="chip neu">' + esc(c) + '</span>').join('') + p.sizes.map(s => '<span class="chip neu">' + esc(s) + '</span>').join('') + '</div></div>' +
    '<div class="pr"><b>' + esc(p.price_label) + '</b>' + (p.compare_label ? '<div><s>' + esc(p.compare_label) + '</s><span class="off">' + p.discount + '% off</span></div>' : '') +
    '<div class="seo">' + ring(p.seo_score) + '<span class="small muted" style="text-align:left;white-space:normal;width:86px">SEO score<br>out of 100</span></div></div></div>' +
    '<div class="tabs"><button class="on" data-t="en' + i + '">English copy</button><button data-t="bn' + i + '">বাংলা কপি</button><button class="sm" id="cp' + i + '" style="margin-left:auto">Copy listing</button></div>' + en + bn +
    '<div class="serp"><div class="u">' + esc(r.domain) + ' › products › ' + esc(p.handle) + '</div><div class="t">' + esc(p.title) + '</div><div class="d">' + esc(p.meta) + '</div></div>' +
    '<div class="sec"><div class="hd"><h4>SEO checklist <span class="small muted">focus keyword "' + esc(p.focus_keyword) + '" · density ' + p.density + '%</span></h4></div><div class="checks">' +
    p.seo_checks.map(c => '<div class="ck"><i style="background:' + (c.pass ? '#1f9d55' : '#e0484e') + '"></i><span><b>' + esc(c.check) + '</b> <span class="muted">' + c.points + '/' + c.max + '</span><small>' + esc(c.detail) + '</small></span></div>').join('') + '</div></div>' +
    '<div class="two sec"><div><h4 style="margin:0 0 6px;font-size:14.5px">Attributes <span class="small muted">normalised by code</span></h4><div class="tbl"><table class="attr">' + attrs.map(a => '<tr><td>' + a[0] + '</td><td><b>' + esc(a[1]) + '</b></td></tr>').join('') + '</table></div>' +
    (p.specs.length ? '<p class="small" style="margin:10px 0 4px"><b>Specs</b></p>' + p.specs.map(s => '<span class="chip neu">' + esc(s.name + ': ' + s.value) + '</span>').join('') : '') +
    (how.length ? '<p class="small muted" style="margin:10px 0 0">Parsed by code: ' + esc(how.join(' · ')) + '</p>' : '') + '</div>' +
    '<div><h4 style="margin:0 0 6px;font-size:14.5px">Catalog readiness <span class="small muted">' + p.readiness + '% of required fields</span></h4>' +
    (p.missing.length ? '<p class="small" style="margin:0 0 6px">Missing for ' + esc(p.category) + ': ' + p.missing.map(m => '<span class="chip neg">' + esc(m) + '</span>').join('') + '</p>' : '<p class="small" style="margin:0 0 6px"><span class="chip pos">All required fields present</span></p>') +
    (arr(p.warnings).length ? '<ul class="clean small muted">' + p.warnings.map(w => '<li>' + esc(w) + '</li>').join('') + '</ul>' : '') +
    '<p class="small" style="margin:10px 0 4px"><b>Claim guard</b></p>' + (p.flags.length ? '<ul class="clean small flags">' + p.flags.map(f => '<li>' + esc(f.where) + ': "' + esc(f.phrase) + '" ' + esc(f.why) + '</li>').join('') + '</ul>' : '<p class="small muted" style="margin:0">No unverifiable claims or invented numbers found.</p>') +
    '<p class="small" style="margin:10px 0 4px"><b>Image alt text</b></p><ul class="clean small">' + arr(p.alts).map(a => '<li>' + esc(a) + '</li>').join('') + '</ul></div></div>' +
    '<div class="sec"><h4 style="margin:0 0 6px;font-size:14.5px">Variants <span class="small muted">' + p.variants.length + ' · SKUs built by code</span></h4><div class="tbl"><table class="vt"><tr><th>SKU</th><th>Colour</th><th>Size</th><th>Price</th><th>Stock</th></tr>' +
    p.variants.map(v => '<tr><td>' + esc(v.sku) + '</td><td>' + esc(v.colour || '-') + '</td><td>' + esc(v.size || '-') + '</td><td>' + esc(p.price_label) + '</td><td>' + v.qty + '</td></tr>').join('') + '</table></div></div>' +
    '<div class="two sec"><div><div class="hd"><h4>Launch post <span class="small muted">Facebook and Instagram</span></h4><button class="sm" id="cpp' + i + '">Copy</button></div><div class="post">' + esc(p.caption_en) + (arr(p.hashtags).length ? '\n\n' + esc(p.hashtags.join(' ')) : '') + '</div>' + (p.caption_bn ? '<div class="post">' + esc(p.caption_bn) + '</div>' : '') + '</div>' +
    '<div><h4 style="margin:0 0 6px;font-size:14.5px">Buyer FAQ</h4>' + arr(p.faq).map(x => '<p class="small" style="margin:8px 0 2px"><b>' + esc(x.q) + '</b></p><p class="small muted" style="margin:0;line-height:1.5">' + esc(x.a) + '</p>').join('') + '</div></div></div>';
}
function render(r){
  const T = r.totals;
  let h = '<div class="kpis"><div class="kpi"><div class="v">' + T.products + '</div><div class="l">Listings</div></div><div class="kpi"><div class="v">' + T.variants + '</div><div class="l">Variants (SKUs)</div></div>' +
    '<div class="kpi"><div class="v" style="color:' + sc(T.avg_seo) + '">' + T.avg_seo + '</div><div class="l">Avg SEO score</div></div><div class="kpi"><div class="v">' + T.removed + '</div><div class="l">Claims removed</div></div></div>';
  if (arr(r.notes).length) h += '<p class="small muted" style="margin:0 0 6px">' + esc(r.notes.join(' · ')) + '</p>';
  h += r.products.map((p, i) => card(p, i, r)).join('');
  h += '<div class="card"><h3>Store import files <small>built by code from the checked listings</small></h3><div class="dl">' +
    '<button id="dlsh"><b>Shopify CSV</b><span>' + r.csv_rows.shopify + ' rows · products as drafts</span></button>' +
    '<button id="dlwo"><b>WooCommerce CSV</b><span>' + r.csv_rows.woocommerce + ' rows · variable + variations</span></button>' +
    '<button id="dlfb"><b>Facebook catalog CSV</b><span>' + r.csv_rows.facebook + ' rows · Meta Commerce Manager</span></button></div>' +
    '<div class="tabs"><button class="on" data-c="shopify">Shopify preview</button><button data-c="woocommerce">WooCommerce preview</button><button data-c="facebook">Facebook preview</button></div><pre class="csv" id="csvp"></pre>' +
    '<p class="small muted" style="margin:8px 0 0">Image URLs and product links use the placeholder domain ' + esc(r.domain) + ': replace them with your own photo links before importing.</p></div>';
  h += '<p class="small muted">Engine: ' + esc(arr(r.models).join(', ') || 'free models') + ' · processed in ' + esc(r.seconds) + ' s.</p>';
  $('#out').innerHTML = h;
  const prev = k => { $('#csvp').textContent = String(r.csv[k] || '').split('\n').slice(0, 9).join('\n'); };
  prev('shopify');
  document.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { document.querySelectorAll('[data-c]').forEach(x => x.classList.remove('on')); b.classList.add('on'); prev(b.dataset.c); });
  document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { const i = b.dataset.t.slice(2); ['en', 'bn'].forEach(k => $('#' + k + i).style.display = b.dataset.t === k + i ? '' : 'none');
    b.parentNode.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x === b)); });
  const slug = (r.store || 'store').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'store';
  $('#dlsh').onclick = () => download(slug + '-shopify-products.csv', r.csv.shopify);
  $('#dlwo').onclick = () => download(slug + '-woocommerce-products.csv', r.csv.woocommerce);
  $('#dlfb').onclick = () => download(slug + '-facebook-catalog.csv', r.csv.facebook);
  r.products.forEach((p, i) => {
    $('#cp' + i).onclick = e => copyText([p.title, p.price_label, '', ...arr(p.bullets).map(b => '- ' + b), '', p.description, '', p.title_bn, ...arr(p.bullets_bn).map(b => '- ' + b), '', p.description_bn, '', 'Meta: ' + p.meta, 'Tags: ' + arr(p.tags).join(', ')].join('\n'), e.target);
    $('#cpp' + i).onclick = e => copyText(p.caption_en + '\n\n' + arr(p.hashtags).join(' ') + (p.caption_bn ? '\n\n' + p.caption_bn : ''), e.target);
  });
}
"""


def page_html(api=API, repo=REPO):
    return page("AI E-commerce Product Listing Generator · live n8n demo · Saizul Amin",
                "Live n8n demo: turn rough product notes in English, Bangla or Banglish into SEO product listings, Bangla copy, variants and Shopify, WooCommerce and Facebook catalog CSV files.",
                EXTRA_CSS, BODY, JS.replace("__API__", api).replace("__SAMPLES__", _json.dumps(SAMPLES, ensure_ascii=False)), repo)
