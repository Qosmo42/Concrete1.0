from PIL import Image
im = Image.open(r"qa\r102.png").convert("RGB")
im.crop((540, 690, 1609, 950)).resize((1600, 390), Image.LANCZOS).save(r"qa\r102-garden-crop.jpg", quality=92)
