"""Generate original illustrative demo photos, not benchmark or model samples.
Run from the repository root: python scripts/generate_demo.py
Requires Pillow. This is the only photo writer in the application repository.
"""
import hashlib
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "client" / "public" / "demo"
OUT.mkdir(parents=True, exist_ok=True)
INK = "#183D31"
PAPER = "#E8E4D9"

def font(size):
    for path in ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf"]:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            pass
    return ImageFont.load_default()

def base(colour):
    image = Image.new("RGB", (960, 960), colour)
    draw = ImageDraw.Draw(image)
    for y in range(960):
        ratio = y / 960
        shade = int(245 - ratio * 25)
        draw.line((0, y, 960, y), fill=(shade, shade - 4, shade - 10))
    for x in range(0, 960, 64):
        draw.line((x, 0, x, 960), fill="#DED9CC", width=1)
    for y in range(0, 960, 64):
        draw.line((0, y, 960, y), fill="#DED9CC", width=1)
    draw.ellipse((100, 470, 860, 930), fill="#C9C5B7")
    draw.text((54, 46), "ORIGINAL DEMO PHOTO", font=font(24), fill=INK)
    draw.text((54, 855), "Illustrative object · not a benchmark sample", font=font(22), fill=INK)
    return image

def cardboard(soiled=False):
    image = base("#D6D3C8")
    d = ImageDraw.Draw(image)
    d.rounded_rectangle((200, 255, 780, 760), 26, fill="#A2764B", outline="#71532F", width=9)
    d.polygon([(200, 365), (490, 225), (780, 365)], fill="#BF9666", outline="#71532F", width=8)
    d.rectangle((480, 350, 505, 760), fill="#87613B")
    d.line((210, 378, 780, 378), fill="#71532F", width=6)
    d.line((250, 442, 710, 442), fill="#C8A77E", width=3)
    if soiled:
        d.ellipse((328, 512, 640, 703), fill="#E9BB52", outline="#A46B25", width=5)
        for x, y in [(405, 545), (504, 545), (590, 604), (423, 630)]:
            d.ellipse((x - 34, y - 27, x + 34, y + 27), fill="#B74833")
        d.text((332, 470), "PIZZA", font=font(42), fill="#543C26")
    else:
        d.polygon([(335, 400), (610, 400), (550, 760), (395, 760)], fill="#C2A27C")
    return image

def carton():
    image = base("#D1D9CF")
    d = ImageDraw.Draw(image)
    d.rounded_rectangle((290, 225, 695, 755), 42, fill="#FAFAF4", outline="#708078", width=7)
    d.polygon([(290, 300), (492, 230), (695, 300), (675, 345), (307, 345)], fill="#D6E2DD", outline="#708078", width=6)
    d.rectangle((492, 235, 506, 280), fill="#167F79")
    d.rounded_rectangle((514, 236, 572, 262), 12, fill="#168C82")
    d.rectangle((325, 465, 660, 535), fill="#1F6F4A")
    d.text((362, 476), "ILLUSTRATIVE", font=font(32), fill="white")
    d.text((325, 588), "BEVERAGE", font=font(40), fill=INK)
    d.text((325, 637), "CARTON", font=font(40), fill=INK)
    return image

def bottle():
    image = base("#D6E0DA")
    d = ImageDraw.Draw(image)
    d.polygon([(390, 300), (390, 225), (580, 225), (580, 300), (605, 340), (605, 730), (365, 730), (365, 340)], fill="#B7D9E0", outline="#4D8591", width=8)
    d.rounded_rectangle((376, 190, 594, 250), 14, fill="#167F79", outline="#176057", width=6)
    for x in range(385, 596, 42):
        d.line((x, 199, x, 243), fill="#2B988C", width=4)
    d.rectangle((383, 410, 587, 651), fill="#EDF5EE")
    d.text((413, 437), "PLASTIC", font=font(36), fill=INK)
    d.text((420, 510), "BOTTLE", font=font(36), fill=INK)
    d.line((420, 590, 555, 590), fill="#93BAB5", width=4)
    return image

def tub():
    image = base("#DDD8C8")
    d = ImageDraw.Draw(image)
    d.polygon([(235, 370), (725, 370), (665, 732), (295, 732)], fill="#E5E7E5", outline="#78807B", width=8)
    d.rounded_rectangle((205, 310, 755, 390), 27, fill="#B4C1BA", outline="#78807B", width=7)
    d.rectangle((245, 490, 715, 686), fill="#FFFFFF")
    d.ellipse((260, 528, 330, 598), fill="#E5D9B5")
    d.text((350, 525), "YOGURT", font=font(46), fill=INK)
    d.text((350, 584), "DAIRY TUB", font=font(29), fill=INK)
    return image

def battery():
    image = base("#D9D4C6")
    d = ImageDraw.Draw(image)
    d.rounded_rectangle((175, 345, 785, 665), 43, fill="#263E38", outline="#172923", width=8)
    d.rounded_rectangle((242, 345, 646, 665), 40, fill="#D4B255", outline="#9B7A29", width=6)
    d.rounded_rectangle((648, 398, 740, 609), 20, fill="#B9AE91", outline="#8B816A", width=5)
    d.text((273, 456), "AA", font=font(100), fill=INK)
    d.text((293, 563), "+", font=font(54), fill=INK)
    d.text((300, 755), "Small household battery", font=font(32), fill=INK)
    return image

def ambiguous():
    image = base("#D1CEC2")
    d = ImageDraw.Draw(image)
    d.rounded_rectangle((275, 420, 685, 710), 45, fill="#9E9B89", outline="#79786D", width=5)
    d.ellipse((380, 490, 565, 610), fill="#AFAE9C")
    image = image.filter(ImageFilter.GaussianBlur(14))
    d = ImageDraw.Draw(image)
    d.rounded_rectangle((155, 208, 805, 310), 12, fill="#F4F1E8", outline="#C4BFAE", width=2)
    d.text((180, 226), "AMBIGUOUS DEMO PHOTO", font=font(31), fill=INK)
    d.text((180, 268), "Use the example or choose the item manually.", font=font(23), fill=INK)
    return image

examples = [
    ("pizza", cardboard(True), "cardboard", 0.85, {"soiled": True}),
    ("carton", carton(), "carton_composite", 0.87, {"has_cap_or_lid": True}),
    ("bottle", bottle(), "plastic_bottle", 0.86, {"has_cap_or_lid": True}),
    ("yogurt", tub(), "plastic_container", 0.83, {"soiled": True}),
    ("battery", battery(), "battery", 0.88, {}),
    ("ambiguous", ambiguous(), None, 0.27, {}),
]
manifest = {}
for name, image, item, probability, attrs in examples:
    path = OUT / f"{name}.jpg"
    image.save(path, quality=90, optimize=True, progressive=False, subsampling=0)
    manifest[hashlib.sha256(path.read_bytes()).hexdigest()] = {
        "id": name, "path": f"/demo/{name}.jpg", "item": item,
        "prob": probability, "attributes": attrs, "illustrative": True,
    }
(ROOT / "server" / "demo-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
print(f"Generated {len(examples)} original demo photos and hashes.")
