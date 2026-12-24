from PIL import Image
im = Image.open(r"qa\r102.png").convert("RGB")
print(im.size)
im.resize((im.width*2//3, im.height*2//3), Image.LANCZOS).save(r"qa\r102-small.jpg", quality=90)
