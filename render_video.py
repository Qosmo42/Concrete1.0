#!/usr/bin/env python3
"""Galáxia em Código: gera um vídeo MP4 em que um código JavaScript é
digitado e, a cada trecho, uma galáxia em espiral ganha vida ao lado.

Uso:
    python render_video.py                       # vídeo simples
    python render_video.py --desktop minha.png   # com introdução simulada
    python render_video.py --fps 24 --out saida.mp4

Requisitos: Python 3.9+, numpy, pillow e o ffmpeg instalado no sistema.
"""
import argparse
import colorsys
import math
import re
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H = 1280, 720

# ---------------------------------------------------------------- cores
BG = (7, 8, 16)
PANEL = (13, 16, 32)
LINE = (30, 36, 64)
INK = (232, 230, 242)
DIM = (125, 130, 168)
SYNTAX = dict(cm=(93, 101, 145), st=(255, 212, 121), kw=(255, 122, 182),
              nu=(127, 227, 196), fn=(143, 180, 255))

# --------------------------------------------------------------- fontes
MONO = ["DejaVuSansMono.ttf", "consola.ttf", "Menlo.ttc", "LiberationMono-Regular.ttf"]
SANS = ["DejaVuSans.ttf", "segoeui.ttf", "Arial.ttf", "LiberationSans-Regular.ttf"]
SANS_BOLD = ["DejaVuSans-Bold.ttf", "segoeuib.ttf", "arialbd.ttf", "LiberationSans-Bold.ttf"]
SERIF = ["DejaVuSerif-Italic.ttf", "georgiai.ttf", "timesi.ttf", "LiberationSerif-Italic.ttf"]


def font(names, size):
    """Procura a primeira fonte disponível no sistema."""
    for name in names:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


F_CODE = font(MONO, 16)
F_SMALL = font(MONO, 14)
F_TITLE = font(SERIF, 58)

# ------------------------------------------------------------- conteúdo
STAGES = [
    ["// o céu", "const estrelas = [];", "for (let i = 0; i < 220; i++) {",
     "  estrelas.push({ x: random(), y: random() });", "}"],
    ["// uma galáxia em espiral", "for (let i = 0; i < 1600; i++) {",
     "  const braco = i % 3;", "  const r = random() ** 0.7 * raio;",
     "  const ang = braco * 2.094 + r * 0.011;", "  galaxia.push({ r, ang });", "}"],
    ["// luz e rotação", 'ctx.globalCompositeOperation = "lighter";',
     "function frame(t) {", "  rotacao = t * 0.00012;",
     "  desenhar(galaxia, rotacao);", "}"],
    ["// um planeta em órbita", "const planeta = { orbita: 0.62, vel: 0.0009 };",
     "planeta.x = cos(t * planeta.vel) * orbita;", "requestAnimationFrame(frame);"],
]
LABELS = ["estrelas criadas", "galáxia gerada", "brilho ativado", "planeta em órbita"]
INTRO_MS, TYPE_SPEED, GAP_MS, OUTRO_MS = 2200, 38, 900, 4500

TOKEN_RE = re.compile(
    r'(//.*)|("[^"]*")|\b(const|let|for|function|return)\b|\b(\d+\.?\d*)\b|\b([a-zA-Z_]\w*)(?=\()')


def tokens(line):
    """Divide uma linha em pedaços (texto, cor) para o realce de sintaxe."""
    out, last = [], 0
    for m in TOKEN_RE.finditer(line):
        if m.start() > last:
            out.append((line[last:m.start()], INK))
        kind = ("cm" if m.group(1) else "st" if m.group(2) else "kw" if m.group(3)
                else "nu" if m.group(4) else "fn")
        out.append((m.group(0), SYNTAX[kind]))
        last = m.end()
    if last < len(line):
        out.append((line[last:], INK))
    return out


def smooth(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)


def title_image(text):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    lines = text.split("\n")
    y = H / 2 - len(lines) * 40
    for line in lines:
        d.text(((W - d.textlength(line, font=F_TITLE)) / 2, y), line, font=F_TITLE, fill=INK)
        y += 80
    return img


