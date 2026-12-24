from PIL import Image
im = Image.open(r"qa\r103.png").convert("RGB")
print(im.size)
im.crop((0, 500, im.width, 900)).save(r"qa\r103-crop.jpg", quality=92)
