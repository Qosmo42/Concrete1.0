from PIL import Image
for n in ["flower-garden.png", "tree-garden.png"]:
    im = Image.open(r"app\assets\gardens\%s" % n)
    print(n, im.size, im.mode)
    im.convert("RGB").resize((900, int(900*im.height/im.width)), Image.LANCZOS).save(r"qa\_bg_%s.jpg" % n.replace(".png",""), quality=88)
