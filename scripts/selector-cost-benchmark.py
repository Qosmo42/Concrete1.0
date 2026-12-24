from pathlib import Path
import argparse, json, statistics
from playwright.sync_api import sync_playwright
parser = argparse.ArgumentParser(description="Synthetic forced restyle and insertion benchmark")
parser.add_argument("css", type=Path)
parser.add_argument("--chromium", required=True)
args = parser.parse_args()
css = json.loads(args.css.read_text())
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=args.chromium,args=["--no-sandbox","--disable-dev-shm-usage"])
    results={}
    for count in [5000,20000]:
        for mode in ["none","old","indexed","patched"]:
            page=browser.new_page(viewport={"width":1280,"height":800})
            page.set_content('''<!doctype html><html data-frosted-fluorite><head><style id="theme"></style><style>
            html,body{margin:0} .bench-node{display:block;height:2px;line-height:2px;color:#ddd}
            .bench-flip .bench-node{color:#aab} #bench{position:relative}
            *,*::before,*::after{transition:none!important;animation:none!important}
            </style></head><body><main id="bench"></main></body></html>''')
            result=page.evaluate('''([css,n])=>{
            document.querySelector('#theme').textContent=css;
            const bench=document.querySelector('#bench'),root=document.documentElement;
            const meaningful=['K8qCeOKfwRI-','O19fZ13-A5w-','fM-KufRuWbQ-','UkS643S252c-','KdVXoRuMVqo-','XsaXvMN2zqk-','JeCIcIztz4Q-','kwxrGJQL5-4-','ClGEWqq4TSI-','a2fZdFfqFXY-','r-2mVh4ikSM-','DX26wbzR1iU-'];
            const build=(count,offset=0)=>{const frag=document.createDocumentFragment();let group;
              for(let i=0;i<count;i++){
                if(i%10===0){group=document.createElement('div');group.className='bench-node group-'+(i%123);frag.append(group);}
                const el=document.createElement('div');el.className='bench-node node-'+((i+offset)%357)+' layout-'+(i%17)+(i%13===0?' '+meaningful[(i+offset)%meaningful.length]:'');group.append(el);
              }return frag;};
            bench.append(build(n));const flush=()=>{void bench.offsetHeight;void getComputedStyle(bench.lastElementChild.lastElementChild).color;};
            flush();const restyle=[],insert=[];
            for(let i=0;i<11;i++){const start=performance.now();root.classList.toggle('bench-flip');flush();if(i>1)restyle.push(performance.now()-start);}
            for(let i=0;i<8;i++){const added=document.createElement('section');added.append(build(6000,i*6000));const start=performance.now();bench.append(added);flush();if(i>1)insert.push(performance.now()-start);added.remove();flush();}
            return {restyle,insert};}''',[css[mode],count])
            page.close()
            results[(count,mode)]=[round(statistics.median(result[k]),1) for k in ['restyle','insert']]
            print(count,mode,results[(count,mode)],flush=True)
    browser.close()
