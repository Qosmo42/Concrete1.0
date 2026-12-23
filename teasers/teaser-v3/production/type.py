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
label(0,[('SHRINCS','NR',535,a)],229,-4.5)
label(1,[('Two ways to sign.','NI',498,b)],205,-4)
label(2,[('Stateful ','NI',496,b),('FXMSS','NR',489,a)],208,-4)
label(3,[('8 one-time WOTS+C keys','IN',513,a)],99,-2)
label(4,[('WOTS+C','NR',499,a)],221,-4)
label(5,[('32 hash chains','IN',520,a)],104,-2.3)
label(6,[('32 tips form leaf 3’s public key.','IN',516,a)],100,-2)
label(7,[('One public key.','NR',491,a)],201,-4.2)
label(8,[('SHRINCS','NR',490,a),(' Explained','NI',490,b)],198,-5)
label(9,[('Explore a Bitcoin signature proposal.','IN',473,a)],92,-2.05)
label(10,[('Public key','IN',545,a)],199,-6.8)
label(11,[('Stateless','IN',584,a)],167,-4)
label(12,[('Stateful','IN',584,a)],167,-4)
label(13,[('FORS key','IN',566,a)],204,-6)
label(14,[('Hash','IN',590,a)],226,-7)
label(15,[('Hypertree','NR',485,a)],229,-6)
label(16,[('5 XMSS layers','IN',526,a)],104,-2)
label(17,[('Stateless','NI',505,b)],230,-4)
label(18,[('10 FORS trees. One key.','IN',512,a)],99,-2.2)
label(19,[('FORS','NR',496,a)],225,-5)
label(20,[('Explore the signature scheme.','IN',506,a)],97,-2)
label(21,[('Stateful','NR',485,a)],228,-5)
label(22,[('WOTS+C public key','NR',492,a)],188,-4)
label(23,[('SHA-256','IN',580,a)],206,-5)
label(24,[('FORS public key','IN',545,a)],196,-5)
atlas.save('work/type.png')
num=Image.new('RGB',(2048,2048))
d=ImageDraw.Draw(num)
for i in range(10):
    f=face('IN',300,525)
    box=d.textbbox((0,0),str(i),font=f)
    d.text((i%4*512+256-(box[2]+box[0])/2,i//4*512+256-(box[3]+box[1])/2),str(i),font=f,fill=a)
for shape in [[(3,26),(16,5),(29,26),(3,26)],[(9.5,15.5),(22.5,15.5),(16,26),(9.5,15.5)]]:
    points=[(1024+16*x,1024+16*y) for x,y in shape]
    d.line(points,fill=a,width=32)
    for x,y in points:
        d.ellipse((x-44,y-44,x+44,y+44),fill=a)
num.save('work/glyph.png')
