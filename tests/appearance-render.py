"""Generate temporary lossless test charts and exercise the real Swift renderer."""

import json
import struct
import subprocess
import tempfile
import zlib
from pathlib import Path

script = Path(__file__).resolve().parents[1] / "skills/macos/scripts/appearance-render.swift"


def chart(file, flip=False, edges=False):
    def chunk(name, data):
        return (
            struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))
        )

    rows = bytearray()
    for y in range(240):
        rows.append(0)
        for x in range(720):
            if edges:
                rows.extend([0 if y < 24 else 255 if y >= 216 else 128] * 3)
                continue
            rows.extend([255 * x // 720, 255 * y // 240, 255 if flip else 30])
    file.write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">2I5B", 720, 240, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(rows))
        + chunk(b"IEND", b"")
    )


def run(action, fails=False, **opts):
    r = subprocess.run(
        [binary], input=json.dumps(dict(action=action, **opts)), capture_output=True, text=True
    )
    if fails:
        assert r.returncode != 0, r.stdout
        return
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def size(path):
    return struct.unpack(">II", Path(path).read_bytes()[16:24])


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    binary = root / "renderer"
    subprocess.run(["swiftc", script, "-o", binary], check=True)
    chart(root / "light.png")
    chart(root / "dark.png", True)
    light, dark = str(root / "light.png"), str(root / "dark.png")
    screens = [
        dict(id=1, x=-240, y=0, width=240, height=240, pixelWidth=480, pixelHeight=480),
        dict(id=2, x=0, y=0, width=240, height=240, main=True),
        dict(id=3, x=240, y=10, width=180, height=240, pixelWidth=480, pixelHeight=360),
        dict(id=4, x=0, y=0, width=240, height=240, source=2),
    ]
    rgb = run("palette", image=light)["palette"]
    assert len(set(rgb)) == 8
    for layout in ("repeat", "span", "per-display"):
        for s in screens:
            s["wallpaper"] = light if s["id"] != 2 else dark
        fit_option = {"fit": "contain"} if layout == "span" else {}
        result = run(
            "render", image=light, output=tmp, layout=layout, screens=screens, **fit_option
        )["files"]
        assert set(result) == {"1", "2", "3"}
        assert [size(result[str(k)]) for k in (1, 2, 3)] == [(480, 480), (240, 240), (360, 480)]
        # Decode a representative point from each chart. Red increases along X,
        # and blue distinguishes selected per-display files.
        probe = """
import AppKit
for path in CommandLine.arguments.dropFirst(1) {
    let bitmap=NSBitmapImageRep(data:try Data(contentsOf:URL(fileURLWithPath:path)))!
    let color=bitmap.colorAt(x:bitmap.pixelsWide/2,y:bitmap.pixelsHigh/2)!.usingColorSpace(.sRGB)!
    print(color.redComponent,color.blueComponent)
}
"""
        values = subprocess.check_output(
            ["swift", "-", *(result[k] for k in ("1", "2", "3"))], input=probe, text=True
        )
        rgb = [tuple(map(float, row.split())) for row in values.splitlines()]
        reds = [pixel[0] for pixel in rgb]
        if layout == "span":
            assert reds[0] + 0.2 < reds[1] < reds[2] - 0.2, rgb
        else:
            assert max(reds) - min(reds) < 0.02, rgb
        if layout == "per-display":
            assert rgb[1][1] > 0.95 and rgb[0][1] < 0.2, rgb
        opts = dict(
            name="Solstice",
            **fit_option,
            layout=layout,
            screens=screens,
            settings=dict(mode="auto", effectiveMode="dark", accent="orange"),
        )
        preview = run("preview", light=light, dark=dark, output=str(root / "preview.png"), **opts)
        assert size(preview["file"]) == (1600, 920)
    paired = dict(light=light, dark=dark)
    timed = dict(frames=[dict(image=light, time=0), dict(image=dark, time=0.5)])
    solar = dict(
        frames=[
            dict(image=light, azimuth=110, altitude=20),
            dict(image=dark, azimuth=250, altitude=-7),
        ]
    )
    for seq in [paired, timed, solar]:
        file = run("adaptive", output=str(root / "pair.heic"), **seq)["file"]
        assert Path(file).stat().st_size > 100
    run("render", layout="span", fit="contain", screens=screens, output=tmp, **paired)
    run("render", fails=True, image=light, output=tmp, screens=[screens[0]] * 2)
    run(
        "adaptive",
        fails=True,
        frames=[dict(image=light, time=0.5)] * 2,
        output=str(root / "bad.heic"),
    )
    run("palette", fails=True, image=tmp + "/missing.png")
    chart(root / "light.png", edges=True)
    # A 3:1 source on a 16:3 desktop used to lose 43.75% of its height.
    row = [dict(id=i + 1, x=160 * i, y=0, width=160, height=90) for i in range(3)]

    def render_panorama(fit=None, chart_screens=row):
        opts = {} if fit is None else dict(fit=fit)
        return run("render", layout="span", image=light, screens=chart_screens, output=tmp, **opts)[
            "files"
        ]

    plan = run("plan", layout="span", screens=row, image=light)
    assert plan["aspect"] == "16:3" and plan["sources"][0]["coverCropPercent"] == 43.8, plan
    assert [s["x"] for s in plan["panels"]] == [0, 160, 320]
    for action in ("render", "preview"):
        run(action, fails=True, layout="span", screens=row, image=light, output=tmp)
    center = render_panorama("contain")["2"]
    probe = """
import AppKit
let bitmap=NSBitmapImageRep(data:try Data(contentsOf:URL(fileURLWithPath:CommandLine.arguments.last!)))!
for y in [2,87] { print(bitmap.colorAt(x:80,y:y)!.usingColorSpace(.sRGB)!.greenComponent) }
"""

    def heights():
        return sorted(
            map(
                float,
                subprocess.check_output(["swift", "-", center], input=probe, text=True).split(),
            )
        )

    low, high = heights()
    assert low < 0.06 and high > 0.94, (low, high)
    render_panorama("cover")
    low, high = heights()
    assert 0.4 < low <= high < 0.6, (low, high)
    exact = [dict(id=i + 1, x=240 * i, y=0, width=240, height=240) for i in range(3)]
    fit = [Path(path).read_bytes() for path in render_panorama(None, exact).values()]
    cover = [Path(path).read_bytes() for path in render_panorama("cover", exact).values()]
    assert sorted(fit) == sorted(cover)
    run("render", layout="span", image=light, screens=row, output=tmp, fit="unknown", fails=True)
    # Export an offline intro only. No desktop windows, live wallpaper or screen capture.
    for s in row:
        s["wallpaper"] = light
    for style in ["rain", "reveal", "snow", "sunrise"]:
        out = root / (style + ".mp4")
        intro = script.with_name("appearance-intro.swift")
        opts = dict(style=style, duration=2, screens=row, output=str(out))
        subprocess.run(["swift", intro], input=json.dumps(opts), text=True, check=True)
        assert out.stat().st_size > 1000
        assert (
            subprocess.run(
                ["swift", intro], input=json.dumps(opts), text=True, capture_output=True
            ).returncode
            != 0
        )

    print("Renderer tests passed.")
