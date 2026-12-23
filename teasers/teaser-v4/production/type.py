"""Use the locally bundled faces from SHRINCS Explained."""
from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
import subprocess,shutil
for family,code,kind in [('newsreader','NR','opsz-normal'),('newsreader','NI','opsz-italic'),('inter','IN','wght-normal')]:
    if not Path('work/'+code+'.ttf').exists():
        name=f'../node_modules/@fontsource-variable/{family}/files/{family}-latin-{kind}.woff2'
        shutil.copy(name,f'work/{code}.woff2')
        subprocess.run(['woff2_decompress',f'work/{code}.woff2'],check=True)
def face(name,size,weight,opsz=58):
    ft=ImageFont.truetype('work/'+name+'.ttf',size)
    ft.set_variation_by_axes([weight]+([opsz] if name!='IN' else []))
    return ft
atlas=Image.new('RGB',(2048,8192))
def label(i,runs,size,tracking=0):
    temp=Image.new('RGB',(4900,480))
    x=20
    d=ImageDraw.Draw(temp)
    for s,name,w,col in runs:
        f=face(name,size,w)
        if tracking==0:
            d.text((x,330),s,font=f,fill=col,anchor='ls')
            x+=f.getlength(s)
        else:
            for letter in s:
                d.text((x,330),letter,font=f,fill=col,anchor='ls')
                x+=f.getlength(letter)+tracking
    m=temp.crop(temp.getbbox())
    scale=min(1,1996/m.width,242/m.height)
    m=m.resize((round(m.width*scale),round(m.height*scale)),Image.Resampling.LANCZOS)
    atlas.paste(m,(1024-m.width//2,256*i+128-m.height//2))
    print(i,m.size)
a,b=(255,0,0),(0,255,0)
label(0,[('SHRINCS','NR',527,a)],235,-5)
label(1,[('Two ways to sign.','NI',494,b)],213,-5)
label(2,[('Stateless ','NI',496,b),('FORS','NR',506,a)],219,-4.2)
label(3,[('One leaf from each of ten trees.','IN',495,a)],106,-2.25)
label(4,[('FORS ','NR',502,a),('public key','NI',502,b)],216,-4.3)
label(5,[('Hash all ten roots in order.','IN',492,a)],106,-2.25)
label(6,[('5-layer ','NI',492,b),('hypertree','NR',486,a)],206,-4)
label(7,[('The bottom layer signs the FORS key.','IN',490,a)],105,-2.25)
label(8,[('Each upper layer signs the root below.','IN',490,a)],103,-2.25)
label(9,[('Stateful ','NI',498,b),('FXMSS','NR',505,a)],218,-4.2)
label(10,[('A one-time WOTS+C key per leaf.','IN',497,a)],106,-2.25)
label(11,[('WOTS+C','NR',499,a)],234,-4)
label(12,[('Stripes mark values in the signature.','IN',493,a)],103,-2.2)
label(13,[('32 ','NI',494,b),('hash chains','NR',494,a)],213,-4.1)
label(14,[('Hash from each stripe to the tip.','IN',497,a)],104,-2.1)
label(15,[('This leaf’s ','NR',501,a),('public key','NI',508,b)],217,-4.7)
label(16,[('Hash all 32 tips together, in order.','IN',497,a)],104,-2.2)
label(17,[('Public key','IN',555,a)],212,-6.2)
label(18,[('FORS key','IN',551,a)],202,-6)
label(19,[('Hash','IN',580,a)],231,-6.5)
label(20,[('Stateful','IN',580,a)],174,-4)
label(21,[('Stateless','IN',580,a)],174,-4)
label(22,[('FORS','NR',516,a)],228,-5)
label(23,[('Key','IN',560,a)],210,-6)
atlas.save('work/type.png')
num=Image.new('RGB',(2048,2048))
d=ImageDraw.Draw(num)
for shape in [[(3,26),(16,5),(29,26),(3,26)],[(9.5,15.5),(22.5,15.5),(16,26),(9.5,15.5)]]:
    points=[(1024+16*x,1024+16*y) for x,y in shape]
    d.line(points,fill=a,width=32)
    for x,y in points:
        d.ellipse((x-44,y-44,x+44,y+44),fill=a)
num.save('work/glyph.png')
