from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from common import FAR, inverse_distances, landmarks
from stepback import cmdp, model

PAPER, INK, RUST, MUTED = (244, 239, 230), (29, 27, 24), (181, 86, 43), (120, 112, 100)
FONT = "C:/Windows/Fonts/georgia.ttf"
OUT = Path(__file__).resolve().parent.parent / "docs"
SIZE, PAD = 560, 70
NEAR_CM, FAR_CM = 61, 488
STEPS_CM = list(np.linspace(NEAR_CM, FAR_CM, 28)) + [FAR_CM] * 10 + list(np.linspace(FAR_CM, NEAR_CM, 18)) + [NEAR_CM] * 8

dataset = cmdp.load()
points = landmarks()
inverse = inverse_distances(dataset)
face = model.train(points[dataset.train], inverse)
person = dataset.test[0]
near, far = points[person, 0], points[person, FAR]
near_inverse = model.estimate(face, near)[0]
tilt = face.fit(far, inverse[FAR]).tilt
center = far.mean(axis=0)
span = np.ptp(far, axis=0).max()


def place(xy):
    return (xy - center) / span * (SIZE - 2 * PAD) * 0.92 + np.array([SIZE / 2, SIZE / 2 + 34])


def fit_to(moved, reference):
    scale, rotation, offset = model.similarity(moved, reference, np.ones(len(moved)))
    return scale * moved @ rotation.T + offset


def frame(cm, title, small, reference):
    moved = model.correct(face, near, near_inverse, 1000.0 / (cm * 10), tilt) if cm > NEAR_CM else near
    aligned = fit_to(moved, far)
    gap = np.sqrt(np.mean(np.sum((aligned - far) ** 2, axis=1))) / np.ptp(far[:, 0]) * 100
    image = Image.new("RGB", (SIZE, SIZE + 40), PAPER)
    draw = ImageDraw.Draw(image)
    for x, y in reference:
        draw.ellipse((x - 3.2, y - 3.2, x + 3.2, y + 3.2), outline=RUST, width=1)
    for x, y in place(aligned):
        draw.ellipse((x - 1.7, y - 1.7, x + 1.7, y + 1.7), fill=INK)
    draw.text((PAD - 30, 22), f"Taken from 61 cm, shown as if from {cm:.0f} cm", font=title, fill=INK)
    draw.text((PAD - 30, 54), f"mismatch with the real 488 cm photo: {gap:.2f}% of face width", font=small, fill=MUTED)
    draw.ellipse((PAD - 30, SIZE + 2, PAD - 22, SIZE + 10), fill=INK)
    draw.text((PAD - 14, SIZE - 4), "the 61 cm photo, moved back", font=small, fill=MUTED)
    draw.ellipse((PAD + 230, SIZE + 1, PAD + 240, SIZE + 11), outline=RUST, width=1)
    draw.text((PAD + 248, SIZE - 4), "a real photo taken from 488 cm", font=small, fill=MUTED)
    return image


title = ImageFont.truetype(FONT, 22)
small = ImageFont.truetype(FONT, 16)
reference = place(far)
frames = [frame(cm, title, small, reference) for cm in STEPS_CM]
frames[0].save(OUT / "dots.gif", save_all=True, append_images=frames[1:], duration=70, loop=0, optimize=True)
print("dots.gif", (OUT / "dots.gif").stat().st_size)