# ------------------------------------------------------------ linha do tempo
class Timeline:
    def __init__(self):
        self.flat = ["\n".join(s) for s in STAGES]
        self.type_ms = [len(t) / TYPE_SPEED * 1000 for t in self.flat]
        self.dur = [m + GAP_MS for m in self.type_ms]
        self.total = INTRO_MS + sum(self.dur) + OUTRO_MS
        self.appear = [INTRO_MS + sum(self.dur[:i]) + self.type_ms[i] for i in range(4)]

    def at(self, ms):
        """Retorna (etapas concluídas, texto digitado até agora)."""
        e, text, done = ms - INTRO_MS, "", 0
        if e < 0:
            return 0, ""
        for i in range(len(STAGES)):
            sep = "\n\n" if text else ""
            if e < self.type_ms[i]:
                return done, text + sep + self.flat[i][: int(e / 1000 * TYPE_SPEED)]
            text += sep + self.flat[i]
            if e < self.dur[i]:
                return done + 1, text
            e -= self.dur[i]
            done += 1
        return len(STAGES), text


# ------------------------------------------------------------------- cena
class Scene:
    """Editor à esquerda e galáxia à direita. Precisa ser chamada em ordem
    cronológica, pois o rastro de luz depende do quadro anterior."""

    SX, SY, SW, SH = 651, 65, 598, 624

    def __init__(self, fps):
        self.tl = Timeline()
        self.decay = 0.8 ** (30 / fps)
        self.trail = np.zeros((self.SH, self.SW, 3))
        self.cx, self.cy = self.SW / 2, self.SH / 2
        self.R = min(self.SW, self.SH) * 0.42
        rng = np.random.default_rng(7)
        self.star_x, self.star_y, self.star_t = rng.random(220), rng.random(220), rng.random(220) * 6
        n = 2600
        self.gr = rng.random(n) ** 0.7
        self.ga = (np.arange(n) % 3) * 2.094 + self.gr * 5.2 + (rng.random(n) - 0.5) * 0.35
        self.gc = np.array([[c * 255 for c in colorsys.hls_to_rgb((205 + r * 110) / 360, 0.72 - r * 0.22, 0.9)]
                            for r in self.gr])
        yy, xx = np.mgrid[0: self.SH, 0: self.SW]
        sigma = self.R * 0.16
        self.glow = np.exp(-((xx - self.cx) ** 2 + (yy - self.cy) ** 2) / (2 * sigma ** 2))[..., None] \
            * np.array([255, 205, 150])
        th = np.linspace(0, 6.283, 500)
        self.orbit = ((self.cy + np.sin(th) * self.R * 0.31).astype(int),
                      (self.cx + np.cos(th) * self.R * 0.62).astype(int))
        self.base = self._base()
        self.intro_img = title_image("Um vídeo escrito\nsó com código.")
        self.outro_img = title_image("Fim.\nCada pixel veio de código.")

    @staticmethod
    def _base():
        img = Image.new("RGB", (W, H), BG)
        d = ImageDraw.Draw(img)
        for box in ((30, 30, 630, 690), (650, 30, 1250, 690)):
            d.rounded_rectangle(box, 6, fill=PANEL, outline=LINE)
        d.line((30, 64, 630, 64), fill=LINE)
        d.line((650, 64, 1250, 64), fill=LINE)
        for i in range(3):
            d.ellipse((44 + i * 15, 43, 53 + i * 15, 52), fill=LINE)
        d.text((100, 41), "galaxia.js", font=F_SMALL, fill=DIM)
        return img

    def _disc(self, arr, x, y, radius, color, k):
        x0, y0 = int(x), int(y)
        for dy in range(-radius - 1, radius + 2):
            for dx in range(-radius - 1, radius + 2):
                if dx * dx + dy * dy <= radius * radius and 0 <= y0 + dy < self.SH and 0 <= x0 + dx < self.SW:
                    arr[y0 + dy, x0 + dx] += np.array(color) * k

    def _stage(self, ms):
        ap = self.tl.appear
        layer = np.zeros((self.SH, self.SW, 3))
        fade = lambda i: float(np.clip((ms - ap[i]) / 700, 0, 1))

        if fade(0) > 0:
            b = (0.35 + 0.65 * np.abs(np.sin(ms / 700 + self.star_t))) * 255 * fade(0)
            sx = (self.star_x * (self.SW - 2)).astype(int)
            sy = (self.star_y * (self.SH - 2)).astype(int)
            for dx in (0, 1):
                for dy in (0, 1):
                    layer[sy + dy, sx + dx] = b[:, None]

        lighter = ms > ap[2]
        self.trail *= self.decay if lighter else 0
        if fade(1) > 0:
            rot = 0.6 + (max(0, ms - ap[2]) * 0.00072 if lighter else 0)
            x = self.cx + np.cos(self.ga + rot) * self.gr * self.R
            y = self.cy + np.sin(self.ga + rot) * self.gr * self.R * 0.5
            ix, iy = x.astype(int), y.astype(int)
            k = (1.1 * (1 - self.decay) if lighter else 0.8) * fade(1)
            for dx, dy in ((0, 0), (1, 0), (0, 1), (1, 1)):
                np.add.at(self.trail, (iy + dy, ix + dx), self.gc * k)

        if fade(2) > 0:
            layer += self.glow * 0.85 * fade(2)

        if fade(3) > 0:
            oy, ox = self.orbit
            layer[oy, ox] = np.maximum(layer[oy, ox], np.array([255, 212, 121]) * 0.3 * fade(3))
            ang = ms * 0.0027
            px = self.cx + math.cos(ang) * self.R * 0.62
            py = self.cy + math.sin(ang) * self.R * 0.31
            self._disc(self.trail, px, py, 5, (255, 212, 121), 0.3)
            self._disc(layer, px, py, 5, (255, 212, 121), 1)

        return np.clip(np.array(PANEL) + self.trail + layer, 0, 255).astype(np.uint8)

    def frame(self, ms, show_intro=True):
        done, text = self.tl.at(ms)
        img = self.base.copy()
        d = ImageDraw.Draw(img)
        lines = (text.split("\n") if text else [])[-24:]
        y, last_x = 78, 46
        for line in lines:
            x = 46
            for piece, color in tokens(line):
                d.text((x, y), piece, font=F_CODE, fill=color)
                x += d.textlength(piece, font=F_CODE)
            last_x = x
            y += 24
        if (ms > INTRO_MS or text) and int(ms / 500) % 2 == 0:
            d.rectangle((last_x, y - 22, last_x + 9, y - 4), fill=INK)

        arr = np.array(img)
        arr[self.SY: self.SY + self.SH, self.SX: self.SX + self.SW] = self._stage(ms)
        img = Image.fromarray(arr)
        d = ImageDraw.Draw(img)
        status = f"→ {LABELS[done - 1]}" if done else "aguardando código…"
        d.text((666, 662), status, font=F_SMALL, fill=(127, 227, 196) if done else DIM)
        d.rectangle((0, H - 6, W * ms / self.tl.total, H), fill=(255, 122, 182))

        if show_intro and ms < INTRO_MS:
            a = 1.0 if ms < 900 else max(0.0, 1 - (ms - 900) / 900)
            if a > 0:
                img = Image.blend(img, self.intro_img, a)
        out_start = self.tl.total - OUTRO_MS + 600
        if ms > out_start:
            img = Image.blend(img, self.outro_img, min(1.0, (ms - out_start) / 800))
        return img


