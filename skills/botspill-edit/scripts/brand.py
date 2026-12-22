"""Bot Spill video titles and dialogue. All assets are local."""
from PIL import Image,ImageDraw,ImageFilter,ImageFont
from pathlib import Path
from functools import lru_cache
root=Path(__file__).resolve().parent.parent/'assets'/'fonts'
paper=(252,234,207)
ink=(15,13,10)
orange=(253,76,1)
white=(255,246,229)

@lru_cache(180)
def font(k,size):
    return ImageFont.truetype(str(root/(k+'.ttf')),size)

def fit(k,txt,w,h,n):
    for size in range(n,22,-1):
        ft=font(k,size)
        l,t,r,b=ft.getbbox(txt)
        if r-l<=w and b-t<=h:return ft,r-l,b-t,l,t
    raise ValueError('Shorten this line')

def text(im,xy,txt,measure,color,stroke=0):
    ft,w,h,l,t=measure
    ImageDraw.Draw(im).text((round(xy[0]-w/2-l),round(xy[1]-h/2-t)),txt,font=ft,fill=color,stroke_width=stroke,stroke_fill=ink)

def finish(im,angle=0,hard=False):
    if angle:im=im.rotate(angle,resample=Image.Resampling.BICUBIC)
    mask=im.getchannel('A')
    bg=Image.new('RGBA',im.size,ink+(0,))
    bg.putalpha(mask.filter(ImageFilter.GaussianBlur(16)).point(lambda x:int(x*.60)))
    if hard:bg.paste(ink,(10,1,im.width+10,im.height+1),mask)
    bg.alpha_composite(im,(0,-12 if hard else -7))
    return bg.resize((im.width//2,im.height//2),Image.Resampling.LANCZOS)

@lru_cache(16)
def highlight(line1,line2,width=845):
    rows=(line1.strip(),line2.strip())
    if not all(rows) or len(' '.join(rows).split())>7:raise ValueError('Two lines, seven words maximum')
    im=Image.new('RGBA',(2120,810))
    d=ImageDraw.Draw(im)
    for i,line in enumerate(rows):
        txt=line.upper()
        m=fit('anton',txt,width*2-124,205,295)
        if m[0].size<140:raise ValueError('Shorten title for mobile legibility')
        cx,cy=1060+(i*2-1)*32,405+(i*2-1)*135
        w=m[1]//2+55
        l,t,r,b=cx-w,cy-137,cx+w,cy+137
        if i==0:
            d.polygon([(l,t),(r-51,t),(r,t+51),(r,b),(l,b)],paper)
        else:
            d.rectangle((l,t,r,b),orange)
        text(im,(cx,cy),txt,m,ink)
    return finish(im,1.7,True)

def put(a,b,x,y):
    a.paste(b,(round(x-b.width/2),round(y-b.height/2)),b)

def stamp(a,lines,center=(523,366),width=845):
    put(a,highlight(*lines,width=width),*center)

@lru_cache(80)
def dialogue(s,normal=155,bold=175):
    im=Image.new('RGBA',(2160,720))
    lines=s.split('|')
    for i,row in enumerate(lines):
        hot=row.startswith('*')
        word=row.lstrip('*')
        m=fit('plus-jakarta-sans',word,1610,169,bold if hot else normal)
        y=360+round((i-(len(lines)-1)*.5)*212)
        text(im,(1080,y),word,m,orange if hot else white,6)
    return finish(im)
