"""Prepare original type plates and the 4640-bit circular drum score."""
from PIL import Image,ImageFont,ImageDraw
from pathlib import Path
import base64, re, shutil, subprocess, math
for fam,code,kind in [('newsreader','NR','opsz-normal'),('newsreader','NI','opsz-italic'),('inter','IN','wght-normal')]:
    src=f'../node_modules/@fontsource-variable/{fam}/files/{fam}-latin-{kind}.woff2'
    if not Path('work/'+code+'.ttf').exists():
        shutil.copy(src,'work/'+code+'.woff2')
        subprocess.run(['woff2_decompress','work/'+code+'.woff2'],check=True)
data=Path('../src/demoSignatures.ts').read_text()
sig=base64.b64decode(re.search(r'stateful: '+chr(96)+'([^'+chr(96)+']+)',data)[1])
assert len(sig)==580 and sig[-1]==26
Path('work/input.bin').write_bytes(sig)
def font(name, size, w, opt=64):
    f=ImageFont.truetype('work/'+name+'.ttf',size)
    f.set_variation_by_axes([w]+([opt] if name!='IN' else []))
    return f
def run(c,s,parts,spacing=0):
    buf=Image.new('RGB',(4800,680))
    d=ImageDraw.Draw(buf)
    x=20
    for text,name,weight,color in parts:
        f=font(name,s,weight)
        if spacing:
            for letter in text:
                d.text((x,455),letter,font=f,anchor='ls',fill=color)
                x+=f.getlength(letter)+spacing
        else:
            d.text((x,455),text,font=f,anchor='ls',fill=color)
            x+=f.getlength(text)
    box=buf.getbbox()
    im=buf.crop(box)
    if im.width>2000 or im.height>244:
        k=min(2000/im.width,244/im.height)
        im=im.resize((round(im.width*k),round(im.height*k)),Image.Resampling.LANCZOS)
    canvas.paste(im,((2048-im.width)//2,256*c+128-im.height//2))
    print(c,im.size)
canvas=Image.new('RGB',(2048,2048))
a=(255,0,0)
b=(0,255,0)
run(0,244,[('Flip ', 'NR',440,a),('one bit.', 'NI',460,b)])
run(1,220,[('65 ', 'NI',485,b),('of ', 'NR',450,a),('128 bits', 'NI',475,b)])
run(2,165,[('change in the rebuilt root.', 'NR',440,a)])
run(3,170,[('SHRINCS','NR',485,a), (' Explained','NI',455,b)],-4)
run(4,103,[('An interactive guide to a proposed','IN',460,a)],-2)
run(5,103,[('Bitcoin signature scheme.','IN',460,a)],-2)
run(6,85,[('A 4,640-BIT SIGNATURE','IN',590,a)],13)
run(7,124,[('ROOT  /  128 BITS','IN',610,a)],14)
canvas.save('work/type.png')
glyph=Image.new("RGB",(2048,2048))
d=ImageDraw.Draw(glyph)
for i in range(10):
    x,y=i%4*512,i//4*512
    f=font('NR',510,480,46)
    # Full-height lining figures, aligned optically.
    f2=font("IN",395,490)
    for ft,col in [(f if i<2 else f2,a)]:
        box=d.textbbox((0,0),str(i),font=ft)
        d.text((x+256-(box[2]+box[0])/2,y+256-(box[3]+box[1])/2),str(i),font=ft,fill=col)
for i,t in enumerate(['4640','S3','128','ROOT','01','65']):
    x,y=(i+10)%4*512,(i+10)//4*512
    f=font('IN',134 if len(t)>=4 else 174,560)
    d.text((x+256,y+242),t,font=f,anchor='mm',fill=a)
# Micro-engraving of the same six-node mark as public/mark.svg.
x,y=1536,1024
for tris in [[(3,26),(16,5),(29,26),(3,26)],[(9.5,15.5),(22.5,15.5),(16,26),(9.5,15.5)]]:
    pts=[(x+xp*16,y+yp*16) for xp,yp in tris]
    d.line(pts,fill=(0,255,0),width=27)
    for px,py in pts:
        d.ellipse((px-39,py-39,px+39,py+39),fill=(0,255,0))
glyph.save('work/glyph.png')
