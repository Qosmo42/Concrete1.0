"""Exercise the actual generated CSS and route-local watcher in Chromium.

Synthetic markup follows HLTB's documented library layouts and Decky's shared
Title component. This is not a test in the real Steam client.
Run from repo root: python3 scripts/check-hltb-qam-layout.py --chromium /usr/bin/chromium
"""
import argparse
import subprocess
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--chromium", default=None)
args = parser.parse_args()
program = """
import {buildSync} from 'esbuild';
const result=buildSync({stdin:{contents:`
import {watchDetails} from './src/theme/layout';
import {resolveRoles} from './src/theme/discovery';
import {nativeCss,tokensCss} from './src/theme/styles';
import {normalizeSettings} from './src/settings';
const roles=resolveRoles({},'11347972');
const settings=normalizeSettings({});
window.ffCss=tokensCss(settings)+nativeCss(settings,roles);
window.startLayout=()=>{window.layout=watchDetails(document,roles);window.layout.setRoute(true)};
`,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,platform:'browser',format:'iife'});
console.log(result.outputFiles[0].text);
"""
bundle = subprocess.check_output(
    ["node", "--input-type=module", "-e", program], text=True
)
native = """
html,body{margin:0;width:100%;height:100%;font:16px sans-serif;color:white}
body{background:#191b24;--basicui-footer-height:40px}
#top{height:40px} #foot{position:fixed;bottom:0;height:40px;width:100%;background:#222;z-index:10}
.aqfOaplliDM-,.tBc3IiNaaho-,.i9KcRmbfbvg-{position:relative}
.i9KcRmbfbvg-{height:50vh;background:linear-gradient(130deg,#566c52,#263b47)}
.XzQVNZx-stM-{height:90px;box-sizing:border-box;background:#333}
#hltb-for-deck{position:relative}.hltb-info{position:relative;background:#333;border-bottom:2px solid #555}
.hltb-info ul{list-style:none;margin:0;padding:10px 2.8vw;display:flex;justify-content:space-evenly;}
.hltb-info li{text-align:center}.hltb-info p{margin:0;font-size:calc(16px * var(--hltb-text-scale,1))}
.hltb-info .label{font-size:calc(10px * var(--hltb-text-scale,1))}
.hltb-info-clean{position:absolute;top:-35vh;right:2.8vw;width:fit-content}
.hltb-info-clean ul{flex-direction:column}
.hltb-info-clean-default{position:absolute;top:-57px;height:57px;width:100%}
.ldDpFgRYF7Q-{height:34px;padding:0 16px;font-size:22px;font-weight:700;line-height:1.2;background:#222}
.QC-urYkMmYw-{width:300px}
.ldDpFgRYF7Q- button{height:28px;width:40px;border:0;background:#444;color:white}
"""
detail = """
<div id="top"></div><div class="aqfOaplliDM-" id="inner">
 <div class="tBc3IiNaaho-"><div class="i9KcRmbfbvg-" id="art"><div class="hNHwGI-JZlg-"><img id="logo" src="data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20width=%271000%27%20height=%27300%27%3E%3Crect%20width=%271000%27%20height=%27300%27%20fill=%27white%27/%3E%3C/svg%3E"></div></div></div>
 <div class="tDK2Pg6-zpk-" id="overview"><div class="FxbXgQP6ze4-">
 <div class="XzQVNZx-stM-" id="dock">Play · Steam Cloud · Controller · Settings</div>
 <div class="hKFZHHtKR24-">Native tabs</div>
 </div></div></div><div id="foot"></div>
"""
bar = """<div id="hltb-for-deck"><div class="hltb-info" id="bar">
<ul><li><p>71.1 hours</p><p class="label">MAIN STORY</p></li>
<li><p>141.4 hours</p><p class="label">MAIN + EXTRAS</p></li>
<li><p>255.5 hours</p><p class="label">COMPLETIONIST</p></li>
<li><p>132.4 hours</p><p class="label">ALL STYLES</p></li>
<li><button id="details">VIEW DETAILS</button></li></ul></div></div>"""
qam = """<div class="QC-urYkMmYw-">
<div class="ldDpFgRYF7Q-" id="steamTitle">Notifications</div>
<div class="ldDpFgRYF7Q-" id="deckyTitle" style="display:flex;position:sticky;top:0;padding-right:16px">
<div style="margin-right:auto;flex:.9">Decky</div>
<button id="store"><svg width="14" height="14" style="margin-top:-4px"><rect width="14" height="14"/></svg></button>
<button><svg width="14" height="14" style="margin-top:-4px"><rect width="14" height="14"/></svg></button></div>
<div class="ldDpFgRYF7Q-" id="customTitle" style="display:flex"><button><svg width="14" height="14"/></button><div>Plugin</div></div>
</div><div class="ldDpFgRYF7Q-" id="outside">Other UI</div>"""
measure = """() => {const get=id=>document.getElementById(id)?.getBoundingClientRect().toJSON();
return {dock:get('dock'),foot:get('foot'),art:get('art'),bar:get('bar'),wrapper:get('hltb-for-deck'),logo:get('logo'),
height:parseFloat(document.querySelector('#inner').style.getPropertyValue('--ff-detail-controls-height')),
clearance:parseFloat(getComputedStyle(document.querySelector('#inner')).getPropertyValue('--ff-hltb-clearance')) || 0,
updates:window.layout.report().layoutUpdates,targets:window.layout.report().resizeTargets}}"""
def load(page, content):
    page.set_content(f'<!doctype html><html data-frosted-fluorite><head><style>{native}</style></head><body>{content}</body></html>')
    page.add_script_tag(content=bundle)
    page.evaluate("() => {const style=document.createElement('style');style.textContent=ffCss;document.head.append(style)}")

