from PIL import Image
im = Image.open(r"qa\r101-align.png").convert("RGB")
im.resize((im.width//2, im.height//2), Image.LANCZOS).save(r"qa\r101-align-small.jpg", quality=88)
print(im.size)
