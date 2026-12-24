from PIL import Image
im = Image.open(r"qa\r101-align.png").convert("RGB")
x0, y0 = 18, 2160
box = (x0, y0, x0+1780, y0+1033)
im.crop(box).resize((1040, 604), Image.LANCZOS).save(r"qa\r101-empty-crop.jpg", quality=92)
print("ok")
