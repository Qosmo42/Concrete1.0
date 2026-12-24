"""Chromium regression: compare the previous frost renderer to the native one.

Generate surfaces/modal HTML and variants using surface-fixtures.ts,
beta2-modal-preview.ts and native-frost-variants.ts. All Steam CSS remains local.
"""
from pathlib import Path
import argparse
import json
import io
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

p = argparse.ArgumentParser()
p.add_argument("fixtures", type=Path)
p.add_argument("--chromium", default="/usr/bin/chromium")
args = p.parse_args()
root = args.fixtures.resolve()
variants = json.loads((root / "variants.json").read_text())
cases = {
    "power": '<div id="position" class="_4UYxIKgcQq4-"><div id="context" class="BasicUIContextMenu _8DByIe8Ea8E-" data-ff-power-menu><div class="q3pFgCOI2yI-">Power</div><div id="card" class="MTKb4J7AMgY-"><div id="list" class="OFr-eEHnljA-"><div id="focus" class="O19fZ13-A5w- I9gEZvVo2Eg- gpfocus">Sleep</div><div class="O19fZ13-A5w-">Switch to Desktop</div><div class="O19fZ13-A5w-">Cancel</div></div></div></div></div>',
    "context": '<div id="position" class="_4UYxIKgcQq4-"><div id="context" class="BasicUIContextMenu _8DByIe8Ea8E-"><div class="q3pFgCOI2yI-">Options</div><div id="card" class="MTKb4J7AMgY-"><div id="list" class="OFr-eEHnljA-"><div id="focus" class="O19fZ13-A5w- gpfocus">Play</div><div class="O19fZ13-A5w-">Properties</div></div><div id="submenu" class="OFr-eEHnljA-"><div class="O19fZ13-A5w-">Manage</div></div></div></div></div>',
    "countdown": '<div id="position" class="_4UYxIKgcQq4-"><div id="card" class="lEqqqt0n--k- DialogContent GenericConfirmDialog QnJz-rF9K6E-"><h2>Switching to Desktop</h2></div></div>',
    "confirm": '<div id="position" class="_4UYxIKgcQq4-"><div id="card" class="lEqqqt0n--k- DialogContent GenericConfirmDialog"><h2>Confirm action</h2><p>Are you sure you want to proceed?</p><button id="focus" class="DialogButton gpfocus">Cancel</button><button class="DialogButton Destructive">Confirm</button></div></div>',
    "settings": '<div id="position" class="_4UYxIKgcQq4-"><div id="card" class="mORFK1ZCuIg- DialogContent GenericConfirmDialog">Settings</div></div>',
    "fade": '<div id="card" class="_0EiwrYogAFg-">Shutting down</div>',
    "suspend": '<div id="card" class="s-Q3Zx6Bdrs-">Suspending</div>',
}
CASE_COMPARE = """([before,after,ids]) => {
  const style = document.getElementById('ff-preview');
  function read(css) {
    style.textContent = css;
    const out = {};
    for (const id of ids) {
      const element = document.getElementById(id);
      if (!element) continue;
      const s = getComputedStyle(element), r = element.getBoundingClientRect();
      out[id] = {
        geometry:[r.x,r.y,r.width,r.height].map(v=>Math.round(v*100)/100),
        background:s.backgroundColor, image:s.backgroundImage, color:s.color,
        border:s.borderRadius, borderColor:s.borderColor, shadow:s.boxShadow,
        visibility:s.visibility, display:s.display, opacity:s.opacity,
        pointer:s.pointerEvents, blur:s.backdropFilter
      };
    }
    return out;
  }
  return {before:read(before),after:read(after)};
}"""
stable = ["geometry", "background", "image", "color", "border", "borderColor", "shadow", "visibility", "display", "opacity", "pointer"]
clear = "rgba(0, 0, 0, 0)"
normal = "rgba(10, 12, 18, 0.28)"
stats = []
screens = root / "comparison"
screens.mkdir(exist_ok=True)
comparisons = 0

def verify_props(result, names, tag):
    for name in names:
        if name not in result["before"]:
            continue
        for prop in stable:
            old, new = result["before"][name][prop], result["after"][name][prop]
            assert old == new, (tag, name, prop, old, new)

