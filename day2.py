"""Genesis Day 2. Turn ink into a clean mask, retaining separate objects."""
import argparse
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent


def preprocess(gray, offset=10, min_area=40):
    # Preserve aspect ratio. Standardize large photos so thresholds are comparable.
    scale = min(1, 1200 / max(gray.shape))
    if scale < 1:
        gray = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    blur = cv2.GaussianBlur(gray, (3, 3), 0)
    # White pixels mean ink in these masks. Both methods use the same blurred image.
    _, fixed = cv2.threshold(blur, 128, 255, cv2.THRESH_BINARY_INV)
    local = cv2.adaptiveThreshold(blur, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
                                  cv2.THRESH_BINARY_INV, 51, offset)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(local, connectivity=8)
    areas = stats[:, cv2.CC_STAT_AREA]
    keep = areas >= min_area
    keep[0] = False  # label zero is the paper
    clean = keep[labels].astype(np.uint8) * 255
    return [gray, blur, fixed, local, clean], count - 1, int(keep.sum())


def demo():
    # A repeatable lighting gradient, one ramp and three small ink specks.
    gray = np.tile(np.linspace(90, 245, 960, dtype=np.uint8), (640, 1))
    cv2.line(gray, (120, 160), (840, 460), 15, 5)
    for point in [(54, 90), (400, 510), (915, 270)]:
        cv2.circle(gray, point, 1, 10, -1)
    return gray


def report(gray, folder, offset=10, min_area=40):
    stages, before, after = preprocess(gray, offset, min_area)
    folder.mkdir(parents=True, exist_ok=True)
    tiles = []
    names = ['Gray', 'Blur', 'Fixed', 'Local', 'Clean']
    for index, (name, stage) in enumerate(zip(names, stages), 1):
        cv2.imencode('.png', stage)[1].tofile(str(folder / f'{index}_{name}.png'))
        tile = np.full((300, 400, 3), (40, 32, 23), np.uint8)
        ratio = min(376 / stage.shape[1], 230 / stage.shape[0])
        small = cv2.resize(stage, None, fx=ratio, fy=ratio, interpolation=cv2.INTER_AREA)
        h, w = small.shape
        x, y = (400-w)//2, 50+(230-h)//2
        tile[y:y+h, x:x+w] = small[:, :, None]
        cv2.putText(tile, f'0{index}   {name}', (14, 34), 0, .75, (210, 240, 180), 2)
        tiles.append(tile)
    summary = np.full_like(tiles[0], (40, 32, 23))
    lines = ['GENESIS    /    DAY 02', f'Ink groups    {before} -> {after}',
             f'Min area     {min_area} px', f'Local offset    {offset}', 'White in mask = ink']
    for i, line in enumerate(lines):
        cv2.putText(summary, line, (18, 44 + i*50), 0, .76, (210, 240, 180), 2)
    sheet = np.vstack([np.hstack(tiles[:3]), np.hstack(tiles[3:] + [summary])])
    cv2.imencode('.png', sheet)[1].tofile(str(folder / 'overview.png'))
    print(f'{folder} | ink groups {before} -> {after}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--demo', action='store_true')
    parser.add_argument('--offset', type=int, default=10)
    parser.add_argument('--min-area', type=int, default=40)
    args = parser.parse_args()
    out = ROOT / 'day2_results' / f'offset{args.offset}_area{args.min_area}'
    if args.demo:
        report(demo(), out / 'demo', args.offset, args.min_area)
    else:
        photos = ROOT / 'photos'
        photos.mkdir(exist_ok=True)
        files = sorted(p for p in photos.iterdir() if p.is_file())
        if not files:
            print('Add JPG or PNG images to photos, or run with --demo.')
        for path in files:
            if path.suffix.lower() not in {'.jpg', '.jpeg', '.png'} or not path.stat().st_size:
                print('Skipped', path.name, '- supply a nonempty JPEG or PNG.')
                continue
            gray = cv2.imdecode(np.fromfile(str(path), np.uint8), cv2.IMREAD_GRAYSCALE)
            if gray is None:
                print('Unreadable:', path.name)
                continue
            report(gray, out / path.name, args.offset, args.min_area)
