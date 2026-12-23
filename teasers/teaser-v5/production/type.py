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
label(0,[('SHRINCS ','IN',660,a),('Explained','IN',461,a)],170,-4.5)
label(1,[('Two ways to sign.','NI',486,b)],212,-5.1)
label(2,[('Stateless ','NI',481,b),('FORS','NR',500,a)],207,-4.3)
label(3,[('Hash ten roots into one key.','IN',502,a)],113,-2)
label(4,[('Each tree contributes one root.','IN',510,a)],111,-2)
label(5,[('The bottom layer signs the FORS key.','IN',509,a)],108,-2)
label(6,[('Hypertree','NR',510,a)],223,-4)
label(7,[('The base signs','IN',507,a)],119,-2.45)
label(8,[('the FORS key.','IN',507,a)],119,-2.45)
label(9,[('Each upper layer','IN',507,a)],119,-2.45)
label(10,[('3','IN',580,a)],208,-4)
label(11,[('WOTS+C','NR',498,a)],222,-5)
label(12,[('Stripes mark values in the signature.','IN',505,a)],107,-2.2)
label(13,[('signs the root','IN',507,a)],119,-2.45)
label(14,[('below it.','IN',507,a)],119,-2.45)
label(15,[('This leaf’s ','NR',494,a),('public key','NI',501,b)],211,-4.6)
label(16,[('Hash all 32 tips together, in order.','IN',500,a)],109,-2.4)
label(17,[('Public key','IN',558,a)],212,-6.2)
label(18,[('Key','IN',556,a)],202,-5)
label(19,[('Hash','IN',580,a)],231,-6.5)
label(20,[('One-time keys','NR',502,a)],217,-5.0)
label(21,[('One key. ','NR',502,a),('Two paths.','NI',500,b)],214,-5.0)
label(22,[('Follow a signature.','NI',510,b)],205,-5)
label(23,[('Ten trees. ','NR',499,a),('One key.','NI',498,b)],207,-5)
label(24,[('SHRINCS ','NR',527,a),('Explained','NI',501,b)],222,-5)
label(25,[('The bottom layer signs the FORS key.','IN',490,a)],105,-2.4)
label(26,[('Hash all 32 tips to get this leaf’s key.','IN',510,a)],106,-2.45)
label(27,[('Stateful ','NI',481,b),('FXMSS','NR',500,a)],207,-4.3)
label(28,[('FORS','NR',507,a)],228,-4.5)
label(29,[('Ten roots, hashed into one key.','IN',500,a)],111,-2.45)
label(30,[('A one-time WOTS+C key per leaf.','IN',501,a)],108,-2.1)
label(31,[('Hash the 32 tips into this leaf’s key.','IN',498,a)],107,-2.2)
# The wordmark uses the same proportions as the navigation. Reproduce
# the two triangles and all six vertices from public/mark.svg.
word=atlas.crop((0,0,2048,256))
word=word.crop(word.getbbox())
atlas.paste((0,0,0),(0,0,2048,256))
ox=1024-(word.width+237)//2
atlas.paste(word,(ox+237,128-word.height//2))
d=ImageDraw.Draw(atlas)
for points,radius in [([(3,26),(16,5),(29,26)],3),([(9.5,15.5),(22.5,15.5),(16,26)],2.5)]:
    pts=[(round(ox+x*5.87),round(128+(y-15.5)*5.87)) for x,y in points]
    d.line(pts+pts[:1],fill=b,width=13,joint='curve')
    r=round(radius*5.87)
    for x,y in pts:d.ellipse((x-r,y-r,x+r,y+r),fill=b)
atlas.save('work/type.png')
# Separate atlas for the physical keycap legends.
num=Image.new('RGB',(2048,2048))
d=ImageDraw.Draw(num)
names=['esc']+['F'+str(i+1) for i in range(12)]+['◎']
names+=list('`1234567890-=')+['delete','tab']+list('QWERTYUIOP[]\\')+['caps']+list("ASDFGHJKL;'")+['return','shift']+list("ZXCVBNM,./")+['shift','fn','control','option','command','','command','option','‹','›','^','v']
def legend(i,v):
    x,y=128+(i%8)*256,102+(i//8)*202
    if i==13:
        d.arc((x-36,y-36,x+36,y+36),301,599,fill=a,width=7)
        d.line((x,y-43,x,y-6),fill=a,width=8)
        return
    if i>=74:
        side=[(-1,0),(1,0),(0,-1),(0,1)][i-74]
        dx,dy=side
        p=lambda a,b:(x+dx*a-dy*b,y+dy*a+dx*b)
        d.line([p(-12,-22),p(11,0),p(-12,22)],fill=a,width=7,joint='curve')
        return
    size=52 if len(v)>2 else (62 if len(v)==2 else 79)
    font=face('IN',size,500)
    if font.getlength(v)>202: font=face('IN',int(size*202/font.getlength(v)),500)
    d.text((x,y),v,font=font,fill=a,anchor='mm')
for i,v in enumerate(names):legend(i,v)
num.save('work/glyph.png')
