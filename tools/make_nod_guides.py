"""Builds the three Nod guide pictures from REAL Nod screenshots (annotated and cropped).
Usage: python tools/make_nod_guides.py <apps.png> <dialog_empty.png> <dropdown.png> <dialog_filled.png> <token_dialog.png> <connected.png> <chat.png>
The original screenshots are not committed (the Apps page shows the author's chat names); the sidebar chats are blurred here."""
import os, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = os.path.join(os.path.dirname(__file__), "..", "src", "wmcp", "assets")
W, H = 648, 420
BG, FG, DIM, AMB = "#0c0c0e", "#d6d9de", "#8a8e97", "#f0b24a"


def font(size, bold=False):
    for n in ("segoeuib.ttf" if bold else "segoeui.ttf", "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(n, size)
        except OSError:
            pass
    return ImageFont.load_default()


def marker(d, xy, n, r=12):
    x, y = xy
    d.ellipse((x - r, y - r, x + r, y + r), fill=AMB, outline="#0c0c0e", width=2)
    d.text((x, y), str(n), font=font(15, True), fill="#0c0c0e", anchor="mm")


def compose(shot, crop, scale, marks, title, lines, name, box=None, note=None):
    """shot: PIL image; crop: box in shot pixels; marks: [(n, x, y)] in shot pixels; lines: right-hand text."""
    im = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(im)
    d.text((20, 12), title, font=font(16, True), fill=FG)
    c = shot.crop(crop).convert("RGB")
    c = c.resize((int(c.width * scale), int(c.height * scale)), Image.LANCZOS)
    im.paste(c, (14, 44))
    d = ImageDraw.Draw(im)
    d.rectangle((13, 43, 14 + c.width, 44 + c.height), outline="#2a2c32")
    for n, x, y in marks:
        marker(d, (14 + (x - crop[0]) * scale, 44 + (y - crop[1]) * scale), n)
    if box:  # highlight rectangle in shot pixels
        x0, y0, x1, y1 = box
        d.rounded_rectangle((14 + (x0 - crop[0]) * scale, 44 + (y0 - crop[1]) * scale,
                             14 + (x1 - crop[0]) * scale, 44 + (y1 - crop[1]) * scale), 8, outline=AMB, width=3)
    x0 = 14 + c.width + 14
    y = 60
    for n, text in lines:
        marker(d, (x0 + 13, y + 13), n)
        d.multiline_text((x0 + 34, y + 2), text, font=font(12), fill=FG, spacing=3)
        y += 22 + 17 * (text.count("\n") + 1) + 14
    if note:
        ny = 44 + c.height + 18
        d.rounded_rectangle((14, ny, W - 14, ny + 20 + 17 * (note.count("\n") + 1)), 8, fill="#16171b", outline=AMB)
        d.multiline_text((26, ny + 10), note, font=font(12), fill=FG, spacing=3)
    im.save(os.path.join(OUT, name))


def blur_sidebar(im):
    im = im.convert("RGB")
    im.paste(im.crop((0, 50, 260, 200)).filter(ImageFilter.GaussianBlur(14)), (0, 50))  # hide chat names
    return im


def main(apps, empty, drop, filled, tokdlg, connected, chat):
    apps, empty, drop, filled, tokdlg, connected, chat = (Image.open(p) for p in (apps, empty, drop, filled, tokdlg, connected, chat))
    apps, connected = blur_sidebar(apps), blur_sidebar(connected)
    compose(apps, (0, 0, 1334, 1080), 0.34, [(1, 210, 970), (2, 1100, 106)],
            "1 · In Nod: Apps → Connect MCP",
            [(1, "Click “Apps”\nin the left menu"), (2, "Click\n“Connect MCP”\n(top right)")],
            "guide_1_open.png")
    compose(filled, (417, 341, 917, 787), 0.72, [(1, 900, 494), (2, 900, 583), (3, 900, 672)],
            "2 · Fill in the form",
            [(1, "Name:\nWindows MCP"), (2, "Server URL: paste\nhttp://localhost:8000/mcp/\n(Copy button below)"),
             (3, "Authentication:\nchoose “Access token”")],
            "guide_2_paste.png", box=(442, 561, 892, 605))
    compose(drop, (417, 341, 917, 830), 0.62, [(1, 900, 672), (2, 900, 761)],
            "3 · Pick “Access token”, paste the token",
            [(1, "Open the\nAuthentication list"), (2, "Choose “Access token”.\nA token box appears:\npaste the token\n(Copy button below),\nthen click Continue")],
            "guide_3_token.png", box=(449, 743, 885, 779))
    compose(tokdlg, (417, 310, 917, 817), 0.72, [(1, 900, 702), (2, 905, 770)],
            "4 · Paste the token and connect",
            [(1, "Paste the token\n(Copy token button\nbelow). The name is\nalready filled in."), (2, "Click\n“Connect account”")],
            "guide_4_connect.png", box=(443, 682, 892, 724))
    compose(connected, (300, 150, 1290, 520), 0.62, [(1, 520, 180), (2, 1010, 462)],
            "5 · Connected",
            [],
            "guide_5_connected.png",
            note="1  “Windows MCP connected.” Click “Open chat”.\n2  It now also shows under “Connected”.")
    compose(chat, (260, 0, 1202, 300), 0.65, [(1, 1150, 207)],
            "6 · Try it with a first message",
            [],
            "guide_6_prompt.png",
            note="1  Write for example: “Using Windows MCP open File Maker PRO”.\n\n"
                 "You do NOT need Nod's own setting Settings > Computer use for this route:\n"
                 "in our test the agent controlled the PC only through Windows-MCP (this server).")


if __name__ == "__main__":
    main(*sys.argv[1:8])