def settle(page):
    page.evaluate("() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))")

count = 0
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chromium, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for w,h in [(640,400),(800,500),(960,540),(1280,800),(1920,1080),(2560,1440),(3840,2160)]:
        page = browser.new_page(viewport={"width": w, "height": h})
        load(page, detail)
        page.evaluate("startLayout")
        # Native, default, wrapped/default, side Clean, hidden, removal.
        for mode in ("absent", "default", "warm-pending", "warm-visible", "large", "clean", "hidden", "removed"):
            if mode == "default":
                page.locator("#overview").evaluate("(el,bar)=>el.insertAdjacentHTML('beforebegin',bar)",bar)
            elif mode == "warm-pending":
                page.evaluate("""() => {
                  layout.setRoute(false);
                  document.querySelector('#bar').className='hltb-info-absolute';
                  document.querySelector('#hltb-for-deck').style.display='none';
                  layout.setRoute(true);
                }""")
            elif mode == "warm-visible":
                page.evaluate("""() => {
                  document.querySelector('#bar').className='hltb-info';
                  document.querySelector('#hltb-for-deck').style.display='block';
                }""")
            elif mode == "large":
                page.locator("#bar").evaluate("el=>el.style.setProperty('--hltb-text-scale',1.5)")
            elif mode == "clean":
                page.locator("#bar").evaluate("el=>el.classList.add('hltb-info-clean')")
            elif mode == "hidden":
                page.locator("#bar").evaluate("el=>el.classList.remove('hltb-info-clean')")
                page.locator("#hltb-for-deck").evaluate("el=>el.style.display='none'")
            elif mode == "removed":
                page.locator("#hltb-for-deck").evaluate("el=>el.remove()")
            settle(page)
            r = page.evaluate(measure)
            assert r['dock']['bottom'] <= r['foot']['top'] + 1, (w,h,mode,r)
            # The pre-existing hero cap leaves a slightly larger gap on a
            # very tall unscaled viewport. Match the actual clamp, not an
            # assumption that the hero always fills exactly to the footer.
            overlap = h*.06
            expected = 40 + min(h*.96, max(h*.28, h-40-max(8,h*.012)-40-r['height']+overlap)) - overlap + r['height']
            assert abs(r['dock']['bottom']-expected) <= 2, (w,h,mode,r,expected)
            if mode == 'absent':
                baseline = r
            assert abs(r['art']['height'] - baseline['art']['height']) < 1, (w,h,mode,r,baseline)
            assert abs(r['dock']['bottom'] - baseline['dock']['bottom']) < 1, (w,h,mode,r,baseline)
            assert abs(r['height'] - 90) <= 2, (w,h,mode,r)
            if mode == 'default':
                default_baseline = r
            if mode in ('warm-pending', 'warm-visible'):
                assert abs(r['clearance'] - default_baseline['clearance']) <= 1, (w,h,mode,r)
                assert abs(r['logo']['y'] - default_baseline['logo']['y']) <= 1, (w,h,mode,r)
                assert abs(r['logo']['height'] - default_baseline['logo']['height']) <= 1, (w,h,mode,r)
            if mode in ('default','large','warm-visible'):
                assert abs(r['bar']['bottom'] - r['dock']['top'] + 6) <= 1, (w,h,mode,r)
                assert r['wrapper']['height'] == 0, (w,h,mode,r)
                assert abs(r['clearance'] - r['bar']['height'] - 6) <= 1, (w,h,mode,r)
                assert r['targets'] == 3, (w,h,mode,r)
                assert page.locator("#details").is_visible()
            elif mode in ('hidden','warm-pending'):
                assert r['clearance'] > 0 and not page.locator("#bar").is_visible(), (w,h,mode,r)
            else:
                assert not r['clearance'], (w,h,mode,r)
            settle(page)
            assert page.evaluate(measure)['updates'] == r['updates'], (w,h,mode,'geometry feedback')
            count += 1
        page.evaluate("layout.dispose()")
        assert page.evaluate("layout.report().resizeTargets") == 0
        for window in ("embedded","separate"):
            load(page, qam)
            if window == "separate":
                page.evaluate("() => {document.documentElement.dataset.ffWindow='qam';document.querySelector('.QC-urYkMmYw-').className='custom-root';document.querySelector('#outside').className='unrelated';document.querySelector('#outside').style.height='34px'}")
            info=page.evaluate("""() => {
              const title=id=>{let e=document.getElementById(id),s=getComputedStyle(e);return [e.offsetHeight,s.padding,s.backgroundColor,s.boxShadow]};
              let b=document.querySelector('#store').getBoundingClientRect(),svg=document.querySelector('#store svg').getBoundingClientRect();
              return {steam:title('steamTitle'),decky:title('deckyTitle'),custom:title('customTitle'),outside:title('outside'),center:[b.x+b.width/2-svg.x-svg.width/2,b.y+b.height/2-svg.y-svg.height/2]}}""")
            assert info['steam']==info['decky']==info['custom'],(w,h,window,info)
            assert info['steam'][0]==44 and max(map(abs, info['center']))<=1,(w,h,window,info)
            assert info['outside'][0]==34,(w,h,window,info)
            count+=1
        page.close()
    browser.close()
print(f"PASS: {count} viewport/mode geometry checks, including dynamic HLTB visibility and QAM header parity.")
