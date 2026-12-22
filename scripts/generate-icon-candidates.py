# -*- coding: utf-8 -*-
"""Honey & Journal Theme - icon candidates. Code-drawn, transparent, flat."""
import io, math, os
from PIL import Image, ImageDraw, ImageFont

S=3; W=1024
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT=os.path.join(ROOT,"assets","logo-candidates")

# one identity colour per source card
C=[
 (101,67,38,255),    # Amber Catalogue - deep amber
 (234,203,104,255),  # Honey Compendium - honey gold
 (208,156,114,255),  # Amber Workbook - clay amber
 (150,119,93,255),   # Honey Canvas - honey brown
 (118,88,91,255),    # Honey Journal - plum brown
 (175,145,121,255),  # Sand Panel 52 - sand
]
INK=(54,38,26,255)
CREAM=(252,244,224,255)
PAPER=(255,250,239,255)
HONEY=(234,203,104,255)
LIGHT_BG=(214,203,180,255)
DARK_BG=(43,34,27,255)
LIGHT_INK=(54,38,26,255)
DARK_INK=(252,244,224,255)
FONT_DIR=r"C:\Windows\Fonts"

def font(n,s):
    try: return ImageFont.truetype(os.path.join(FONT_DIR,n),s)
    except Exception: return ImageFont.load_default()
def scr(p): return (p[0]*S,p[1]*S)
def wd(v): return max(1,int(round(v*S)))
def canvas(): return Image.new("RGBA",(W*S,W*S),(0,0,0,0))
def finish(i): return i.resize((W,W),Image.LANCZOS)
def poly(d,pts,c): d.polygon([scr(p) for p in pts],fill=c)
def disc(d,ctr,r,c): d.ellipse([ctr[0]*S-r*S,ctr[1]*S-r*S,ctr[0]*S+r*S,ctr[1]*S+r*S],fill=c)
def rrect(d,b,r,c): d.rounded_rectangle([b[0]*S,b[1]*S,b[2]*S,b[3]*S],radius=r*S,fill=c)
def line(d,pts,c,w): d.line([scr(p) for p in pts],fill=c,width=wd(w),joint="curve")

def cand_journal_spine():
    img=canvas();d=ImageDraw.Draw(img)
    rrect(d,(280,170,744,854),28,INK)
    rrect(d,(322,220,702,300),16,CREAM)
    for i,c in enumerate(C):
        y=340+i*80
        d.rounded_rectangle([340*S,y*S,684*S,(y+58)*S],radius=12*S,fill=c)
    return finish(img)

def cand_open_journal():
    img=canvas();d=ImageDraw.Draw(img)
    poly(d,[(512,500),(890,420),(890,820),(512,890)],PAPER)
    poly(d,[(512,500),(134,420),(134,820),(512,890)],CREAM)
    line(d,[(512,500),(512,890)],INK,12)
    for i,c in enumerate(C[:3]):
        y=560+i*92
        rrect(d,(190,y,450,y+60),14,c)
    for i,c in enumerate(C[3:]):
        y=560+i*92
        rrect(d,(574,y,834,y+60),14,c)
    return finish(img)

def cand_honeycomb():
    img=canvas();d=ImageDraw.Draw(img)
    for i,c in enumerate(C):
        a=-math.pi/2+i*2*math.pi/6
        cx=512+220*math.cos(a);cy=512+220*math.sin(a)
        poly(d,[(cx,cy-92),(cx+80,cy-46),(cx+80,cy+46),(cx,cy+92),(cx-80,cy+46),(cx-80,cy-46)],c)
    disc(d,(512,512),96,CREAM)
    disc(d,(512,512),36,HONEY)
    return finish(img)

def cand_honey_dipper():
    img=canvas();d=ImageDraw.Draw(img)
    rrect(d,(452,180,572,430),22,INK)
    for i in range(5):
        y=430+i*64
        rrect(d,(350-i*8,y,674+i*8,y+42),16,C[i])
    disc(d,(512,824),74,HONEY)
    return finish(img)

