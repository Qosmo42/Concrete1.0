"""Render a text file as a terminal-style PNG with headless Edge. Usage: python -I render_text_png.py IN.txt OUT.png TITLE"""
import html, subprocess, sys, tempfile, pathlib
src, out, title = sys.argv[1], sys.argv[2], sys.argv[3]
text = pathlib.Path(src).read_text("utf-8")
lines = text.splitlines()
page = f"""<!doctype html><meta charset="utf-8"><style>
body{{margin:0;background:#1e1e1e;font:14px/20px Consolas,monospace;color:#d4d4d4}}
h1{{margin:0;padding:10px 16px;background:#333;font:600 14px Segoe UI,sans-serif;color:#fff}}
pre{{margin:0;padding:12px 16px;white-space:pre-wrap}} .ok{{color:#6a9955}} .ko{{color:#f14c4c}}</style>
<h1>{html.escape(title)}</h1><pre>""" + "\n".join(
    (f'<span class="ok">{html.escape(l)}</span>' if ("PASSED" in l or l.endswith(": OK") or " passed" in l) else
     f'<span class="ko">{html.escape(l)}</span>' if ("FAILED" in l or "ERROR" in l) else html.escape(l)) for l in lines) + "</pre>"
tmp = pathlib.Path(tempfile.gettempdir()) / "pg_render.html"
tmp.write_text(page, "utf-8")
h = 60 + 20 * sum(1 + len(l) // 160 for l in lines)
subprocess.run([r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", "--headless=new", "--disable-gpu",
                "--hide-scrollbars", f"--screenshot={pathlib.Path(out).resolve()}", f"--window-size=1400,{min(h, 6000)}",
                tmp.as_uri()], check=True, capture_output=True, timeout=60)
print(out)
