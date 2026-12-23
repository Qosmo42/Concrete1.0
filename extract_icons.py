import io
import os
import struct
import zlib
from PIL import Image

RE5_ROOT = r"E:\SteamLibrary\steamapps\common\Resident Evil 5"
HD_TEX_PATH = os.path.join(RE5_ROOT, r"nativePC_MT\id\jpn\cockpit\cp05_ps4_QOL_NOMIP_BM.tex")
ARC_PATH = os.path.join(RE5_ROOT, r"nativePC_MT\Image\Archive\ShopResource.arc")
OUT_PATH = os.path.join(RE5_ROOT, r"plugins\MercsLoadout_icons.bin")

ICON_W = 64
ICON_H = 64

# Visually verified itemId -> cp05 tile index (10 columns x 17 rows)
ICON_MAP = {
    # Pistolety
    0x0102: 4,    # M92F
    0x0110: 8,    # H&K P8
    0x0111: 18,   # SIG P226
    0x011E: 51,   # M93R
    0x011F: 9,    # Px4
    0x0129: 69,   # Samurai Edge (Wesker)
    0x0112: 69,   # Samurai Edge (Barry)
    # Strzelby
    0x0104: 5,    # Ithaca M37
    0x0116: 38,   # M3
    0x0117: 19,   # Jail Breaker
    0x0119: 39,   # Hydra
    # SMG
    0x0103: 28,   # VZ61
    0x0113: 29,   # H&K MP5
    0x011D: 68,   # AK-74
    0x0109: 6,    # SIG 556
    # Karabiny
    0x0105: 7,    # S75
    0x0120: 59,   # Dragunov SVD
    0x011C: 48,   # H&K PSG-1
    # Magnum
    0x010B: 16,   # S&W M29
    0x011A: 58,   # L.Hawk
    0x011B: 49,   # S&W M500
    # Specjalne
    0x0115: 26,   # Gatling Gun
    0x010F: 15,   # Longbow
    0x0122: 76,   # Stun Rod
    0x0121: 75,   # Flamethrower
    0x010D: 24,   # Rocket Launcher
    0x0138: 77,   # Inf. Rocket Launcher
    0x010C: 17,   # Generic GL fallback
    0x0125: 12,   # GL Wybuchowy
    0x0126: 13,   # GL Kwasowy
    0x0127: 37,   # GL Azotowy
    0x0139: 25,   # GL Ognisty
    0x013A: 20,   # GL Błyskowy
    0x013B: 32,   # GL Elektryczny
    # Granaty / Miny
    0x0106: 21,   # Granat odłamkowy
    0x0107: 23,   # Granat zapalający
    0x0108: 22,   # Granat błyskowy
    0x010A: 43,   # Mina zbliżeniowa
    # Amunicja
    0x0201: 0,    # Pistolet (Red Hawk 9mm)
    0x0202: 2,    # SMG (Jackal 9mm)
    0x0203: 27,   # Strzelba (Ballistics 12ga)
    0x0204: 1,    # Karabin (Dragonfly Tactical Rifle)
    0x0209: 3,    # Magnum (Heavy Metal)
    0x0206: 34,   # GL Wybuchowe
    0x0207: 35,   # GL Kwasowe
    0x0208: 81,   # GL Azotowe
    0x020E: 78,   # GL Ogniste
    0x020F: 36,   # GL Błyskowe
    0x0210: 79,   # GL Elektryczne
    # Leczenie i jajka
    0x0304: 11,   # First Aid Spray
    0x0301: 155,  # Zielone Zioło
    0x0302: 156,  # Czerwone Zioło
    0x0307: 31,   # Mieszanka G+G
    0x0309: 47,   # Mieszanka G+R
    0x013C: 86,   # Białe Jajko
    0x013D: 87,   # Brązowe Jajko
    0x013E: 88,   # Złote Jajko
    0x0136: 85,   # Zgniłe Jajko
    # Stock knives (for stock preview)
    0x0101: 73,   # Chris knife
    0x010E: 33,   # Sheva knife
    0x0114: 14,   # Excella/Kukri knife
    0x0123: 72,   # Wesker knife
    0x0124: 73,   # Jill knife
}


