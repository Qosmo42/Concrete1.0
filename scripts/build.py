#!/usr/bin/env python3
"""Build the Yalla Deals storefront from data/products.json (run by GitHub Actions)."""
import html
import json
import pathlib
import shutil

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "dist"
DATA = json.loads((ROOT / "data" / "products.json").read_text(encoding="utf-8"))
SITE = DATA["site"]
PRODUCTS = DATA["products"]
CATS = SITE.get("categories", [])
BASE_URL = SITE.get("base_url", "").rstrip("/") + "/"

CSS = """
:root{--ink:#0f172a;--muted:#64748b;--line:#e2e8f0;--brand:#0d9488;--brand-dark:#0f766e;--bg:#f8fafc;--card:#fff;--sale:#e11d48}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font-family:Tajawal,"Segoe UI",Tahoma,Arial,sans-serif;line-height:1.6}
a{color:inherit;text-decoration:none}
img{max-width:100%;display:block}
.wrap{max-width:1180px;margin:0 auto;padding:0 16px}
.top{position:sticky;top:0;z-index:20;background:#fff;border-bottom:1px solid var(--line)}
.top .bar{display:flex;align-items:center;gap:14px;padding:10px 0}
.logo{display:flex;align-items:center;gap:8px;font-weight:800;font-size:20px;white-space:nowrap}
.logo .mark{width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,var(--brand),#22d3ee);display:grid;place-items:center;color:#fff;font-size:15px}
.search{flex:1;display:flex;align-items:center;gap:8px;background:var(--bg);border:1px solid var(--line);border-radius:999px;padding:8px 14px;min-width:0}
.search input{border:0;background:transparent;outline:0;font:inherit;width:100%;min-width:0}
.cats{display:flex;gap:8px;overflow-x:auto;padding:0 0 10px;scrollbar-width:none}
.cats::-webkit-scrollbar{display:none}
.chip{white-space:nowrap;border:1px solid var(--line);background:#fff;border-radius:999px;padding:6px 14px;font-size:14px;color:var(--muted)}
.chip.on{background:var(--brand);border-color:var(--brand);color:#fff}
.hero{margin:18px 0;border-radius:18px;padding:26px 22px;color:#fff;background:linear-gradient(120deg,#0f766e,#0e7490 60%,#155e75)}
.hero h1{margin:0 0 6px;font-size:26px;line-height:1.3}
.hero p{margin:0;opacity:.92;font-size:15px}
.section-head{display:flex;align-items:baseline;justify-content:space-between;margin:22px 0 12px;gap:10px}
.section-head h2{font-size:19px;margin:0}
.section-head span,.section-head a{color:var(--muted);font-size:13px}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
@media(min-width:640px){.grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}}
@media(min-width:960px){.grid{grid-template-columns:repeat(4,minmax(0,1fr))}}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden;display:flex;flex-direction:column;transition:box-shadow .15s,transform .15s}
.card:hover{box-shadow:0 8px 24px rgba(15,23,42,.08);transform:translateY(-2px)}
.thumb{position:relative;aspect-ratio:1/1;background:#eef2f7;overflow:hidden}
.thumb img{width:100%;height:100%;object-fit:cover}
.sale{position:absolute;top:8px;inset-inline-start:8px;background:var(--sale);color:#fff;font-size:12px;font-weight:700;padding:3px 8px;border-radius:999px}
.body{padding:10px 12px 14px;display:flex;flex-direction:column;gap:6px;flex:1}
.cat{color:var(--muted);font-size:12px}
.name{font-size:14px;font-weight:700;line-height:1.45;margin:0}
.stars{color:#f59e0b;font-size:12px;display:flex;gap:6px;align-items:center}
.stars b{color:var(--muted);font-weight:500}
.price{display:flex;align-items:baseline;gap:8px;margin-top:auto}
.price .now{font-size:17px;font-weight:800;color:var(--brand-dark)}
.price .old{font-size:12px;color:var(--muted);text-decoration:line-through}
.crumb{color:var(--muted);font-size:13px;margin:16px 0}
.crumb span{color:var(--ink)}
.pdp{display:grid;grid-template-columns:1fr;gap:20px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:16px}
@media(min-width:820px){.pdp{grid-template-columns:1.05fr 1fr;padding:22px;gap:28px}}
.gallery .main{aspect-ratio:1/1;background:#eef2f7;border-radius:12px;overflow:hidden}
.gallery .main img{width:100%;height:100%;object-fit:cover}
.thumbs{display:flex;gap:8px;margin-top:8px}
.thumbs button{border:1px solid var(--line);border-radius:10px;padding:0;overflow:hidden;width:64px;height:64px;background:#eef2f7;cursor:pointer}
.thumbs img{width:100%;height:100%;object-fit:cover}
.pdp h1{font-size:22px;margin:6px 0 8px;line-height:1.35}
.pdp .prices{display:flex;align-items:baseline;gap:10px;margin:10px 0;flex-wrap:wrap}
.pdp .prices .now{font-size:30px;font-weight:800;color:var(--brand-dark)}
.pdp .prices .old{color:var(--muted);text-decoration:line-through}
.save{background:#fff1f2;color:var(--sale);font-weight:700;border-radius:999px;padding:3px 10px;font-size:13px}
.cta{display:block;text-align:center;background:var(--brand);color:#fff;font-weight:800;padding:14px;border-radius:12px;margin:14px 0 6px}
.cta:hover{background:var(--brand-dark)}
.note{color:var(--muted);font-size:12px;text-align:center}
.h2{font-size:19px;margin:22px 0 8px}
.faq details{border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:8px;background:#fff}
.faq summary{cursor:pointer;font-weight:700}
table.specs{width:100%;border-collapse:collapse;margin-top:14px;font-size:14px}
table.specs th,table.specs td{border-bottom:1px solid var(--line);padding:9px 6px;text-align:start}
table.specs th{color:var(--muted);font-weight:500;width:45%}
.disc{background:#fffbeb;border:1px solid #fde68a;color:#92400e;border-radius:10px;padding:11px 13px;font-size:12.5px;margin:16px 0}
footer{border-top:1px solid var(--line);background:#fff;margin-top:30px;padding:20px 0;color:var(--muted);font-size:13px}
.sticky-cta{position:fixed;inset-inline:0;bottom:0;background:#fff;border-top:1px solid var(--line);padding:10px 16px;display:flex;align-items:center;gap:12px;z-index:30}
.sticky-cta .p{font-weight:800;color:var(--brand-dark)}
.sticky-cta .cta{flex:1;margin:0;padding:12px}
@media(min-width:820px){.sticky-cta{display:none}}
@media(max-width:819px){body{padding-bottom:72px}}
"""


