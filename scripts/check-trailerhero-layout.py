"""Real Chromium regression for the reported 1500x844 TrailerHero geometry.
Synthetic fixture only; never loads Steam or third-party media.
"""
import argparse
import json
import subprocess
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--chromium", default="/usr/bin/chromium")
args = parser.parse_args()

program = """import {normalizeSettings} from './src/settings.ts'; import {resolveRoles} from './src/theme/discovery.ts'; import {detailAndLaunchCss} from './src/theme/surfaces.ts'; import {VERIFIED_STAMP} from './src/theme/currentBuild.ts'; console.log(JSON.stringify([{}, {gameLogoSize:60}, {gameLogoSize:150}, {showGameLogo:false}, {cleanDetails:false}].map(p=>detailAndLaunchCss(normalizeSettings(p),resolveRoles({},VERIFIED_STAMP)))));"""
css = json.loads(subprocess.check_output(["node", "--import", "tsx", "--input-type=module", "-e", program], text=True))
native = """
html,body{margin:0;height:100%;width:100%;}
.aqfOaplliDM-{--ff-detail-controls-height:145px;--basicui-footer-height:40px;}
.i9KcRmbfbvg-{height:45vh;position:relative;overflow:hidden;}
.rzNYjeGJ-u8-{position:absolute;inset:0;background:#324572}
.jwmOqyEZJ3c-{position:absolute;inset:5% 15% 25% 15%;display:flex;}
.nE-LwRJzvNM-{position:relative;width:100%;height:100%;}
.box-sizer{position:absolute;left:50%;top:10%;width:200px;height:88px;transform:translateX(-50%);}
.hNHwGI-JZlg-{position:relative;width:100%;height:100%;transform:scale(.75);}
.hNHwGI-JZlg- img{width:160px;height:80px;}
.XzQVNZx-stM-{height:93px;box-sizing:border-box;}
"""
# The renderer's relevant layout contract; no playback implementation,
# source resolution, or media requests are simulated here.
plugin = """
.trailerhero-target{position:relative!important;overflow:hidden!important;isolation:isolate!important;}
.trailerhero-video{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;pointer-events:none!important;opacity:0!important;z-index:1!important;}
.trailerhero-video.trailerhero-visible{opacity:1!important;transform:scale(1.04)!important;}
.trailerhero-logo{position:absolute!important;left:5vw!important;bottom:8vh!important;width:34vw!important;height:auto!important;max-height:22vh!important;opacity:0!important;z-index:5!important;transform:translateY(8px)!important;}
.trailerhero-logo.trailerhero-visible{opacity:1!important;transform:none!important;}
"""
asset = "https://fixture.invalid/steam/apps/12345/library_logo.png"

def scene(c, variant, enabled=True):
    image = f'<img id="logo" src="{asset}">'
    if variant == "direct":
        title = f'<div id="target" class="hNHwGI-JZlg-">{image}</div>'
    elif variant == "wrapped":
        title = f'<div class="hNHwGI-JZlg-"><div id="target" class="box-sizer">{image}</div></div>'
    else:
        title = f'<div class="jwmOqyEZJ3c-"><div class="nE-LwRJzvNM-"><div class="box-sizer"><div id="target" class="hNHwGI-JZlg-">{image}</div></div></div></div>'
    return f'<html data-frosted-fluorite><head><style>{native}</style><style id="theme">{c}</style>{("<style id=trailerhero-style>"+plugin+"</style>") if enabled else ""}</head><body><div class="aqfOaplliDM-"><div class="tBc3IiNaaho-"><div class="i9KcRmbfbvg-" id="hero"><div class="rzNYjeGJ-u8-"></div>{title}</div></div><div class="tDK2Pg6-zpk-"><div class="XzQVNZx-stM-" id="dock"><button>Play</button></div><div class="hKFZHHtKR24-">Game details</div></div></div></body></html>'

def rect(p, s):
    return p.locator(s).bounding_box()

def near(a, b, tolerance=1.5):
    return abs(a-b) <= tolerance

def same_rect(a, b):
    return all(near(a[k], b[k]) for k in ("x","y","width","height"))

