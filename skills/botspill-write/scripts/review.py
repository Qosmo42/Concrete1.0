"""Make a standalone one-view script with hover, focus and tap references."""
from pathlib import Path
from urllib.parse import urlparse
from html import escape as esc
import argparse, json, base64, math
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('board',type=Path)
p.add_argument('output',type=Path)
a=p.parse_args()
board=json.loads(a.board.read_text(encoding='utf-8'))
def stamp(n):
    if not math.isfinite(n) or n<0:raise ValueError('Check time in seconds.')
    return f'{int(n//60)}:{n%60:04.1f}'
items=[]
refs=[]
last=0
for i,row in enumerate(board['lines'],1):
    x,y=row['start'],row['end']
    if x<last or y<=x:raise ValueError('Check the timing of line '+str(i))
    last=y
    if not row['text'].strip() or not row['visual'].strip():raise ValueError('Supply a spoken line and visual note.')
    source=row.get('source','')
    if source and (urlparse(source).scheme not in ('https','http') or not urlparse(source).netloc):raise ValueError('Use a public source URL or omit.')
    media=[]
    for file in row.get('images',[]):
        root=a.board.resolve().parent
        image=(root/file).resolve()
        if root not in image.parents:raise ValueError('Put reference images beside the input or in a subfolder.')
        kind={'.png':'png','.jpg':'jpeg','.jpeg':'jpeg','.webp':'webp'}[image.suffix.lower()]
        data=base64.b64encode(image.read_bytes()).decode('ascii')
        media.append(f'<img alt="Reference {i}" src="data:image/{kind};base64,{data}">')
    cue=f'{stamp(x)} to {stamp(y)}'
    link=f'<a href="{esc(source)}" rel="noopener noreferrer" target="_blank">Source</a>' if source else ''
    desc=esc(row['visual'])
    typ=esc(row['kind'])
    mediahtml=''.join(media)
    items.append(f'<span>{esc(row["text"])} <button aria-label="Reference {i}" aria-controls="ref{i}" type="button">{i}</button></span> ')
    refs.append(f'<section id="ref{i}"><strong>{i} · {cue} · {typ}</strong><p>{desc} {link}</p><div>{mediahtml}</div></section>')
if not items:raise ValueError('Add lines to the board.')
html="""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Script review</title><style>
:root{color-scheme:light}body{margin:3em auto;padding:0 5%;max-width:1050px;color:#151822;background:#fff;font:17px/1.5 system-ui}
h1{font-size:clamp(26px,4vw,40px);line-height:1.16}main{display:grid;grid-template-columns:1fr 340px;gap:36px}
article{font-size:21px;line-height:1.85}button{vertical-align:super;background:#f0f4ff;color:#1649cc;border:none;cursor:pointer;font-size:13px;min-width:27px;height:27px;border-radius:50%}
button[aria-pressed=true]{background:#fd4c01;color:#0f0d0a}a{color:#1742c3}aside{align-self:start;position:sticky;top:10px}
section{border-top:1px solid #ccd2df;padding:12px 0}div{display:flex;gap:8px;flex-wrap:wrap}
img{max-width:100%;max-height:36vh;object-fit:contain}aside{max-height:85vh;overflow:auto}
@media(max-width:760px){main{display:block}aside{position:sticky;bottom:0;z-index:1;background:white;max-height:42vh}img{max-height:20vh}}
@media print{aside,button{display:none}main{display:block}}
</style><main><article><h1>"""+esc(board['title'])+"</h1>"+''.join(items)+"""</article><aside aria-live="polite"></aside></main>
<h2>Shot references</h2>"""+''.join(refs)+"""<script>
const pane=document.querySelector('aside')
const buttons=document.querySelectorAll('button')
function show(b){
 for(const v of buttons)v.setAttribute('aria-pressed',String(v===b))
 const item=document.getElementById(b.getAttribute('aria-controls')).cloneNode(true)
 item.removeAttribute('id')
 pane.replaceChildren(item)
 pane.scrollTop=0
}
for(const b of buttons)for(const event of ['pointerenter','focus','click'])b.addEventListener(event,()=>show(b))
show(buttons[0])
</script></html>"""
with a.output.open('x',encoding='utf-8') as f:f.write(html)