def stars(r):
    full = int(round(float(r)))
    return "★" * full + "☆" * (5 - full)


def canon(path=""):
    return BASE_URL + path


def head(title, desc, depth=0, extra=""):
    up = "../" * depth
    return (
        '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f"<title>{html.escape(title)}</title>"
        f'<meta name="description" content="{html.escape(desc)}">'
        '<link rel="preconnect" href="https://fonts.googleapis.com">'
        '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
        '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800&display=swap">'
        f'<link rel="stylesheet" href="{up}assets/site.css">'
        f"{extra}</head><body>"
    )


def header(depth=0, active=""):
    up = "../" * depth
    chips = "".join(
        f'<a class="chip{" on" if c["slug"] == active else ""}" href="{up}index.html#cat-{c["slug"]}">'
        f'{html.escape(c["name"])}</a>'
        for c in CATS
    )
    return (
        '<header class="top"><div class="wrap"><div class="bar">'
        f'<a class="logo" href="{up}index.html"><span class="mark">ي</span>{html.escape(SITE["title"])}</a>'
        '<form class="search" role="search" onsubmit="return false"><span>🔍</span>'
        '<input id="q" type="search" placeholder="ابحث عن منتج…" autocomplete="off"></form></div>'
        f'<nav class="cats">{chips}</nav></div></header>'
    )


def footer(depth=0):
    return (
        '<footer><div class="wrap">'
        f'<div class="disc">{html.escape(SITE["disclosure"])}</div>'
        f'<div>© {html.escape(SITE["title"])} — أسعار أمازون مصر بتتغير، راجع السعر النهائي على أمازون قبل الشراء.</div>'
        "</div></footer>"
    )


