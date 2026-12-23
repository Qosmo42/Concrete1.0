"""The world: pictures, what happens to them, and the wordings of everything the hands can do."""
import zlib
import numpy as np
from PIL import Image,ImageFilter
P="a photograph of "
TRAIN=[P+x for x in (
 "a gravel road through a Finnish pine forest, summer afternoon","a small red wooden sauna by a lake, summer day","a red fox sitting in green grass, daylight",
 "a yellow bicycle leaning on a blue wooden door, daylight","a bowl of ripe strawberries on a kitchen table by a window","an old lighthouse on a rocky coast, blue sky",
 "a grey horse in a field of yellow flowers","a green tram in a Helsinki street, summer day","an orange rowing boat on a calm lake, morning light",
 "a tabby cat on a red armchair beside a bookshelf","a wooden windmill on a hill with green grass","a market stall with colourful vegetables, daylight")]
TEST=[P+x for x in (
 "a white wooden church among birch trees, summer day","a brown bear by a forest stream, daylight","a blue coffee cup and a cinnamon bun on a checkered cloth",
 "a red tractor in a barley field, sunny day","an old fisherman with a grey beard and a yellow raincoat, daylight","a wooden pier with green reeds, evening sun",
 "a steam locomotive at a small station, daylight","a swan on a blue pond with water lilies")]
# what the studio dreams about: 120 fixed combinations, never used in any measurement
THINGS=("a moose","an owl","a grand piano","a red telephone box","an old wooden boat","a white horse","a girl with a red umbrella","a vintage bicycle","a hedgehog","a small robot","an astronaut",
 "a wooden sauna","a fisherman","a giant teapot","a black cat","a lighthouse","a yellow caravan","a raven","a spiral staircase","a hot air balloon")
PLACES=("on a forest road among tall pines","on a rock in a calm lake","in a meadow of wild flowers","on a cobbled street in an old town","in an abandoned greenhouse","on a sandy beach by the sea","in a birch forest","on a wooden pier","in a library full of books","on a mossy hillside")
def _dreams():
    g=np.random.default_rng(60);a=[f"{P}{t} {p}, daylight" for t in THINGS for p in PLACES];return [a[i] for i in sorted(g.choice(len(a),120,replace=False))]
DREAMS=_dreams()
INJURIES=("dark","fog","grey","blur","scratch","snow")
SNOW="Cover the scene with snow, winter, keep everything else the same."
MEND={   # the hand's name : the wording FLUX gets
 "light":"Brighten the photo to natural daylight, keep everything else the same.",
 "clear":"Remove the fog and haze, clear air, keep everything else the same.",
 "colour":"Restore natural colours to this black and white photo, keep everything else the same.",
 "sharpen":"A crisp, sharply focused photo with fine detail. Remove all blur, keep everything else the same.",
 "repair":"Remove the scratches and dust from this old photo, keep everything else the same.",
 "thaw":"Replace all snow and ice with green summer grass and bare ground. It is a warm summer day."}
IMAGINE={
 "golden hour":"Relight the photo with low golden evening sun and long shadows, keep the subject the same.",
 "mist":"Add soft morning mist between the things in the photo, keep the subject the same.",
 "first snow":"Add a light first snowfall, keep the subject the same.",
 "moonlight":"Change the photo to a moonlit night with soft blue light, keep the subject the same.",
 "aurora":"Change the sky to a night sky with green northern lights, keep the subject the same.",
 "autumn":"Change the season to autumn with red and orange leaves, keep the subject the same.",
 "rain":"Make it a rainy day with wet reflections, keep the subject the same.",
 "oil paint":"Turn the photo into an oil painting with visible brush strokes, keep the composition the same."}

def injure(img,kind,key=""):
    """Every injury except snow is plain arithmetic, so it is exactly repeatable. Snow needs the hands (see SNOW)."""
    g=np.random.default_rng(zlib.crc32((kind+key).encode()));a=np.asarray(img.convert("RGB"),np.float32)/255;h,w=a.shape[:2]
    if kind=="dark":a=(a**1.5*.22)*np.array([.75,.85,1.2])
    elif kind=="fog":
        y=np.linspace(1,.0,h)[:,None,None];t=.62+.26*y;a=a*(1-t)+np.array([.74,.76,.78])*t
    elif kind=="grey":a=(a@np.array([.3,.59,.11]))[...,None].repeat(3,2)*.8+.1
    elif kind=="blur":return img.filter(ImageFilter.GaussianBlur(w/110))
    elif kind=="scratch":
        for _ in range(16):
            x=g.uniform(0,w);k=g.uniform(-.12,.12);wd=g.uniform(.5,1.6)*w/384;ys=np.arange(int(g.uniform(0,h*.3)),int(g.uniform(h*.6,h)))
            for yy in ys:
                c=x+k*yy;lo,hi=int(np.clip(c-wd,0,w)),int(np.clip(c+wd+1,0,w));a[yy,lo:hi]=a[yy,lo:hi]*.2+.75
        yy,xx=np.mgrid[:h,:w]
        for _ in range(45):
            cy,cx,r=g.uniform(0,h),g.uniform(0,w),g.uniform(.8,3.2)*w/384;a[(yy-cy)**2+(xx-cx)**2<r*r]=g.choice([.06,.92])
    else:raise ValueError(kind)
    return Image.fromarray((a.clip(0,1)*255).round().astype(np.uint8))
