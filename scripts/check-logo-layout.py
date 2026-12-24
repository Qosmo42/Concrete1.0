"""Optional Chromium geometry check for the logo CSS (synthetic DOM/art only).

Run from the repository root after npm ci, with Python Playwright installed:
    python3 scripts/check-logo-layout.py --chromium /path/to/chromium

No Steam assets or client files are required.
"""
from playwright.sync_api import sync_playwright
import argparse
import subprocess
import json
import base64

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--chromium", help="Path to an installed Chromium binary")
args = parser.parse_args()
program="""import {normalizeSettings} from './src/settings.ts'; import {resolveRoles} from './src/theme/discovery.ts'; import {detailAndLaunchCss} from './src/theme/surfaces.ts'; import {VERIFIED_STAMP} from './src/theme/currentBuild.ts'; console.log(JSON.stringify([{}, {gameLogoSize:60,launchLogoSize:60}, {gameLogoSize:150,launchLogoSize:150}, {showGameLogo:false}, {showLaunchLogo:false}, {cleanDetails:false}, {cinematicLaunch:false}].map(p=>detailAndLaunchCss(normalizeSettings(p),resolveRoles({},VERIFIED_STAMP)))));"""
csss=json.loads(subprocess.check_output(['node','--import','tsx','--input-type=module','-e',program],text=True))
# Deterministic synthetic logos, no Steam artwork. Test native-like transforms and
# a nested title/BoxSizer, plus image-as-role and plain-text fallback.
def svg(w,h):
 return 'data:image/svg+xml;base64,'+base64.b64encode(f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><rect width="100%" height="100%" fill="#f2da95"/><text x="50%" y="60%" font-family="sans-serif" text-anchor="middle" font-size="{min(w/12,h/3)}">ASHEN VALE</text></svg>'.encode()).decode()
native="""
html,body{margin:0;background:#25253e;color:white;height:100%;width:100%;font:16px sans-serif}
.aqfOaplliDM-{position:relative} .tBc3IiNaaho-{position:relative}
.i9KcRmbfbvg-{height:50vh;position:relative;overflow:hidden;} .rzNYjeGJ-u8-{position:absolute;inset:0;background:linear-gradient(115deg,#1f435a,#1e305f,#b15c38)}
.jwmOqyEZJ3c-{position:absolute;inset:5% 15% 25% 15%;display:flex;justify-content:center;align-items:center}
.nE-LwRJzvNM-{position:relative;width:100%;height:100%}
.box-sizer{position:absolute;left:50%;top:10%;width:200px;height:88px;transform:translateX(-50%)}
.hNHwGI-JZlg-{width:100%;height:100%;position:relative;display:block;transform:scale(.75)}
.hNHwGI-JZlg- img{display:block;width:160px;height:80px;object-fit:contain}
.XzQVNZx-stM-{height:64px;background:#494158;box-sizing:border-box}
.TMbLxXO0hoY-{position:absolute;inset:0;height:100vh;display:flex;flex-direction:column;background:#0009}
._9EruAXPiYy4-{display:flex;justify-content:center;align-items:center;flex:1;min-height:0}
.b7oLKTf-hV0-{width:180px;height:70px;} .b7oLKTf-hV0- img {width:150px;height:60px}
.B5WZFwiBeeg-{height:88px;display:flex;align-items:center;justify-content:center}
.D6t0gab-ikM-{padding:10px;background:#222}
"""
def html(css, mode,ratio=(1000,300), variant='nested', launch_variant='wrapper'):
 src=svg(*ratio)
 if variant=='nested':
  title=f'<div class="jwmOqyEZJ3c-"><div class="nE-LwRJzvNM-"><div class="box-sizer"><div class="hNHwGI-JZlg-"><img id="hero-logo" src="{src}"></div></div></div></div>'
 elif variant=='direct':
  title=f'<div class="hNHwGI-JZlg-"><img id="hero-logo" src="{src}"></div>'
 else:
  title='<div class="jwmOqyEZJ3c-" id="fallback-title">Plain text title</div>'
 if mode=='launch':
  launch_logo = (
   f'<img class="b7oLKTf-hV0-" id="launch-logo" src="{src}">'
   if launch_variant == 'direct' else
   f'<div class="b7oLKTf-hV0-"><img id="launch-logo" src="{src}"></div>'
  )
  launch=f'<div class="TMbLxXO0hoY-" id="launch"><div class="_9EruAXPiYy4-" id="launch-top">{launch_logo}</div><div class="B5WZFwiBeeg-"><div class="D6t0gab-ikM-" id="launch-status">Preparing to launch <button>Cancel</button></div></div></div>'
 else: launch=''
 return f'<!doctype html><html data-frosted-fluorite><head><style>{native}</style><style>{css}</style></head><body><div class="aqfOaplliDM-"><div class="tBc3IiNaaho-"><div class="i9KcRmbfbvg-" id="hero"><div class="rzNYjeGJ-u8-"></div>{title}<span id="unrelated" style="position:absolute;right:12px;top:12px;">Badge</span></div></div><div class="tDK2Pg6-zpk-"><div class="XzQVNZx-stM-" id="dock">Action Dock</div><div class="hKFZHHtKR24-" id="tabs">Game information</div></div>{launch}</div></body></html>'
def rect(page,s):
 return page.locator(s).bounding_box()
def near(a,b,tol=2):return abs(a-b)<=tol
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=args.chromium,args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
 totals=0
 for w,h in [(1280,720),(1280,800),(1920,1080),(3840,2160),(3440,1440),(800,600)]:
  page=browser.new_page(viewport={'width':w,'height':h})
  for ratio in [(1000,300),(300,1000),(720,720)]:
   for variant in ('nested','direct'):
    before=[]; dock_rects=[]
    for idx in (1,0,2):
     page.set_content(html(csss[idx],'detail',ratio,variant))
     logo=rect(page,'#hero-logo'); dock=rect(page,'#dock'); hero=rect(page,'#hero')
     assert logo and dock and hero
     assert logo['x']>=15 and near(logo['x'],max(16,min(w*.03,64))), (w,h,variant,logo)
     assert logo['y']+logo['height']<dock['y'],(w,h,variant,logo,dock)
     assert page.locator('#hero-logo').evaluate("(e)=>getComputedStyle(e).objectFit")=='contain'
     assert page.locator('#hero-logo').evaluate("(e)=>getComputedStyle(e).objectPosition")=='0% 100%'
     before.append(logo['width']*logo['height']); dock_rects.append(dock)
     totals+=1
    assert before[0]<before[1]<before[2]
    assert dock_rects[0]==dock_rects[1]==dock_rects[2]
   for launch_variant in ('wrapper','direct'):
    areas=[]
    status_rects=[]
    for idx in (1,0,2):
     page.set_content(html(csss[idx],'launch',ratio,launch_variant=launch_variant))
     logo=rect(page,'#launch-logo'); status=rect(page,'#launch-status')
     assert logo and status
     assert near(logo['x']+logo['width']/2,w/2), (w,h,logo)
     assert logo['y']+logo['height']<status['y'], (w,h,logo,status)
     assert page.locator('#launch-logo').evaluate("(e)=>getComputedStyle(e).objectFit")=='contain'
     areas.append(logo['width']*logo['height'])
     status_rects.append(status)
     totals+=1
    assert areas[0]<areas[1]<areas[2],areas
    assert status_rects[0]==status_rects[1]==status_rects[2]
  page.set_content(html(csss[3],'detail'))
  assert page.locator('#hero-logo').evaluate("(e)=>getComputedStyle(e).visibility")=='hidden'
  assert page.locator('#tabs').evaluate("(e)=>getComputedStyle(e).visibility")=='visible'
  page.set_content(html(csss[3],'launch'))
  assert page.locator('#launch-logo').evaluate("(e)=>getComputedStyle(e).visibility")=='visible'
  page.set_content(html(csss[4],'launch'))
  assert page.locator('#launch-logo').evaluate("(e)=>getComputedStyle(e).visibility")=='hidden'
  assert page.locator('#launch-status').evaluate("(e)=>getComputedStyle(e).visibility")=='visible'
  page.set_content(html(csss[4],'detail'))
  assert page.locator('#hero-logo').evaluate("(e)=>getComputedStyle(e).visibility")=='visible'
  page.set_content(html(csss[0],'detail',variant='fallback'))
  assert page.locator('#fallback-title').evaluate("(e)=>getComputedStyle(e).visibility")=='visible'
  print('PASS',w,h)
  page.close()
 browser.close()
 print(totals,'responsive logo geometry checks passed')
