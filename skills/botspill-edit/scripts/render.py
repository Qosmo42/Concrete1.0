"""Export Bot Spill overlays at 1080 by 1920. Requires Pillow 10+."""
import argparse
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps
from brand import highlight, dialogue, finish, paper, ink, orange, put, fit, text

p = argparse.ArgumentParser(description=__doc__)
p.add_argument('--top', required=True)
p.add_argument('--bottom', required=True)
p.add_argument('--caption', required=True)
p.add_argument('--out', type=Path, required=True)
p.add_argument('--icon', type=Path)
p.add_argument('--emoji', type=Path)
a = p.parse_args()
lines = [a.top.strip(), a.bottom.strip()]
rows = a.caption.split('|')
if not all(lines) or len(' '.join(lines).split()) > 7:
    p.error('Use two nonempty lines totalling at most seven words.')
if len(rows)>2 or not all(r.strip().lstrip('*').strip() for r in rows):
    p.error('Use one or two readable caption rows.')
if any(ord(k)>0xffff for k in ''.join(lines)+a.caption):
    p.error('Use an image for emoji. This renderer expects text in the bundled fonts.')
if any(fit('plus-jakarta-sans',r.lstrip('*'),1610,169,138 if r.startswith('*') else 124)[0].size<92 for r in rows):
    p.error('Split the caption into shorter spoken units.')

def blank():
    return Image.new('RGBA',(1080,1920))

def insert(layer, path, x, y, n):
    graphic = ImageOps.contain(Image.open(path).convert('RGBA'),(n,n),Image.Resampling.LANCZOS)
    layer.alpha_composite(graphic,(x-graphic.width//2,y-graphic.height//2))

def custom():
    layer=Image.new('RGBA',(2120,810))
    d=ImageDraw.Draw(layer)
    for j,line in enumerate(lines):
        addon = a.emoji if j else a.icon
        reserve = (213 if j else 274) if addon else 0
        label = line.upper()
        m = fit('anton',label,1680-reserve,205,295)
        if m[0].size < 140:
            p.error('Shorten the headline to leave room for the icon.')
        x,y=1040+32*j,270+135*2*j
        half=(m[1]+reserve)//2+54
        l,r=x-half,x+half
        if not j:
            left=l+reserve
            d.polygon([(left,y-137),(r-48,y-137),(r,y-89),(r,y+137),(left,y+137)],fill=paper)
            if addon:
                d.rounded_rectangle((l,y-124,l+248,y+124),46,fill='white')
                insert(layer,addon,l+124,y,202)
        else:
            d.rectangle((l,y-137,r,y+137),fill=orange)
            if addon:
                insert(layer,addon,r-136,y,188)
        text(layer,(x+(-1 if j else 1)*reserve//2,y),label,m,ink)
    return finish(layer,1.7,True)

def overlay(art,x,y):
    layer=blank()
    layer.alpha_composite(art,(x-art.width//2,y-art.height//2))
    return layer

variant=bool(a.icon or a.emoji)
head=custom() if variant else highlight(*lines)
top=overlay(head,521 if variant else 516,383 if variant else 363)
cover=overlay(head,521 if variant else 516,429 if variant else 522)
cap=overlay(dialogue(a.caption,124,138),515,1475)
a.out.mkdir(parents=True,exist_ok=True)
for name,layer in [('title',top),('cover',cover),('caption',cap)]:
    path=a.out/(name+'.png')
    if path.exists(): p.error('Choose a fresh output folder. Existing overlay found.')
if (a.out/'sample.jpg').exists(): p.error('Choose a fresh output folder.')
for name,layer in [('title',top),('cover',cover),('caption',cap)]:
    layer.save(a.out/(name+'.png'))
sample=Image.new('RGBA',(1080,1920),'#252731')
sample.alpha_composite(top)
sample.alpha_composite(cap)
sample.convert('RGB').save(a.out/'sample.jpg',quality=96)
