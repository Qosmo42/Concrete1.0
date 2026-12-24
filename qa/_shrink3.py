from PIL import Image
im = Image.open(r"qa\r103.png").convert("RGB")
im.resize((im.width*3//5, im.height*3//5), Image.LANCZOS).save(r"qa\r103-small.jpg", quality=88)
print(im.size)
