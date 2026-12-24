"""Build a multi-resolution orbital mark with only the Python standard library."""
import math
import struct
import zlib
from pathlib import Path


def chunk(name, data):
    return struct.pack('>I', len(data)) + name + data + struct.pack('>I', zlib.crc32(name + data))


def color(x, y):
    if math.hypot(max(0, abs(x) - 0.58), max(0, abs(y) - 0.58)) > .39:
        return 0, 0, 0, 0
    u, v = .866 * x - .5 * y, .5 * x + .866 * y
    if math.hypot(x + .49, y - .30) < .125:
        return 255, 181, 88, 255
    if .87 < math.hypot(u / .81, v / .325) < 1.13 and (v > 0 or abs(u) > .52):
        return 227, 232, 255, 255
    if .40 < math.hypot(x, y) < .57 and (abs(v) > .20 or v < 0):
        return 130, 151, 255, 255
    if abs(x - .35) + abs(y + .48) < .22:
        return 255, 255, 255, 255
    return 16, 16, 19, 255


def icon(size):
    buf = bytearray()
    for y in range(size):
        buf.append(0)
        for x in range(size):
            samples = [color(2 * (x + (u + .5) / 3) / size - 1, 2 * (y + (v + .5) / 3) / size - 1) for u in range(3) for v in range(3)]
            buf.extend(sum(channel) // 9 for channel in zip(*samples))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(buf)) + chunk(b'IEND', b'')


sizes = (16, 24, 32, 48, 64, 128)
header = struct.pack('<HHH', 0, 1, len(sizes))
body = b''
for size in sizes:
    image = icon(size)
    header += struct.pack('<BBBBHHII', size, size, 0, 0, 1, 32, len(image), 6 + 16 * len(sizes) + len(body))
    body += image
out = Path(__file__).resolve().parents[1] / 'obj'
out.mkdir(exist_ok=True)
(out / 'orbit.ico').write_bytes(header + body)
