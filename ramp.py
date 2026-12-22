"""Day 1. Read a single isolated ramp on a white canvas."""
from math import atan2, degrees, hypot
import cv2
import numpy as np


def draw_ramp(drop=180):
    """Make a controlled input. Positive drop means down the screen."""
    image = np.full((481, 641), 255, dtype=np.uint8)
    cv2.line(image, (80, 120), (560, 120 + drop), 0, 1)
    return image


def endpoints(image):
    """Use the middle dark pixel at each extreme column."""
    if image.ndim != 2:
        raise ValueError("Expected a grayscale image")
    rows, cols = np.where(image < 128)
    if cols.size == 0 or cols.min() == cols.max():
        raise ValueError("Draw one line with a nonzero horizontal span")
    points = []
    for x in (cols.min(), cols.max()):
        y = np.median(rows[cols == x])
        points.append((int(x), float(y)))
    return points


def measure(a, b, height, pixels_per_metre=100):
    """Return endpoint coordinates and signed direction in world space."""
    if pixels_per_metre <= 0:
        raise ValueError("Scale must be positive")

    def world(point):
        x, y = point
        return x / pixels_per_metre, (height - 1 - y) / pixels_per_metre

    start, end = world(a), world(b)
    dx = end[0] - start[0]
    dy = end[1] - start[1]
    if dx == 0 and dy == 0:
        raise ValueError("A point has no direction")
    return dict(start=start, end=end, length=hypot(dx, dy),
                angle=degrees(atan2(dy, dx)))


if __name__ == "__main__":
    image = draw_ramp()
    a, b = endpoints(image)
    result = measure(a, b, image.shape[0])
    print("Pixels:", a, b)
    print("World (m):", result["start"], result["end"])
    print(f'Length: {result["length"]:.3f} m   Angle: {result["angle"]:.2f} degrees')
