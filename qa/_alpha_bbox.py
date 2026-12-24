from PIL import Image
import os, json
FF = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2'
files = [
 r'app\assets\plants\winter\猫尾柳\stage01.webp',
 r'app\assets\plants\winter\猫尾柳\stage04.webp',
 r'app\assets\plants\spring\樱花\stage01.webp',
 r'app\assets\plants\spring\樱花\stage03.webp',
 r'app\assets\plants\spring\樱花\stage04.webp',
]
for f in files:
    p = os.path.join(FF, f)
    im = Image.open(p).convert('RGBA')
    a = im.split()[-1]
    bb = a.getbbox()
    w,h = im.size
    print(f, im.size, 'bbox', bb, 'bottomgap', (h-bb[3]) if bb else None, 'heightratio', round((bb[3]-bb[1])/h,2) if bb else None, 'cx', round((bb[0]+bb[2])/2,1))