def take_comparison(page, variant, tag):
    if variant["accent"] != "violet" or variant["label"] != "normal":
        return
    for phase in ["before", "after"]:
        page.locator("#ff-preview").evaluate("(el, css) => el.textContent = css", variant[phase])
        page.screenshot(path=str(screens / f"{tag}-{phase}.png"), animations="disabled")
    a, b = [Image.open(screens / f"{tag}-{phase}.png").convert("RGB") for phase in ["before", "after"]]
    delta = ImageStat.Stat(ImageChops.difference(a,b)).mean
    stats.append((tag, round(sum(delta)/3, 3)))

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=args.chromium, args=["--no-sandbox", "--disable-dev-shm-usage", "--allow-file-access-from-files"])
    for width, height in [(1280, 720), (1280, 800)]:
        page = browser.new_page(viewport={"width":width, "height":height})
        for scene in ["home", "detail", "launch", "menu", "qam", "library"]:
            path = root / "home" / "violet-home.html" if scene == "home" else root / "surfaces" / f"{scene if scene != 'library' else 'detail'}.html"
            page.goto(path.as_uri(), wait_until="domcontentloaded")
            if scene == "library":
                page.locator("#scroll").evaluate("(el)=>{el.className='g6lu19dQygE-';el.innerHTML='<div class=\"fixture-art\"></div><div id=\"tabheader\" class=\"k18sWxCDbgs- -lZeM6FxbKY-\"><div id=\"tabrow\" class=\"JeCIcIztz4Q-\">All Games　Installed　Collections</div></div>';}")
            # Native side scrim is below the menu BrowserView, not over its controls.
            page.add_style_tag(content="#menu-host,#qam-panel{z-index:4000!important}#header,#Footer{z-index:7000!important}")
            page.add_style_tag(content="*,*::before,*::after{animation-duration:0s!important;transition-duration:0s!important}")
            # Match real native narrow chrome, in addition to the existing panel fixtures.
            if scene != "home":
                page.locator("#fixture-header").evaluate("(el)=>{el.id='header';el.className='GamepadMode fWRX0yh9hj0-';el.style.cssText='position:absolute;top:0;left:0;right:0;z-index:8;justify-content:space-between;padding:0 16px;'}")
                page.locator("#fixture-footer").evaluate("(el)=>{el.id='Footer';el.className='_7byyHZsSfW4-';el.style.cssText='position:absolute;bottom:0;left:0;right:0;z-index:8;padding:0 16px;'}")
            ids = page.locator("[id]").evaluate_all("(els)=>els.map(e=>e.id).filter(id=>!['ff-preview','results'].includes(id))")
            for v in variants:
                result = page.evaluate(CASE_COMPARE, [v["before"],v["after"],ids])
                verify_props(result, ids, (width,height,scene,v["accent"],v["label"]))
                for panel in ["dock", "menu-panel", "qam-panel", "status"]:
                    if panel in result["after"]:
                        assert result["after"][panel]["blur"] == "none", (scene,panel,result)
                if "scrim" in result["after"]:
                    assert result["after"]["scrim"]["blur"] == ("blur(16px)" if v["enabled"] else "none"), result
                    assert result["after"]["scrim"]["background"] == normal
                    page.locator("#scrim").evaluate("(el)=>el.classList.remove('qvzarh029jY-')")
                    assert page.locator("#scrim").evaluate("(el)=>getComputedStyle(el).backdropFilter") == "none"
                    page.locator("#scrim").evaluate("(el)=>el.classList.add('qvzarh029jY-')")
                if scene == "library":
                    assert result["after"]["tabrow"]["blur"] == "none"
                    assert result["after"]["tabheader"]["blur"] == "none"
                    assert page.locator("#tabheader").evaluate("(el)=>getComputedStyle(el,'::before').backdropFilter") == ("blur(16px)" if v["enabled"] else "none")
                comparisons += 1
                take_comparison(page,v,f"{width}x{height}-{scene}")
        page.goto((root / "modals" / "violet-normal.html").as_uri(), wait_until="domcontentloaded")
        page.add_style_tag(content="*,*::before,*::after{animation-duration:0s!important;transition-duration:0s!important}")
        # A retained closed/visible side scrim and hidden modal overlay match Steam's own tree.
        page.locator("#art").evaluate("(el)=>el.insertAdjacentHTML('afterend','<div id=\"side\" class=\"_85W1mzCisHc- halRySDxfH4- U-ZDWOhehX4-\"></div>')")
        for v in variants:
            expected = "blur(16px)" if v["enabled"] else "none"
            for name, markup in cases.items():
                page.locator("#active").evaluate("(el,markup)=>el.innerHTML=markup", markup)
                page.locator("#overlay").evaluate("(el)=>el.style.display=''")
                page.locator("#side").evaluate("(el)=>el.classList.toggle('qvzarh029jY-',false)")
                result = page.evaluate(CASE_COMPARE, [v["before"],v["after"],["overlay","scrim","active","position","context","card","list","focus","submenu","side"]])
                verify_props(result, ["card", "list", "focus", "submenu"], (width,height,name,v["accent"],v["label"]))
                after = result["after"]
                if name in ["power", "context", "countdown", "confirm"]:
                    assert after["scrim"]["blur"] == expected and after["scrim"]["background"] == normal, (name, after)
                    assert after["overlay"]["background"] == clear and after["active"]["background"] == clear
                    assert after["card"]["blur"] == "none"
                    if "context" in after:
                        assert after["context"]["blur"] == "none" and after["context"]["background"] == clear
                else:
                    assert after["overlay"]["background"] != clear and after["scrim"]["background"] != normal, (name, after)
                comparisons += 1
                take_comparison(page,v,f"{width}x{height}-{name}")
                if name in ["power", "context"]:
                    # True standalone context, as Steam renders beside (not inside) the hidden overlay.
                    page.locator("#context").evaluate("(el)=>document.body.append(el)")
                    page.locator("#overlay").evaluate("(el)=>el.style.display='none'")
                    page.locator("#side").evaluate("(el)=>el.classList.add('qvzarh029jY-')")
                    out = page.evaluate(CASE_COMPARE,[v["before"],v["after"],["context","card","list","focus","submenu","side"]])
                    verify_props(out,["card","list","focus","submenu"],(name,"standalone",width,height))
                    assert out["after"]["context"]["blur"] == expected and out["after"]["context"]["background"] == normal
                    assert out["after"]["side"]["blur"] == "none"
                    comparisons += 1
                    # Replace a standalone Power menu with an active confirmation;
                    # retain the native side menu and prove only one full-scene filter remains.
                    page.locator("#context").evaluate("(el)=>el.remove()")
                    page.locator("#overlay").evaluate("(el)=>el.style.display=''")
                    page.locator("#active").evaluate("(el,markup)=>el.innerHTML=markup", cases["countdown"])
                    assert page.locator("#scrim").evaluate("(el)=>getComputedStyle(el).backdropFilter") == expected
                    assert page.locator("#side").evaluate("(el)=>getComputedStyle(el).backdropFilter") == "none"
                    comparisons += 1
            page.locator("#side").evaluate("(el)=>el.classList.remove('qvzarh029jY-')")
        # Reopen/dismiss native menus without rewriting the theme. Check that
        # a persistent closed scrim does not retain backdrop-filter after close.
        v = variants[0]
        page.locator("#ff-preview").evaluate("(el,css)=>el.textContent=css", v["after"])
        page.locator("#overlay").evaluate("(el)=>el.style.display='none'")
        page.locator("#active").evaluate("(el)=>{el.innerHTML='';el.classList.replace('active','inactive')}")
        cycles = page.evaluate("""() => {
          const side = document.getElementById('side');
          const style = document.getElementById('ff-preview');
          const initial = style.textContent;
          for (let i=0;i<100;i++){
            side.classList.add('qvzarh029jY-');
            if (getComputedStyle(side).backdropFilter !== 'blur(16px)') return i;
            side.classList.remove('qvzarh029jY-');
            if (getComputedStyle(side).backdropFilter !== 'none') return i;
          }
          return style.textContent===initial ? 100 : -1;
        }""")
        assert cycles == 100, cycles
        comparisons += 100
        page.close()
    browser.close()

print(f"PASS: {comparisons} before/after surface, modal, transition, preset and viewport comparisons")
print("Mean absolute RGB difference (0-255 per channel, synthetic art):")
for label, value in stats:
    print(f"  {label}: {value:.3f}")