def decode_tex(raw: bytes) -> Image.Image:
    if raw[:4] != b"TEX\x00":
        raise ValueError(f"Unexpected TEX magic: {raw[:4]!r}")
    w, h = struct.unpack_from("<HH", raw, 12)
    fourcc = raw[20:24]
    fmt_u32 = struct.unpack_from("<I", raw, 20)[0]
    payload = raw[44:]
    print(f"TEX decoded header: {w}x{h} fmt={fourcc!r} (0x{fmt_u32:X}) payload={len(payload)} bytes")
    if fmt_u32 == 21:  # D3DFMT_A8R8G8B8 -> BGRA bytes in memory
        expected = w * h * 4
        if len(payload) < expected:
            raise ValueError(f"A8R8G8B8 payload too short: {len(payload)} < {expected}")
        return Image.frombytes("RGBA", (w, h), payload[:expected], "raw", "BGRA")
    if fourcc not in (b"DXT1", b"DXT3", b"DXT5"):
        raise ValueError(f"Unsupported TEX fourcc: {fourcc!r}")

    dds = bytearray(128)
    dds[0:4] = b"DDS "
    struct.pack_into("<I", dds, 4, 124)
    struct.pack_into("<I", dds, 8, 0x81007)
    struct.pack_into("<I", dds, 12, h)
    struct.pack_into("<I", dds, 16, w)
    struct.pack_into("<I", dds, 20, len(payload))
    struct.pack_into("<I", dds, 76, 32)
    struct.pack_into("<I", dds, 80, 0x4)
    dds[84:88] = fourcc
    struct.pack_into("<I", dds, 108, 0x1000)

    return Image.open(io.BytesIO(bytes(dds) + payload)).convert("RGBA")


def load_cp05() -> Image.Image:
    if os.path.exists(HD_TEX_PATH):
        print(f"Using HD QOL texture: {HD_TEX_PATH}")
        raw = open(HD_TEX_PATH, "rb").read()
        return decode_tex(raw)
    print(f"HD texture not found; falling back to {ARC_PATH}")
    data = open(ARC_PATH, "rb").read()
    _, ver, cnt = struct.unpack_from("<4sHH", data, 0)
    for i in range(cnt):
        path = data[8 + i * 80 : 8 + i * 80 + 64].split(b"\x00")[0].decode("ascii", "ignore")
        thash, csz, usz, off = struct.unpack_from("<4I", data, 8 + i * 80 + 64)
        if "cp05_360_NOMIP_BM" in path:
            raw = zlib.decompress(data[off : off + csz])
            return decode_tex(raw)
    raise RuntimeError("cp05 texture not found in ShopResource.arc")


def rgba_to_bgra(im: Image.Image) -> bytes:
    r, g, b, a = im.split()
    return Image.merge("RGBA", (b, g, r, a)).tobytes()


def main():
    atlas = load_cp05()
    aw, ah = atlas.size
    tile_sz = aw // 10
    if (tile_sz * 10 > aw) or (tile_sz * 17 > ah):
        raise ValueError(f"Atlas {aw}x{ah} incompatible with 10x17 tile_sz={tile_sz}")
    print(f"Atlas size: {aw}x{ah}, using 10x17 grid with tile_sz={tile_sz}px")

    items = sorted(ICON_MAP.items())
    count = len(items)
    ids_bytes = bytearray()
    pix_bytes = bytearray()

    for iid, tile_idx in items:
        col = tile_idx % 10
        row = tile_idx // 10
        x0 = col * tile_sz
        y0 = row * tile_sz
        tile = atlas.crop((x0, y0, x0 + tile_sz, y0 + tile_sz))
        bbox = tile.getbbox()
        if bbox is None:
            raise RuntimeError(f"Icon tile {tile_idx} for 0x{iid:04X} is completely blank!")
        # Verify non-zero alpha count
        alpha_hist = tile.getchannel("A").histogram()
        nonzero_a = sum(alpha_hist[1:])
        if nonzero_a < 10:
            raise RuntimeError(f"Icon tile {tile_idx} for 0x{iid:04X} has too few opaque pixels ({nonzero_a})")

        icon = tile.resize((ICON_W, ICON_H), Image.LANCZOS)
        ids_bytes += struct.pack("<I", iid)
        pix_bytes += rgba_to_bgra(icon)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "wb") as f:
        f.write(struct.pack("<4sIII", b"MLIC", ICON_W, ICON_H, count))
        f.write(ids_bytes)
        f.write(pix_bytes)

    expected = 16 + count * 4 + count * ICON_W * ICON_H * 4
    actual = os.path.getsize(OUT_PATH)
    assert actual == expected, f"Size mismatch: {actual} != {expected}"
    print(f"Wrote {OUT_PATH}: {count} icons ({ICON_W}x{ICON_H} BGRA), {actual:,} bytes OK!")


if __name__ == "__main__":
    main()
