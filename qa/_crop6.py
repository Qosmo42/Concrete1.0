from PIL import Image
im = Image.open(r"qa\r103.png").convert("RGB")
im.crop((200, 1240, 1400, 1520)).save(r"qa\r103-b.jpg", quality=94)
