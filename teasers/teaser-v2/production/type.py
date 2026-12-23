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
atlas=Image.new('RGB',(2048,4096))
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
label(0,[('FORS','NR',480,a)],242,-6)
label(1,[('Ten roots form one key.','IN',455,a)],94,-1.7)
label(2,[('Hypertree','NR',465,a)],233,-6)
label(3,[('Five layers of XMSS trees.','IN',455,a)],94,-1.7)
label(4,[('Unbalanced ','NI',455,b),('FXMSS','NR',475,a)],211,-4)
label(5,[('Eight one-time keys.','IN',455,a)],94,-1.7)
label(6,[('One public key.','NR',455,a)],202,-4)
label(7,[('Two ways to sign.','NI',470,b)],202,-4)
label(8,[('SHRINCS','NR',500,a),(' Explained','NI',455,b)],199,-5)
label(9,[('A visual guide to a Bitcoin signature proposal.','IN',455,a)],91,-1.85)
label(10,[('Public key','IN',560,a)],197,-6)
label(11,[('Stateless','IN',495,a)],164,-3)
label(12,[('Stateful','IN',495,a)],164,-3)
label(13,[('FORS public key','IN',495,a)],182,-3)
label(14,[('48 bytes','IN',485,a)],159,-2)
label(15,[('ONE PUBLIC KEY','IN',535,a)],130,10)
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
