"""Real Chromium paint test of the generated CSS and Home return controller.

Synthetic native Home with a first-game image and a preloaded custom backdrop.
Run from repo root: python3 scripts/check-home-backdrop.py --chromium /usr/bin/chromium
"""
import argparse
import io
import subprocess
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--chromium", default=None)
args = parser.parse_args()
program = """
import {buildSync} from 'esbuild';
const result=buildSync({stdin:{contents:`
import {watchHome} from './src/theme/layout';
import {HomeBackdrop} from './src/theme/homeBackdrop';
import {resolveRoles} from './src/theme/discovery';
import {nativeCss,tokensCss} from './src/theme/styles';
import {normalizeSettings} from './src/settings';
const roles=resolveRoles({},'11347972');
const settings=normalizeSettings({});
window.ffCss=tokensCss(settings)+nativeCss(settings,roles);
window.guard=new HomeBackdrop(document,roles);
window.stopHome=watchHome(document,roles);
window.guard.onRoute('/library/home');
`,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,platform:'browser',format:'iife'});
console.log(result.outputFiles[0].text);
"""
bundle = subprocess.check_output(
    ["node", "--input-type=module", "-e", program], text=True
)
native = """
html,body{margin:0;background:black;width:100%;height:100%}
.Ii-H-52Dzjw-{position:relative;width:100vw;height:80vh;overflow:hidden}
.Ii-H-52Dzjw- img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transition:opacity .3s,transform .3s}
.Ii-H-52Dzjw- img.current{z-index:2;opacity:1}
.Ii-H-52Dzjw- img.previous{z-index:3;opacity:.65;transform:scale(1.1)}
.Ii-H-52Dzjw- img.preload{z-index:0;opacity:0;transform:scale(1.1)}
.layer{position:absolute;inset:0;z-index:2}
.layer.arriving{animation:testArrival .3s both}
@keyframes testArrival{from{opacity:0;transform:scale(1.15)}to{opacity:1;transform:none}}
"""
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=args.chromium, args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 800, "height": 500})
    def asset(route, color):
        route.fulfill(content_type="image/svg+xml", body=(
            f'<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900">'
            f'<rect width="1600" height="900" fill="{color}"/>'
            '<rect x="240" y="0" width="30" height="900" fill="white"/></svg>'
        ))
    page.route("https://fixture.invalid/steam/apps/111/library_hero.jpg",
               lambda route: asset(route, "#ff0000"))
    page.route("https://fixture.invalid/custom/second.jpg",
               lambda route: asset(route, "#00ff00"))
    page.set_content('<html data-frosted-fluorite data-ff-window="main"><body><main></main></body></html>')
    page.add_style_tag(content=native)
    page.add_script_tag(content=bundle)
    page.add_style_tag(content=page.evaluate("ffCss"))
    page.evaluate("""() => {
      window.mount=returning=>{
        const first='https://fixture.invalid/steam/apps/111/library_hero.jpg';
        const second='https://fixture.invalid/custom/second.jpg';
        document.querySelector('main').innerHTML=`
          <div class="TDMpZDgcBTU- BigArtMode"><div class="DaA-L7ruhkI-">
            <div class="Q6pMVWlnU08-"><div class="l3JGrIrMK00-">
              <div class="Ii-H-52Dzjw-"><img class="current" src="${returning?first:second}">
                <img class="preload" src="${returning?second:first}"></div>
              <div class="eOVDqb2TKgI-"><div class="fM-KufRuWbQ-" data-appid="111"></div>
                <div class="fM-KufRuWbQ- ${returning?'':'gpfocus'}" data-appid="222"></div>
                <div class="fM-KufRuWbQ-" data-appid="333"></div></div>
            </div></div><div class="tnXUD5b4-eI-"></div>
          </div></div>`;
      };
      mount(false);
    }""")
    page.wait_for_function("Array.from(document.images).every(i=>i.complete&&i.naturalWidth)")
    page.wait_for_selector("[data-ff-native-home]", state="attached")
    def pixel():
        return Image.open(io.BytesIO(page.screenshot())).convert("RGB").getpixel((400, 150))
    def green():
        red, green, blue = pixel()
        assert green > 180 and red < 30 and blue < 30, (red, green, blue)
    green()
    # Compare a detailed art crop, not just the solid center pixel.
    def art():
        return Image.open(io.BytesIO(page.screenshot())).convert("RGB").crop((30, 85, 770, 200))
    expected = art()
    page.evaluate("""() => {
      guard.onRoute('/library/app/222');
      document.querySelector('main').innerHTML='';
      guard.onRoute('/library/home');
      mount(true);
    }""")
    page.wait_for_selector("[data-ff-home-return-art]", state="attached")
    assert page.locator(".current").get_attribute("src").endswith("/111/library_hero.jpg")
    assert page.locator(".gpfocus").count() == 0
    # Native first art is red. A screenshot of the temporary first frame must
    # actually paint green, not a black/blank fade or a changed image geometry.
    green()
    page.evaluate("""() => {
      const wrong=document.querySelector('.current'), right=document.querySelector('.preload');
      const wrapper=document.createElement('div');
      wrapper.className='layer arriving';
      wrong.parentElement.prepend(wrapper);
      wrapper.append(right);
      wrong.className='previous'; right.className='current';
      document.querySelector('[data-appid="222"]').classList.add('gpfocus');
    }""")
    green()
    assert page.locator(".previous").evaluate("el=>getComputedStyle(el).visibility") == "hidden"
    assert page.locator(".current").evaluate("el=>getComputedStyle(el).transitionProperty") == "none"
    assert page.locator(".layer").evaluate("el=>getComputedStyle(el).animationDuration") == "0s"
    assert page.locator(".layer").evaluate("el=>getComputedStyle(el).opacity") == "1"
    assert page.locator(".layer").evaluate("el=>new DOMMatrixReadOnly(getComputedStyle(el).transform === 'none' ? undefined : getComputedStyle(el).transform).isIdentity"), page.locator(".layer").evaluate("el=>getComputedStyle(el).transform")
    assert not ImageChops.difference(art(), expected).getbbox(), "Artwork crop must match settled native art"
    assert page.locator(".previous").get_attribute("data-ff-home-return-art") == ""
    page.locator(".previous").evaluate("el=>el.remove()")
    page.wait_for_selector("[data-ff-home-return-art]", state="detached")
    page.wait_for_selector("[data-ff-home-return-still]", state="detached")
    green()
    assert not ImageChops.difference(art(), expected).getbbox(), "No animation replay after release"
    assert page.locator(".current").evaluate("el=>getComputedStyle(el).transitionDuration") == "0.3s, 0.3s"
    print("Home return: same selected artwork, no duplicate zoom, native transitions restored")
    browser.close()
