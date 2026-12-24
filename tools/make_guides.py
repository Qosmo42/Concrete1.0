"""Draws the two ILLUSTRATED guide pictures (hands-off warning, Claude Desktop restart): src/wmcp/assets/guide_7_*.png, guide_8_*.png.
The Nod pictures (1-6) are real annotated screenshots made by tools/make_nod_guides.py. Illustrations say so on the picture."""
import os
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), "..", "src", "wmcp", "assets")
W, H = 640, 360
BG, PANEL, LINE, FG, DIM, ACC, WARN = "#0c0c0e", "#16171b", "#2a2c32", "#d6d9de", "#8a8e97", "#4aa3f0", "#f0b24a"


def font(size, bold=False):
    for n in ("segoeuib.ttf" if bold else "segoeui.ttf", "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(n, size)
        except OSError:
            pass
    return ImageFont.load_default()


def base(title):
    im = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(im)
    d.text((24, 16), title, font=font(17, True), fill=FG)
    d.text((W - 24, H - 20), "illustration, not a real screenshot", font=font(10), fill=DIM, anchor="rs")
    return im, d


def callout(d, xy, text, to, color=ACC):
    x, y = xy
    f = font(12, True)
    w = d.textlength(text, font=f) + 20
    d.rounded_rectangle((x, y, x + w, y + 28), 8, fill=color)
    d.text((x + 10, y + 14), text, font=f, fill="#0c0c0e", anchor="lm")
    d.line((x + w / 2, y + 28, to[0], to[1]), fill=color, width=3)
    tx, ty = to
    d.polygon([(tx, ty), (tx - 7, ty - 11), (tx + 7, ty - 11)], fill=color)


def window(d, box, title):
    d.rounded_rectangle(box, 10, fill=PANEL, outline=LINE)
    d.text((box[0] + 14, box[1] + 10), title, font=font(11), fill=DIM)


def g3():
    im, d = base("7 · After you click Allow in Nod: hands off the mouse")
    window(d, (24, 56, W - 24, H - 40), "Nod · approval")
    d.rounded_rectangle((60, 96, 330, 200), 8, fill="#101114", outline=LINE)
    d.text((76, 112), "Nod wants to click “Save”", font=font(13, True), fill=FG)
    d.rounded_rectangle((76, 150, 160, 184), 6, fill=ACC)
    d.text((118, 167), "Allow", font=font(13, True), fill="#0c0c0e", anchor="mm")
    d.polygon([(150, 168), (150, 196), (158, 189), (166, 203), (172, 200), (164, 187), (175, 187)], fill=FG, outline="#000")
    d.ellipse((400, 100, 540, 240), outline=WARN, width=8)
    d.text((470, 170), "10 s", font=font(34, True), fill=WARN, anchor="mm")
    d.text((350, 262), "Windows-MCP pauses for about 10 seconds\nwhenever the mouse moves, so Nod's clicks\nfail (USER_CONTROL). Let go and wait.", font=font(12), fill=FG)
    im.save(os.path.join(OUT, "guide_7_hands_off.png"))


def g4():
    im, d = base("Claude Desktop: restart it once")
    window(d, (24, 56, W - 24, H - 40), "Claude")
    d.text((50, 96), "1.  Fully quit Claude (tray icon → Quit), then open it again.", font=font(13), fill=FG)
    d.text((50, 130), "2.  Open Settings → Developer.", font=font(13), fill=FG)
    d.text((50, 164), "3.  “windows-mcp” should be listed as running.", font=font(13), fill=FG)
    d.rounded_rectangle((50, 206, 420, 246), 8, fill="#101114", outline=ACC)
    d.ellipse((64, 220, 76, 232), fill="#5fd38d")
    d.text((88, 226), "windows-mcp   running", font=font(13, True), fill=FG, anchor="lm")
    d.text((50, 268), "Claude asks permission before it uses each tool.", font=font(12), fill=DIM)
    im.save(os.path.join(OUT, "guide_8_claude.png"))


if __name__ == "__main__":
    for f in (g3, g4):
        f()
    print("ok")
