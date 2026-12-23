"""Create a small set of concept studies using the v2 shaders without modifying them."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import os,subprocess
os.chdir(Path(__file__).parent)
p=Path('../../teaser-v2/production')
tmp=Path('sketch')
tmp.mkdir(exist_ok=True)
def src(f): return (p/f).read_text()
t=src('main.mm').replace('#include "motion.h"', '#define scene oldScene\n#include "motion.h"\n#undef scene\n#include "../leaf.h"').replace('production/look.metal','sketch/look.metal').replace('@"work/', '@"../../teaser-v2/work/').replace('@"capture/','@"../../teaser-v2/capture/')
(tmp/'frame.mm').write_text(t)
shader=src('look.metal').replace('float3 side=normalize','if(o.z.x==4.) {p=o.x.xyz+ab*float3(t,t*t*(3.-2.*t),t*t*(3.-2.*t)); tangent=normalize(ab*float3(1.,6.*t*(1.-t),6.*t*(1.-t)));}\n        float3 side=normalize').replace('float fors=S(-.42,.02,t)*(1-S(3.54,4.0,t));','float fors=0.;').replace('float tree=S(4.88,5.55,t)*(1-S(8.78,9.18,t));','float tree=0.;').replace('float mask=max(max(fors,tree),max(unbal,together));','float mask=1.;')
(tmp/'look.metal').write_text(shader)
subprocess.run(['clang++','-I'+str(p),'-O2','-std=c++20','-fobjc-arc','-framework','Foundation','-framework','CoreGraphics','-framework','Metal','-framework','MetalKit','-framework','ImageIO',str(tmp/'frame.mm'),'-o',str(tmp/'ref')],check=True)
pix=720
frames=[0,64,96,128,166,202,226,245,273]
cap=Image.new('RGB',(1080,1080))
f=ImageFont.truetype('../../teaser-v2/work/NR.ttf',69)
f.set_variation_by_axes([490,58])
g=ImageFont.truetype('../../teaser-v2/work/IN.ttf',32)
g.set_variation_by_axes([510])
for k,n in enumerate(frames):
    rgba=subprocess.check_output([str(tmp/'ref'),str(pix),'10','60',str(n),'1'])
    shot=Image.frombytes('RGBA',(pix,pix),rgba).convert('RGB')
    d=ImageDraw.Draw(shot)
    d.text((360,595),'WOTS+C',font=f,fill='#0D211D',anchor='mm')
    d.text((360,646),'One-time key' if k==0 else '32 hash chains' if k<6 else '32 tips. One public key.',font=g,fill='#165E51',anchor='mm')
    cap.paste(shot.resize((360,360),Image.Resampling.LANCZOS),(k%3*360,k//3*360))
cap.save('leaf.jpg',quality=95)
