"""Build the offline interactive worksheet from the real Python pipeline."""
from pathlib import Path
import json
from ramp import draw_ramp, endpoints, measure

cases = {}
for drop in range(-100, 341, 10):
    image = draw_ramp(drop)
    a, b = endpoints(image)
    assert b == (560, 120 + drop)
    for scale in (50, 100, 200):
        cases[f"{drop}/{scale}"] = measure(a, b, image.shape[0], scale)

html = """<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1">
<title>Genesis Lite | Ramp lab</title>
<style>
body{background:#101b26;color:#ecf4fa;font:17px/1.5 system-ui;margin:5vh auto;width:min(92%,900px)}
small,b{color:#7ee2c5;letter-spacing:.06em}h1{font-size:clamp(30px,5vw,50px);margin:12px 0}
main{display:grid;grid-template-columns:1.6fr 1fr;gap:24px;align-items:center}
svg{background:#192c3e;border-radius:16px;width:100%;font:21px monospace;fill:white}
select,button{background:#243e55;color:white;border:1px solid #56718a;padding:8px;border-radius:8px;font:inherit}
input{width:100%;accent-color:#7ee2c5}output{display:block;font: bold 25px monospace;color:#ffd58d;margin:20px 0}
p{color:#c5d4df}details{border-top:1px solid #456078;padding:16px 0}summary,button{cursor:pointer}
@media(max-width:680px){main{grid-template-columns:1fr}}
</style>
<small>GENESIS LITE &nbsp; / &nbsp; LAB 01</small><h1>From pixels to a ramp</h1>
<p>Move B below A. Predict the sign of the angle before checking the result.</p>
<main><svg viewBox="0 0 640 480" aria-label="Ramp in image coordinates">
<defs><pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#345167"/></pattern></defs>
<rect width="640" height="480" fill="url(#grid)"/>
<text x="10" y="26">0,0</text><text x="10" y="66">y ↓</text>
<path id="triangle" fill="#7ee2c511" stroke="#92aab9" stroke-dasharray="6 6"/>
<line id="ramp" x1="80" y1="120" x2="560" stroke="#7ee2c5" stroke-width="6"/>
<circle cx="80" cy="120" r="9" fill="#ffd58d"/><circle id="dot" cx="560" r="9" fill="#ffd58d"/>
<text x="70" y="98">A (80,120)</text><text id="endpoint" x="425"></text></svg>
<section><label>Vertical drop in pixels <b id="value"></b><input id="drop" type="range" min="-100" max="340" step="10" value="180"></label>
<label>Pixels per metre <select id="scale"><option>50<option selected>100<option>200</select></label>
<output id="result"></output><p id="coords"></p><button id="reset">Reset example</button></section></main>
<p>Each setting uses results computed by Python from a generated image. The diagram shows the detected line. World coordinates start at the bottom left.</p>
<details><summary>Double the scale. What changes?</summary>At 200 pixels per metre, the same drawing represents half the length. Both axes shrink equally, so the angle stays fixed.</details>
<details><summary>Why does a positive drop give a negative angle?</summary>Image rows increase downwards. World height increases upwards. Moving down 180 pixels means a world displacement of −1.8 m at 100 pixels per metre.</details>
<script>
const cases=DATA;
const el=id=>document.getElementById(id);
function render(){
 const d=+el('drop').value,y=120+d,r=cases[d+'/'+el('scale').value];
 el('value').textContent=d;
 el('triangle').setAttribute('d','M80 120 H560 V'+y+' Z');
 el('ramp').setAttribute('y2',y);el('dot').setAttribute('cy',y);
 el('endpoint').setAttribute('y',y<60?y+34:y-18);
 el('endpoint').textContent='B (560,'+y+')';
 el('result').textContent=r.angle.toFixed(2)+'°  /  '+r.length.toFixed(3)+' m';
 el('coords').textContent='World (m)   A ('+r.start.join(', ')+') → B ('+r.end.join(', ')+')';
}
el('drop').oninput=el('scale').onchange=render;
el('reset').onclick=()=>{el('drop').value=180;el('scale').value=100;render()};render();
</script>"""
Path(__file__).with_name("lab.html").write_text(html.replace("DATA", json.dumps(cases)), encoding="utf-8")
print(f"Built {len(cases)} cases")