# -------------------------------------------- introdução simulada (opcional)
class DesktopIntro:
    """Simula: mouse -> busca do Windows -> cmd -> `node galaxia.js`.
    É uma ANIMAÇÃO desenhada, não uma gravação de tela real."""

    DURATION = 9.2
    CLICKS = (2.5, 5.0)
    KEYFRAMES = [(0, 760, 330), (1.0, 760, 330), (2.4, 112, 706), (4.0, 112, 706),
                 (4.9, 150, 452), (5.4, 150, 452), (6.2, 700, 330), (99, 700, 330)]

    def __init__(self, image_path):
        self.desk = Image.open(image_path).convert("RGB").resize((W, H), Image.LANCZOS)
        self.f12, self.f13, self.f15 = font(SANS, 12), font(SANS, 13), font(SANS, 15)
        self.f15b, self.f24 = font(SANS_BOLD, 15), font(SANS, 24)
        self.cmd_font = font(MONO, 14)

    def cursor_pos(self, t):
        for (t0, x0, y0), (t1, x1, y1) in zip(self.KEYFRAMES, self.KEYFRAMES[1:]):
            if t <= t1:
                u = smooth((t - t0) / (t1 - t0))
                arc = math.sin(math.pi * u) * min(30, math.hypot(x1 - x0, y1 - y0) * 0.06)
                return x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - arc
        return self.KEYFRAMES[-1][1:]

    def _cmd_window(self, t):
        w = Image.new("RGB", (740, 370), (12, 12, 12))
        d = ImageDraw.Draw(w)
        d.rectangle((0, 0, 739, 26), fill=(255, 255, 255))
        d.rectangle((8, 7, 20, 19), fill=(0, 0, 0))
        d.text((30, 6), "Prompt de Comando", font=self.f12, fill=(0, 0, 0))
        d.text((716, 6), "x", font=self.f12, fill=(0, 0, 0))
        d.rectangle((0, 0, 739, 369), outline=(90, 90, 90))
        grey, y = (204, 204, 204), 36
        for line in ("Microsoft Windows", "(c) Microsoft Corporation. Todos os direitos reservados.", ""):
            d.text((10, y), line, font=self.cmd_font, fill=grey)
            y += 18
        cmd = "node galaxia.js"
        n = int(min(max((t - 6.4) * 9, 0), len(cmd)))
        prompt = "C:\\Projetos>" + cmd[:n]
        d.text((10, y), prompt, font=self.cmd_font, fill=grey)
        cx = 10 + d.textlength(prompt, font=self.cmd_font)
        if t > 8.4:
            y += 18
            d.text((10, y), "Renderizando galáxia...", font=self.cmd_font, fill=grey)
            y += 18
            cx = 10
        if int(t * 2) % 2 == 0:
            d.rectangle((cx, y + 2, cx + 8, y + 16), fill=grey)
        return w

    def _search_panel(self, d, t):
        oy = (1 - smooth((t - 2.55) / 0.25)) * 40
        d.rectangle((32, 300 + oy, 432, 694), fill=(28, 28, 28))
        d.rectangle((250, 300 + oy, 432, 694), fill=(36, 36, 36))
        x = 44
        for tab in ("Tudo", "Aplicativos", "Documentos", "Web", "Mais"):
            d.text((x, 312 + oy), tab, font=self.f12, fill=(230, 230, 230) if tab == "Tudo" else (150, 150, 150))
            x += d.textlength(tab, font=self.f12) + 16
        if int(min(max((t - 2.9) / 0.25, 0), 3)) >= 1:
            d.text((44, 352 + oy), "Melhor correspondência", font=self.f13, fill=(255, 255, 255))
            d.rectangle((40, 376 + oy, 246, 430 + oy), fill=(58, 58, 58), outline=(120, 170, 255))
            d.rectangle((52, 390 + oy, 78, 416 + oy), fill=(0, 0, 0), outline=(200, 200, 200))
            d.text((92, 386 + oy), "Prompt de Comando", font=self.f15, fill=(255, 255, 255))
            d.text((92, 408 + oy), "Aplicativo", font=self.f12, fill=(170, 170, 170))
            d.rectangle((310, 372 + oy, 372, 434 + oy), fill=(0, 0, 0), outline=(210, 210, 210))
            d.text((341 - d.textlength("Prompt de Comando", font=self.f15b) / 2, 452 + oy),
                   "Prompt de Comando", font=self.f15b, fill=(255, 255, 255))
            d.line((262, 508 + oy, 420, 508 + oy), fill=(80, 80, 80))
            for i, s in enumerate(("Abrir", "Executar como administrador", "Abrir local do arquivo")):
                d.text((268, 520 + i * 30 + oy), s, font=self.f13, fill=(230, 230, 230))

    def frame(self, t, show_cursor=True):
        img = self.desk.copy()
        d = ImageDraw.Draw(img)
        if self.CLICKS[0] <= t < self.CLICKS[1]:
            d.rectangle((32, 694, 222, 719), fill=(45, 45, 45))
            typed = "cmd"[: int(min(max((t - 2.9) / 0.25, 0), 3))]
            d.text((60, 699), typed, font=self.f13, fill=(255, 255, 255))
            self._search_panel(d, t)
        if t >= self.CLICKS[1]:
            a = smooth((t - self.CLICKS[1] - 0.1) / 0.25)
            win = self._cmd_window(t)
            if a < 1:
                s = 0.9 + 0.1 * a
                win = win.resize((int(740 * s), int(370 * s)))
                img.paste(win, (640 - win.width // 2, 335 - win.height // 2),
                          Image.new("L", win.size, int(255 * a)))
            else:
                img.paste(win, (270, 150))
        d = ImageDraw.Draw(img)
        for c in self.CLICKS:
            dt = t - c
            if 0 <= dt < 0.35:
                x, y = self.cursor_pos(c)
                r, v = 6 + dt / 0.35 * 18, int(255 * (1 - dt / 0.35))
                d.ellipse((x - r, y - r, x + r, y + r), outline=(v, v, v), width=2)
        if show_cursor:
            x, y = self.cursor_pos(t)
            pts = [(0, 0), (0, 17), (4, 13), (7, 20), (10, 19), (7, 12), (12, 12)]
            d.polygon([(x + px, y + py) for px, py in pts], fill=(255, 255, 255), outline=(0, 0, 0))
        return img


# --------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description="Gera o vídeo 'Galáxia em Código'.")
    ap.add_argument("--out", default="galaxia-em-codigo.mp4", help="arquivo de saída (.mp4)")
    ap.add_argument("--fps", type=int, default=30, help="quadros por segundo (padrão: 30)")
    ap.add_argument("--desktop", help="imagem PNG/JPG da sua área de trabalho para a introdução simulada")
    args = ap.parse_args()

    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg não encontrado. Instale-o e tente de novo (veja o README).")

    scene = Scene(args.fps)
    intro = DesktopIntro(args.desktop) if args.desktop else None
    skip_ms, switch, grow = 1800, DesktopIntro.DURATION, 0.7
    total_ms = scene.tl.total
    end = (switch + (total_ms - skip_ms) / 1000) if intro else total_ms / 1000

    proc = subprocess.Popen(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
         "-s", f"{W}x{H}", "-r", str(args.fps), "-i", "-", "-c:v", "libx264",
         "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", args.out],
        stdin=subprocess.PIPE)
    frames = int(end * args.fps)
    for i in range(frames):
        t = i / args.fps
        if intro is None:
            img = scene.frame(t * 1000)
        elif t < switch:
            img = intro.frame(t)
        else:
            sc = scene.frame(skip_ms + (t - switch) * 1000, show_intro=False)
            if t < switch + grow:
                e = smooth((t - switch) / grow)
                bg = Image.blend(intro.frame(switch, show_cursor=False), Image.new("RGB", (W, H)), 0.55 * e)
                s = 0.6 + 0.4 * e
                small = sc.resize((int(W * s), int(H * s)), Image.LANCZOS)
                bg.paste(small, ((W - small.width) // 2, (H - small.height) // 2),
                         Image.new("L", small.size, int(255 * e)))
                img = bg
            else:
                img = sc
        proc.stdin.write(img.tobytes())
        if i % 100 == 0:
            print(f"\r{i}/{frames} quadros", end="", flush=True)
    proc.stdin.close()
    proc.wait()
    print(f"\nPronto: {args.out}")


if __name__ == "__main__":
    main()
