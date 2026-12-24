from playwright.sync_api import sync_playwright
from pathlib import Path
import argparse

parser = argparse.ArgumentParser(description="Check Beta 2 modal fixtures with Chromium and Playwright.")
parser.add_argument("fixtures", type=Path, help="Output directory of beta2-modal-preview.ts")
parser.add_argument("--chromium", default=None, help="Optional local Chromium executable path")
args = parser.parse_args()
root = args.fixtures.resolve()
cases={
 'desktop-countdown':'<div id="position" class="_4UYxIKgcQq4-"><div id="panel" class="lEqqqt0n--k- DialogContent GenericConfirmDialog QnJz-rF9K6E-"><div class="YWAtQcOjW2Y-"><h2 class="DialogHeader">Switching to Desktop</h2></div></div></div>',
 'confirmation':'<div id="position" class="_4UYxIKgcQq4-"><div id="panel" class="lEqqqt0n--k- DialogContent GenericConfirmDialog"><h2>Confirm action</h2><p>Are you sure you want to proceed?</p><button class="DialogButton Destructive">Confirm</button><button class="DialogButton gpfocus">Cancel</button></div></div>',
 'regular-dialog':'<div id="position" class="_4UYxIKgcQq4-"><div id="panel" class="lEqqqt0n--k- DialogContent" role="dialog">Information</div></div>',
 'context':'<div id="position" class="_4UYxIKgcQq4-"><div id="context" class="BasicUIContextMenu _8DByIe8Ea8E-"><div class="q3pFgCOI2yI-">Options</div><div class="MTKb4J7AMgY-"><div class="OFr-eEHnljA-"><div class="O19fZ13-A5w- gpfocus">Cancel</div></div></div></div></div>',
 'power':'<div id="position" class="_4UYxIKgcQq4-"><div id="context" class="BasicUIContextMenu _8DByIe8Ea8E-" data-ff-power-menu><div class="q3pFgCOI2yI-">Power</div><div class="MTKb4J7AMgY-"><div class="OFr-eEHnljA-"><div class="O19fZ13-A5w- I9gEZvVo2Eg- gpfocus">Sleep</div><div class="O19fZ13-A5w-">Switch to Desktop</div><div class="O19fZ13-A5w-">Cancel</div></div></div></div></div>',
 'settings':'<div id="position" class="_4UYxIKgcQq4-"><div id="panel" class="mORFK1ZCuIg- DialogContent GenericConfirmDialog">Settings</div></div>',
 'fade':'<div id="panel" class="_0EiwrYogAFg-">Shutting down</div>',
 'suspend':'<div id="panel" class="s-Q3Zx6Bdrs-">Suspending</div>',
}
normal='rgba(10, 12, 18, 0.28)'
clear='rgba(0, 0, 0, 0)'
count=0
assert len(list(root.glob('*.html'))) == 14, 'Generate the 14 modal fixtures first.'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=args.chromium,args=['--no-sandbox','--disable-dev-shm-usage','--allow-file-access-from-files'])
 for w,h in [(1920,1080),(1280,800),(960,540)]:
  pg=b.new_page(viewport={'width':w,'height':h})
  for path in sorted(root.glob('*.html')):
   pg.goto(path.as_uri(),wait_until='domcontentloaded')
   expected_blur='blur(0px) saturate(1)' if 'reduced' in path.stem else 'blur(16px) saturate(1.16)'
   # Test the opening Power menu then replacing it with the timed confirmation
   # while a stale inactive Power entry remains in this same modal overlay.
   for name in ['power','desktop-countdown','confirmation','regular-dialog','context','settings','fade','suspend']:
    res=pg.evaluate('''([markup, n]) => {
      document.querySelector('#active').innerHTML=markup;
      const read=(id)=>{let e=document.getElementById(id); if(!e)return null;let s=getComputedStyle(e);return {bg:s.backgroundColor,image:s.backgroundImage,blur:s.backdropFilter,rect:e.getBoundingClientRect().toJSON()}};
      return {overlay:read('overlay'),scrim:read('scrim'),layer:read('active'),position:read('position'),context:read('context'),panel:read('panel')};
    }''',[cases[name],name])
    if name in ('power','context'):
     assert res['scrim']['bg']==clear and res['scrim']['blur']=='none' and res['context']['bg']==normal and res['context']['blur']==expected_blur,(name,path.name,res)
    elif name in ('desktop-countdown','confirmation','regular-dialog'):
     assert res['scrim']['bg']==normal and res['scrim']['blur']==expected_blur and res['overlay']['bg']==clear and res['layer']['bg']==clear and res['position']['bg']==clear,(name,path.name,res)
     assert res['panel']['image']!='none',(name,res['panel'])
    else:
     assert res['overlay']['bg']!=clear and res['scrim']['bg']!=normal,(name,path.name,res)
     if name=='settings': assert res['panel']['blur']=='none' and res['panel']['image']=='none',res
     else: assert res['panel']['bg']=='rgb(0, 0, 0)',res
    count+=1
   # Disabling the theme restores native backdrop, even after the active card opens.
   res=pg.evaluate('''(markup)=>{document.querySelector('#active').innerHTML=markup;document.documentElement.removeAttribute('data-frosted-fluorite');const s=getComputedStyle(document.querySelector('#scrim'));return [s.backgroundColor,s.backdropFilter]}''',cases['confirmation'])
   assert res[0]!='rgba(10, 12, 18, 0.28)',res
  pg.close()
 b.close()
print(f'PASS: {count} modal / palette / reduced-effects / viewport combinations')