def cand_notebook_stack():
    img=canvas();d=ImageDraw.Draw(img)
    for i,c in enumerate(C):
        off=i*18
        x=230+off;y=200+off*0.7
        rrect(d,(x,y,x+540,y+600),22,c)
        rrect(d,(x+44,y+80,x+496,y+540),16,CREAM)
        for k in range(3):
            yy=y+160+k*130
            rrect(d,(x+76,yy,x+464,yy+28),10,C[(i+k+1)%len(C)])
    return finish(img)

def cand_bookmark():
    img=canvas();d=ImageDraw.Draw(img)
    rrect(d,(260,180,764,854),26,INK)
    for i,c in enumerate(C):
        x=300+i*84
        poly(d,[(x,300),(x+62,300),(x+62,790),(x+31,730),(x,790)],c)
    return finish(img)

CANDIDATES=[
 ("01","journal-spine",cand_journal_spine),("02","open-journal",cand_open_journal),
 ("03","honeycomb",cand_honeycomb),("04","honey-dipper",cand_honey_dipper),
 ("05","notebook-stack",cand_notebook_stack),("06","bookmark",cand_bookmark),
]

def centered(d,ctr,text,f,col):
    b=d.textbbox((0,0),text,font=f)
    d.text((ctr[0]-(b[2]-b[0])/2-b[0],ctr[1]-(b[3]-b[1])/2-b[1]),text,font=f,fill=col)

def sheet(icons,bg,ink,path):
    cw,ch=420,540;m,g,h=40,26,118
    sw=m*2+cw*3+g*2;sh=m+h+ch*2+g+m
    im=Image.new("RGBA",(sw,sh),bg);d=ImageDraw.Draw(im)
    ft=font("segoeuib.ttf",40);fn=font("segoeuib.ttf",30)
    fna=font("segoeui.ttf",26);fs=font("segoeui.ttf",20)
    centered(d,(sw/2,m+34),"HONEY & JOURNAL THEME",ft,ink)
    centered(d,(sw/2,m+82),"icon candidates",fs,ink)
    for i,(num,name,icon) in enumerate(icons):
        r,c=divmod(i,3);gx=m+c*(cw+g);gy=m+h+r*(ch+g)
        im.alpha_composite(icon.resize((260,260),Image.LANCZOS),(gx+(cw-260)//2,gy+30))
        centered(d,(gx+cw/2,gy+330),num,fn,ink)
        centered(d,(gx+cw/2,gy+372),name,fna,ink)
        centered(d,(gx+cw/2,gy+404),"1024 x 1024  PNG",fs,ink)
    save(im.convert("RGB"),path)

def strip(icons,path):
    sz,g,m=150,18,30
    sw=m*2+sz*len(icons)+g*(len(icons)-1);sh=m*2+sz+34
    im=Image.new("RGBA",(sw,sh),LIGHT_BG);d=ImageDraw.Draw(im)
    f=font("segoeuib.ttf",20)
    for i,(num,_n,icon) in enumerate(icons):
        x=m+i*(sz+g)
        im.alpha_composite(icon.resize((sz,sz),Image.LANCZOS),(x,m))
        centered(d,(x+sz/2,m+sz+16),num,f,LIGHT_INK)
    save(im.convert("RGB"),path)

def save(img,path):
    buf=io.BytesIO();img.save(buf,format="PNG")
    os.makedirs(os.path.dirname(path),exist_ok=True)
    with open(path,"wb") as fh: fh.write(buf.getvalue())

def main():
    os.makedirs(OUT,exist_ok=True)
    icons=[]
    for num,name,fn in CANDIDATES:
        icon=fn();box=icon.getbbox()
        if box is None: raise AssertionError(name+" empty")
        if box[0]<70 or box[1]<70 or box[2]>954 or box[3]>954:
            raise AssertionError(name+" out of safe area: "+str(box))
        save(icon,os.path.join(OUT,"%s-%s.png"%(num,name)))
        print("wrote",num,name,box)
        icons.append((num,name,icon))
    sheet(icons,LIGHT_BG,LIGHT_INK,os.path.join(OUT,"contact-light.png"))
    sheet(icons,DARK_BG,DARK_INK,os.path.join(OUT,"contact-dark.png"))
    strip(icons,os.path.join(OUT,"inline-strip.png"))
    print("wrote contact sheets")

if __name__=="__main__": main()
