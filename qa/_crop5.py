from PIL import Image
im = Image.open(r"qa\r103.png").convert("RGB")
print(im.size)
im.crop((0, 16, im.width, 16+520)).save(r"qa\r103-a.jpg", quality=92)
im.crop((0, 620, im.width, 1140)).save(r"qa\r103-b.jpg", quality=92)
