"""Optional local PDF exporter. Install Markdown and the project dev dependencies, then use Chrome."""

from pathlib import Path
from tempfile import TemporaryDirectory
import markdown
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CSS = """
@page { size:A4; margin:0 }
*{box-sizing:border-box}
body{margin:0;color:#192b44;font-family:Arial,sans-serif;font-size:11.2pt;line-height:1.49}
section{height:296.8mm; position:relative; padding:24mm 18mm 20mm;break-after:page}
section:last-child{break-after:auto}
header,footer{position:absolute;left:18mm;right:18mm;color:#225976;display:flex;justify-content:space-between;
font:bold 9pt 'Arial';letter-spacing:1.3px}
header{top:10mm;border-bottom:2px solid #169f9b;padding-bottom:2.4mm}
footer{bottom:9mm;border-top:1px solid #adc6ce;padding-top:2mm;color:#486582}
h1,h2,h3{line-height:1.14;color:#112848;margin:0 0 5mm}
h1{font-size:31pt;letter-spacing:-1.2px}
section:first-child h2{font-size:17pt; color:#00746d}
h2{font-size:23pt;letter-spacing:-.4px}
h3{font-size:14pt;color:#036d72;margin:6mm 0 2mm}
p{margin:0 0 3.6mm}
ol,ul{margin:2mm 0 4mm;padding-left:6mm}
li{margin-bottom:1.5mm}
a{color:#075c8f;text-decoration:underline}
table{width:100%;border-collapse:collapse;margin:4mm 0;font-size:9.6pt;line-height:1.34}
th,td{padding:2.2mm 1.75mm}
th{background:#112848;color:white;text-align:left}
tr:nth-child(even){background:#eef5f8}
td{border-bottom:1px solid #b9d1db}
img{display:block;max-width:100%;max-height:128mm;margin:5mm auto 2mm}
figure{margin:2mm auto 5mm}
figcaption{font-size:9.5pt;color:#3c5873;text-align:center}
strong{color:#064758}em{color:#32617c;font-size:10pt}
"""


def render(browser, name, title):
    src = ROOT / "docs" / (name + ".md")
    pages = src.read_text("utf8").strip().split("\n---\n")
    html = f'<meta charset="utf-8"><title>DataGuard AI | {title}</title><base href="{src.as_uri()}"><style>{CSS}</style>'
    for i, body in enumerate(pages, 1):
        html += (
            f"<section><header><span>DATAGUARD AI</span><span>{title.upper()}</span></header><article>"
            + markdown.markdown(body, extensions=["tables"])
            + f"</article><footer><span>INFORMATION TECHNOLOGY</span><span>{i:02} / {len(pages):02}</span></footer></section>"
        )
    with TemporaryDirectory() as folder:
        path = Path(folder) / "print.html"
        path.write_text(html, encoding="utf8")
        page = browser.new_page()
        page.goto(path.as_uri())
        page.emulate_media(media="print")
        page.evaluate("""() => {for (const img of document.images) {
            if (!img.naturalWidth) throw Error(img.src)
            const fig=document.createElement("figure"),caption=document.createElement("figcaption")
            caption.textContent=img.alt
            img.parentElement.replaceWith(fig)
            fig.append(img,caption)
        }}""")
        for _ in range(12):
            over = page.evaluate("""() => [...document.querySelectorAll('article')].filter(a => a.getBoundingClientRect().bottom > a.parentElement.querySelector('footer').getBoundingClientRect().top-14).map(a => {
                a.style.fontSize=(parseFloat(getComputedStyle(a).fontSize)-.35)+'px'
                const img=a.querySelector('img')
                if(img)img.style.maxHeight=(img.height-20)+'px'
                return a.offsetHeight
            })""")
            if not over:
                break
        assert not over
        sizes = page.evaluate(
            """() => Array.from(document.querySelectorAll('article'),a=>+parseFloat(getComputedStyle(a).fontSize).toFixed(1))"""
        )
        print(name, sizes)
        assert min(sizes) > 12.5
        page.pdf(
            path=src.with_suffix(".pdf"), prefer_css_page_size=True, print_background=True, tagged=True
        )
        page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="chrome")
        render(b, "Project_Report", "Project report")
        render(b, "Research_Paper", "Research paper")
        b.close()