def card(p, depth=0):
    up = "../" * depth
    old = p.get("old_price")
    off = f'<span class="sale">-{round((1 - p["price"] / old) * 100)}%</span>' if old else ""
    old_html = f'<span class="old">{old:,} جنيه</span>' if old else ""
    return (
        f'<a class="card" href="{up}p/{html.escape(p["id"])}.html" data-cat="{html.escape(p["category_slug"])}"'
        f' data-name="{html.escape(p["title"])}">'
        f'<div class="thumb">{off}<img loading="lazy" src="{html.escape(p["image"])}"'
        f' alt="{html.escape(p["title"])}" onerror="this.style.display=\'none\'"></div>'
        f'<div class="body"><span class="cat">{html.escape(p["category"])}</span>'
        f'<h3 class="name">{html.escape(p["title"])}</h3>'
        f'<div class="stars">{stars(p.get("rating", 4))} <b>{p.get("rating", "")} ({p.get("reviews", 0)})</b></div>'
        f'<div class="price"><span class="now">{p["price"]:,} جنيه</span>{old_html}</div></div></a>'
    )


def index():
    cards = "".join(card(p) for p in PRODUCTS)
    chips = "".join(
        f'<a class="chip" href="#cat-{c["slug"]}" data-filter="{c["slug"]}">{html.escape(c["name"])}</a>'
        for c in CATS
    )
    body = (
        header()
        + '<main class="wrap">'
        + f'<section class="hero"><h1>{html.escape(SITE["title"])}</h1><p>{html.escape(SITE["intro"])}</p></section>'
        + f'<div class="cats" style="padding:0">{chips}</div>'
        + f'<h2 class="section-head" style="margin:22px 0 12px;font-size:19px">منتجات مختارة</h2>'
        + f'<div class="grid" id="grid">{cards}</div>'
        + f'<div class="disc">{html.escape(SITE["disclosure"])}</div>'
        + "</main>"
        + footer()
        + "<script>"
        "const q=document.getElementById('q'),cards=[...document.querySelectorAll('#grid .card')];"
        "q.addEventListener('input',()=>{const v=q.value.trim();cards.forEach(c=>{c.style.display=!v||"
        "c.dataset.name.includes(v)||c.dataset.cat.includes(v)?'':'none'})});"
        "document.querySelectorAll('[data-filter]').forEach(a=>a.addEventListener('click',()=>{"
        "const f=a.dataset.filter;cards.forEach(c=>{c.style.display=c.dataset.cat===f?'':'none'})}));"
        "</script>"
    )
    ld = {
        "@context": "https://schema.org",
        "@type": "ItemList",
        "name": SITE["title"],
        "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "url": canon("p/" + p["id"] + ".html"), "name": p["title"]}
            for i, p in enumerate(PRODUCTS)
        ],
    }
    extra = (
        f'<link rel="canonical" href="{canon()}">'
        '<script type="application/ld+json">' + json.dumps(ld, ensure_ascii=False) + "</script>"
    )
    return head(SITE["title"], SITE["tagline"], extra=extra) + body + "</body></html>"


