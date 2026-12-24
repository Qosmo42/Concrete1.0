import sys
from PIL import Image
qa = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa"
p = Image.open(qa + r"\r100-focus-2-picker.png")
print("size", p.size)
w,h = p.size
# picker box roughly right-top
box = (int(w*0.74), int(h*0.05), w-10, int(h*0.40))
crop = p.crop(box)
crop = crop.resize((crop.width*2, crop.height*2), Image.LANCZOS)
crop.save(qa + r"\r100-crop-picker.png")
print("picker crop", crop.size)
# plant base
box2 = (int(w*0.40), int(h*0.52), int(w*0.62), int(h*0.80))
c2 = p.crop(box2)
c2 = c2.resize((c2.width*2, c2.height*2), Image.LANCZOS)
c2.save(qa + r"\r100-crop-plant.png")
print("plant crop", c2.size)
