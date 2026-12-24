#!/usr/bin/env python3
"""Renders brand/deciplain-brand-sheet.png (and .html) from the generated SVGs. Run after build_brand.py."""
import os, subprocess, tempfile, shutil
HERE = os.path.dirname(os.path.abspath(__file__)); BRAND = os.path.abspath(os.path.join(HERE, '..'))
S = lambda n: f'../svg/{n}'
html = f'''<!doctype html><html><head><meta charset="utf-8"><style>
*{{box-sizing:border-box}} body{{margin:0;width:1600px;background:#0D0F15;color:#C9CEDC;font-family:'Noto Sans',sans-serif}}
.hero{{height:380px;display:flex;align-items:center;justify-content:center;background:radial-gradient(900px 340px at 50% 0%,#171B27,#0D0F15)}}
.row{{display:grid;gap:0}} .cell{{padding:42px 48px;border-top:1px solid #1E2330}}
h6{{margin:0 0 22px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#7C849A;font-weight:600}}
.light{{background:#F4F5F8;color:#3A4156}} .light h6{{color:#6B7388}}
.r3{{grid-template-columns:1.25fr 1fr 1fr}} .r2{{grid-template-columns:1.4fr 1fr}}
.sw{{display:flex;gap:14px;flex-wrap:wrap}} .sw div{{width:128px}} .sw i{{display:block;height:68px;border-radius:12px;border:1px solid #ffffff1a;margin-bottom:8px}}
.sw b{{display:block;font-size:13px;color:#EEF0F6;font-weight:600}} .sw span{{font-size:12px;color:#7C849A}}
p{{margin:0 0 10px;font-size:14px;line-height:1.6;max-width:560px}}
.parts{{display:flex;align-items:center;gap:26px}} .parts figure{{margin:0;text-align:center;font-size:12px;color:#7C849A}} .parts figure div{{height:130px;width:130px;display:grid;place-items:center;background:#131724;border-radius:18px;margin-bottom:8px}}
.parts em{{font-style:normal;font-size:34px;color:#4A5268}}
.sizes{{display:flex;align-items:flex-end;gap:26px}}
</style></head><body>
<div class="hero"><img src="{S('deciplain-logo-on-dark.svg')}" height="150"></div>
<div class="row r2">
 <div class="cell"><h6>The idea</h6>
  <div class="parts">
   <figure><div><svg width="22" height="96" viewBox="0 0 22 96"><rect width="14" height="76" x="4" y="10" rx="7" fill="#EEF0F6"/></svg></div>a line<br>discipline</figure><em>+</em>
   <figure><div><svg width="96" height="96" viewBox="36 21 68 78"><path d="M41 27A38 38 0 1 1 41 93A33.7 33.7 0 1 0 41 27Z" fill="#C3C9E8"/></svg></div>Luna's crescent<br>the bridge</figure><em>+</em>
   <figure><div><svg width="60" height="60" viewBox="0 0 30 30"><circle cx="15" cy="15" r="13.5" fill="#E2B877"/></svg></div>Sol<br>the intelligence</figure><em>=</em>
   <figure><div><img src="{S('deciplain-mark-on-dark.svg')}" height="96"></div>Deciplain</figure>
  </div>
  <p style="margin-top:26px">A straight line, a crescent and a sun close into a <b style="color:#EEF0F6">D</b>. Luna and Sol stay visible inside the name: the dots of the two <i>i</i>s are Luna, then Sol, in the order a handoff goes.</p>
 </div>
 <div class="cell"><h6>Colour — used sparingly</h6><div class="sw">
  <div><i style="background:#0D0F15"></i><b>Night</b><span>#0D0F15</span></div>
  <div><i style="background:#EEF0F6"></i><b>Ink</b><span>#EEF0F6</span></div>
  <div><i style="background:linear-gradient(135deg,#F2DDB4,#CB9658)"></i><b>Sol</b><span>#F2DDB4 → #CB9658</span></div>
  <div><i style="background:linear-gradient(135deg,#E7EAF8,#9AA3D2)"></i><b>Luna</b><span>#E7EAF8 → #9AA3D2</span></div>
 </div></div>
</div>
<div class="row r3 light">
 <div class="cell" style="border-top:0"><h6>On light</h6><img src="{S('deciplain-logo-on-light.svg')}" height="86"></div>
 <div class="cell" style="border-top:0"><h6>One colour</h6><img src="{S('deciplain-logo-mono-black.svg')}" height="56"></div>
 <div class="cell" style="border-top:0"><h6>Mark</h6><img src="{S('deciplain-mark-on-light.svg')}" height="86"></div>
</div>
<div class="row r3">
 <div class="cell"><h6>App icon</h6><div class="sizes"><img src="{S('deciplain-app-icon.svg')}" height="150"><img src="{S('deciplain-app-icon.svg')}" height="96"><img src="{S('deciplain-app-icon.svg')}" height="64"><img src="{S('deciplain-app-icon.svg')}" height="40"><img src="{S('deciplain-favicon.svg')}" height="24"><img src="{S('deciplain-favicon.svg')}" height="16"></div></div>
 <div class="cell"><h6>Small sizes</h6><div class="sizes"><img src="{S('deciplain-logo-on-dark.svg')}" height="40"><img src="{S('deciplain-logo-on-dark.svg')}" height="28"><img src="{S('deciplain-logo-on-dark.svg')}" height="20"></div></div>
 <div class="cell"><h6>Use</h6><p>Keep clear space of twice the stem width on every side. Smallest sizes: mark 16&nbsp;px, full logo 18&nbsp;px tall. Never recolour the sun, stretch the logo or add effects. On photos or busy colour use the one-colour version.</p></div>
</div></body></html>'''
open(os.path.join(HERE, 'sheet.html'), 'w').write(html)
tmp = tempfile.mkdtemp(prefix='sheet')
subprocess.run(['google-chrome', '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', f'--screenshot={BRAND}/deciplain-brand-sheet.png',
                '--window-size=1600,1290', f'--user-data-dir={tmp}', 'file://' + os.path.join(HERE, 'sheet.html')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)
shutil.rmtree(tmp, ignore_errors=True); print('sheet written')