def product_page(p):
    others = [o for o in PRODUCTS if o["id"] != p["id"]]
    related = others[:4]
    gal = p.get("gallery") or [p["image"]]
    thumbs = "".join(
        '<button type="button" onclick="document.getElementById(\'mainimg\').src=this.dataset.src"'
        f' data-src="{html.escape(g)}"><img loading="lazy" src="{html.escape(g)}" alt=""></button>'
        for g in gal
    )
    specs = "".join(
        f"<tr><th>{html.escape(k)}</th><td>{html.escape(str(v))}</td></tr>" for k, v in p.get("specs", {}).items()
    )
    bullets = "".join(f"<li>{html.escape(b)}</li>" for b in p.get("bullets", []))
    long_html = "".join(f"<p>{html.escape(x)}</p>" for x in p.get("long", []))
    faq = p.get("faq", [])
    faq_html = "".join(
        f"<details><summary>{html.escape(f['q'])}</summary><p>{html.escape(f['a'])}</p></details>" for f in faq
    )
    h1 = p.get("seo_title") or p["title"]
    old = p.get("old_price")
    off = f'<span class="save">وفّر {old - p["price"]:,} جنيه</span>' if old else ""
    old_html = f'<span class="old">{old:,} جنيه</span>' if old else ""
    url = canon("p/" + p["id"] + ".html")
    ld = {
        "@context": "https://schema.org",
        "@type": "Product",
        "name": p["title"],
        "description": p["summary"],
        "image": gal,
        "sku": p["id"],
        "brand": {"@type": "Brand", "name": SITE["title"]},
        "offers": {
            "@type": "Offer",
            "url": url,
            "priceCurrency": "EGP",
            "price": str(p["price"]),
            "availability": "https://schema.org/InStock",
        },
    }
    if p.get("rating"):
        ld["aggregateRating"] = {
            "@type": "AggregateRating",
            "ratingValue": str(p["rating"]),
            "reviewCount": str(p.get("reviews", 1)),
        }
    schema = [ld]
    if faq:
        schema.append({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            "mainEntity": [
                {"@type": "Question", "name": f["q"],
                 "acceptedAnswer": {"@type": "Answer", "text": f["a"]}} for f in faq
            ],
        })
    schema.append({
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "الرئيسية", "item": canon()},
            {"@type": "ListItem", "position": 2, "name": p["category"],
             "item": canon("#cat-" + p["category_slug"])},
            {"@type": "ListItem", "position": 3, "name": p["title"], "item": url},
        ],
    })
    extra = "".join(
        '<script type="application/ld+json">' + json.dumps(x, ensure_ascii=False) + "</script>" for x in schema
    )
    extra += f'<link rel="canonical" href="{url}">'
    body = (
        header(depth=1, active=p["category_slug"])
        + '<main class="wrap">'
        + f'<nav class="crumb"><a href="../index.html">الرئيسية</a> / {html.escape(p["category"])} /'
        + f' <span>{html.escape(p["title"])}</span></nav>'
        + '<article class="pdp"><div class="gallery">'
        + f'<div class="main"><img id="mainimg" src="{html.escape(gal[0])}" alt="{html.escape(h1)}"></div>'
        + f'<div class="thumbs">{thumbs}</div></div><div>'
        + f'<span class="cat">{html.escape(p["category"])}</span>'
        + f'<h1>{html.escape(h1)}</h1>'
        + f'<div class="stars">{stars(p.get("rating", 4))}'
        + f' <b>{p.get("rating", "")} ({p.get("reviews", 0)} تقييم)</b></div>'
        + f'<div class="prices"><span class="now">{p["price"]:,} جنيه</span>{old_html}{off}</div>'
        + f"<p>{html.escape(p['summary'])}</p><ul>{bullets}</ul>"
        + f'<a class="cta" href="{html.escape(p["url"])}" rel="nofollow sponsored noopener" target="_blank">'
        + "شوف السعر على أمازون</a>"
        + '<div class="note">السعر النهائي والشحن بيظهرا على أمازون.</div>'
        + f'<h2 class="h2">عن المنتج</h2>{long_html}'
        + f'<h2 class="h2">المواصفات</h2><table class="specs">{specs}</table>'
        + (f'<h2 class="h2">أسئلة شائعة</h2><div class="faq">{faq_html}</div>' if faq else "")
        + f'<div class="disc">{html.escape(SITE["disclosure"])}</div></div></article>'
        + '<div class="section-head"><h2>منتجات مشابهة</h2>'
        + '<a href="../index.html">كل المنتجات</a></div>'
        + f'<div class="grid">{"".join(card(o, depth=1) for o in related)}</div>'
        + "</main>"
        + footer(depth=1)
        + f'<div class="sticky-cta"><div class="p">{p["price"]:,} جنيه</div>'
        + f'<a class="cta" href="{html.escape(p["url"])}" rel="nofollow sponsored noopener" target="_blank">'
        + "شوف السعر على أمازون</a></div>"
    )
    return head(h1, p["summary"], depth=1, extra=extra) + body + "</body></html>"


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "p").mkdir(parents=True)
    (OUT / "assets").mkdir(parents=True)
    (OUT / "assets" / "site.css").write_text(CSS.strip(), encoding="utf-8")
    (OUT / "index.html").write_text(index(), encoding="utf-8")
    for p in PRODUCTS:
        (OUT / "p" / (p["id"] + ".html")).write_text(product_page(p), encoding="utf-8")
    urls = [canon()] + [canon("p/" + p["id"] + ".html") for p in PRODUCTS]
    sm = ['<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for u in urls:
        sm.append("<url><loc>" + u + "</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>")
    sm.append("</urlset>")
    (OUT / "sitemap.xml").write_text("\n".join(sm), encoding="utf-8")
    (OUT / "robots.txt").write_text("User-agent: *\nAllow: /\nSitemap: " + canon("sitemap.xml") + "\n", encoding="utf-8")
    (OUT / ".nojekyll").write_text("", encoding="utf-8")
    print("built " + str(len(PRODUCTS)) + " products")


if __name__ == "__main__":
    main()
