from PIL import Image, ImageDraw, ImageFont
import numpy as np, json, os, re
root = r"C:\Users\user\Documents\myproject\font_conspect"
meta = json.load(open(os.path.join(root,"work","glyphs_meta.json"), encoding="utf-8"))
glyphs = meta["glyphs"]
font_path = r"C:\Windows\Fonts\segoeui.ttf"
try:
    font = ImageFont.truetype(font_path, 22)
    font_small = ImageFont.truetype(font_path, 16)
except Exception as e:
    font = ImageFont.load_default(); font_small = font
def make_sheet(items, name, cols=11, cell_w=150, cell_h=120):
    rows = (len(items)+cols-1)//cols
    sheet = Image.new("RGB", (cols*cell_w, rows*cell_h), "white")
    d = ImageDraw.Draw(sheet)
    for idx, g in enumerate(items):
        r, c = divmod(idx, cols)
        x0 = c*cell_w; y0 = r*cell_h
        d.rectangle([x0, y0, x0+cell_w-1, y0+cell_h-1], outline=(220,220,220))
        label = g["prompt"] + ((" #"+g["variant"]) if g.get("variant") else "")
        d.text((x0+6, y0+3), label, fill=(160,160,160), font=font_small)
        d.text((x0+cell_w-70, y0+3), g["id"].split("_")[0], fill=(200,200,200), font=font_small)
        if "crop_file" in g:
            crop = Image.open(os.path.join(root,"work","glyphs",g["crop_file"])).convert("L")
            # upscale to fit 0.9*(cell_w-8) x 0.75*(cell_h-26)
            maxw = int(cell_w*0.85); maxh = int(cell_h*0.68)
            s = min(maxw/crop.width, maxh/crop.height, 3.0)
            crop2 = crop.resize((max(1,int(crop.width*s)), max(1,int(crop.height*s))), Image.LANCZOS)
            sheet.paste(crop2, (x0+(cell_w-crop2.width)//2, y0+24+(maxh-crop2.height)//2))
    sheet.save(os.path.join(root,"out",name))
    print(name, sheet.size)
lower = [g for g in glyphs if g["block"]=="lower"]
upper = [g for g in glyphs if g["block"]=="upper"]
dp = [g for g in glyphs if g["block"]=="dp"]
links = [g for g in glyphs if g["block"]=="links"]
make_sheet(lower, "glyph_sheet_lower.png", cols=11, cell_w=150, cell_h=110)
make_sheet(upper, "glyph_sheet_upper.png", cols=11, cell_w=150, cell_h=120)
make_sheet(dp, "glyph_sheet_dp.png", cols=12, cell_w=140, cell_h=120)
make_sheet(links, "glyph_sheet_links.png", cols=8, cell_w=190, cell_h=120)
