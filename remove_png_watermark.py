"""Remove a light, repeated horizontal watermark from a white-background PNG.

A white part of each repeated tile reveals the watermark's composited value.
Recover darker pixels by reversing the same black-on-white alpha blend.
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter


def _period(pixels):
    gray = pixels.mean(axis=2)
    sample = gray[int(len(gray) * 0.7):]
    ink = sample < 250
    if ink.mean() < 0.002:
        raise ValueError("未检测到足够的重复水印像素")
    scores = []
    for shift in range(40, min(pixels.shape[1] // 2, 500) + 1):
        left, right = sample[:, :-shift], sample[:, shift:]
        active = ink[:, :-shift] | ink[:, shift:]
        if active.sum() < 100:
            continue
        scores.append((np.abs(left - right)[active].mean(), shift))
    if not scores:
        raise ValueError("图片宽度不足以检测重复水印")
    error, period = min(scores)
    if error > 3.0 or error > np.median([score for score, _ in scores]) * 0.15:
        raise ValueError("未检测到可靠的水平重复水印；图片未修改")
    return period


def remove_png_watermark(input_png: str | Path, output_png: str | Path) -> int:
    """Remove a repeated gray watermark; return the number of adjusted pixels."""
    output = Path(output_png)
    if output.suffix.lower() != ".png" or Path(input_png).resolve() == output.resolve():
        raise ValueError("输出必须是不同路径的 PNG 文件")
    with Image.open(input_png) as image:
        if image.format != "PNG":
            raise ValueError("只支持 PNG 图片")
        pixels = np.asarray(image.convert("RGB"), dtype=np.uint8)
    period = _period(pixels)
    height, width, _ = pixels.shape
    # Compare repeated tiles: the partial edge tile can be white where the
    # other two contain a watermark, so the brightest copy is unreliable.
    template = np.empty((height, period, 3), dtype=np.uint8)
    for x in range(period):
        copies = [pixels[:, x + i * period] for i in range((width - 1 - x) // period + 1)]
        template[:, x] = np.median(np.stack(copies), axis=0).astype(np.uint8)
    neutral = template.max(axis=2).astype(np.int16) - template.min(axis=2)
    gray = template.mean(axis=2)
    mask = (neutral <= 2) & (gray >= 220) & (gray < 255)
    if not mask.any():
        raise ValueError("未找到可反算的浅灰色水印；图片未修改")
    factors = np.ones((height, period), dtype=np.float32)
    factors[mask] = 255 / gray[mask]
    result = np.rint(pixels.astype(np.float32) * factors[:, np.arange(width) % period, None]).clip(0, 255).astype(np.uint8)
    # The median misses a few repeated strokes. Clear only neutral pale marks
    # on white paper, away from dark text (including its antialiased edges).
    dark = (result.min(axis=2) < 180).astype(np.uint8) * 255
    near_text = np.asarray(Image.fromarray(dark).filter(ImageFilter.MaxFilter(9))) > 0
    pale = (result.min(axis=2) >= 220) & (result.max(axis=2) - result.min(axis=2) <= 2)
    result[pale & ~near_text] = 255
    changed = int(np.count_nonzero(np.any(result != pixels, axis=2)))
    if not changed:
        raise ValueError("水印未产生可恢复的像素；图片未修改")
    output.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(result).save(output)
    return changed