def eligible(r, w, h):
    if r["width"] < min(420,w*.35) or r["height"] < min(180,h*.28):
        return False
    # Captured logo candidate has no hero/background bias.
    score = min(900,r["width"]*r["height"]/900)+max(0,260-abs(r["y"]))/2-max(0,abs(r["x"])-4)*4-max(0,abs(r["y"])-8)*4
    return score>0 and r["x"]<w and r["y"]<h and r["x"]+r["width"]>0 and r["y"]+r["height"]>0

def computed(p, s, prop):
    return p.locator(s).evaluate("(el,p)=>getComputedStyle(el).getPropertyValue(p)",prop)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chromium,args=["--no-sandbox","--disable-gpu","--disable-dev-shm-usage"])
    total=0
    for w,h in [(1500,844),(1280,720),(1280,800),(1920,1080),(3840,2160),(800,600)]:
        page=browser.new_page(viewport={"width":w,"height":h})
        page.route("https://fixture.invalid/**", lambda route:route.abort())
        for variant in ("direct","nested","wrapped"):
            for index in (0,1,2,3):
                page.set_content(scene(css[index],variant))
                hero=rect(page,"#hero")
                target=rect(page,"#target")
                logo=rect(page,"#logo")
                dock=rect(page,"#dock")
                assert same_rect(target,hero),(w,h,variant,index,target,hero)
                assert eligible(target,w,h),(w,h,variant,index,target)
                assert computed(page,"#target","filter")=="none"
                if index != 3:
                    assert near(logo["x"],max(16,min(w*.03,64))),(w,h,variant,index,logo)
                    assert logo["y"]+logo["height"]<dock["y"],(w,h,variant,index,logo,dock)
                else:
                    assert computed(page,"#logo","visibility")=="hidden"
                page.evaluate("""() => {
                    const t=document.querySelector("#target");
                    t.classList.add("trailerhero-target");
                    const v=document.createElement("video");
                    v.className="trailerhero-video trailerhero-visible";
                    t.prepend(v);
                }""")
                assert same_rect(rect(page,"#target"),hero)
                assert eligible(rect(page,"#target"),w,h)
                assert same_rect(rect(page,"#dock"),dock)
                video=rect(page,"video")
                assert video["width"]>=hero["width"] and video["height"]>=hero["height"]
                assert computed(page,"video","opacity")=="1"
                assert computed(page,"#target","overflow")=="hidden"
                # An injected logo must neither move the host nor take over
                # the native image selector while it is still fading in.
                page.evaluate("""() => {
                    const a=document.createElement("img");
                    a.className="trailerhero-logo";
                    a.src=document.querySelector("#logo").src;
                    document.querySelector("#target").append(a);
                }""")
                assert same_rect(rect(page,"#target"),hero)
                if index!=3:
                    assert computed(page,"#logo","visibility")=="visible"
                    page.locator(".trailerhero-logo").evaluate("(e)=>e.classList.add('trailerhero-visible')")
                    assert same_rect(rect(page,".trailerhero-logo"),logo),(variant,index,rect(page,".trailerhero-logo"),logo)
                    assert computed(page,"#logo","visibility")=="hidden"
                    assert computed(page,".trailerhero-logo","visibility")=="visible"
                    assert computed(page,".trailerhero-logo","opacity")=="1"
                else:
                    assert computed(page,".trailerhero-logo","visibility")=="hidden"
                # Runtime unload restores ordinary layout rather than
                # retaining compatibility geometry or a duplicate node.
                page.evaluate("""() => {
                    document.querySelector(".trailerhero-logo").remove();
                    document.querySelector("video").remove();
                    document.querySelector("#target").classList.remove("trailerhero-target");
                    document.querySelector("#trailerhero-style").remove();
                }""")
                if index!=3 and variant!="wrapped":
                    assert same_rect(rect(page,"#logo"),logo)
                    assert not same_rect(rect(page,"#target"),hero)
                total+=1
        page.close()
        print("PASS",w,h)
    browser.close()
print(total,"TrailerHero geometry scenarios passed")
