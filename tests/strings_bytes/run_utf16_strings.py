#!/usr/bin/env python3
"""Measured UTF-16/UTF-32 (and legacy-encoding) string recovery.

Builds real fixtures with known wide strings -- char16_t/char32_t literals
(UTF-16LE/UTF-32LE on the Linux targets), explicit byte arrays for the
big-endian forms, odd-offset placement, single-byte-XOR UTF-16, and
Windows-1256 / Latin-1 legacy bytes -- decompiles them, and counts how
many known plaintexts come back as readable UTF-8 in the output.
Negative controls (a random uint16 table, a small-integer uint16 table,
an ASCII string table) must not turn into wide-string claims.

    python3 tests/strings_bytes/run_utf16_strings.py --engine build/binoryx

Legs: x86_64 (g++/gcc), aarch64 (aarch64-linux-gnu-gcc when present),
PE32+ (clang + lld-link when present).  A missing toolchain is reported
as skipped, never silently passed.  Every decompile run is timed out.

SPDX-License-Identifier: MIT
"""

import argparse
import os
import random
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))

# (id, plaintext, encoding stored in the image, expected recovered?)
CASES = [
    ("u16le_ascii", "Hello wide world from BINORYX", "utf-16-le", True),
    ("u16le_arabic", "مرحبا بالعالم من بينوريكس", "utf-16-le", True),
    ("u16le_chinese", "你好世界这是一个宽字符串测试", "utf-16-le", True),
    ("u16le_russian", "Привет мир это широкая строка", "utf-16-le", True),
    ("u16le_emoji", "launch 🚀🎉 done ok", "utf-16-le", True),
    ("u16le_mixed", "order 42 مرحبا 你好 Привет end", "utf-16-le", True),
    ("u16le_short", "نعم", "utf-16-le", True),          # 3 codepoints, referenced
    ("u16be_arabic", "مرحبا بالعالم BE 123", "utf-16-be", True),
    ("u16be_chinese", "北京上海广州深圳", "utf-16-be", True),
    ("u16be_ascii", "big endian wide text here", "utf-16-be", True),
    ("u16le_odd_pad0", "odd offset wide string", "utf-16-le-odd0", True),
    ("u16le_odd_pad7f", "odd offset nonzero pad", "utf-16-le-odd7f", True),
    ("u32le_mixed", "UTF32 مرحبا test 7", "utf-32-le", True),
    ("u32be_chinese", "三十二位宽字符串", "utf-32-be", True),
    ("xor16le_ascii", "secret wide payload here", "xor5a-utf-16-le", True),
    ("xor16le_arabic", "رسالة سرية واسعة", "xor37-utf-16-le", True),
    # Legacy single-byte encodings: measured, expected NOT recovered
    # (see README/report: a section scan cannot claim them without
    # turning arbitrary data into text; the bytes are not valid UTF-8).
    ("legacy_cp1256", "مرحبا بالعالم", "cp1256", False),
    ("legacy_latin1", "café résumé naïve façade", "latin-1", False),
]


def stored_bytes(text, enc):
    if enc.startswith("xor"):
        key = int(enc[3:5], 16)
        raw = text.encode("utf-16-le") + b"\x00\x00"
        return bytes(b ^ key for b in raw)
    if enc.endswith("-odd0"):
        return b"\x00" + text.encode("utf-16-le") + b"\x00\x00"
    if enc.endswith("-odd7f"):
        return b"\x7f" + text.encode("utf-16-le") + b"\x00\x00"
    return text.encode(enc) + (b"\x00" * (4 if "32" in enc else 2 if "16" in enc else 1))


def c_array(name, data):
    body = ",".join(str(b) for b in data)
    return f"static const unsigned char __attribute__((used)) {name}[] = {{{body}}};"


def fixture_source(pe=False):
    lines = []
    if not pe:
        lines += ["#include <stdio.h>", "#include <uchar.h>"]
    refs = []
    for cid, text, enc, _ in CASES:
        data = stored_bytes(text, enc)
        lines.append(c_array(cid, data))
        off = 1 if "odd" in enc else 0
        refs.append((cid, off, len(data)))
    # Negative controls: random uint16 table, small-int table, ASCII table.
    rng = random.Random(20261219)
    rand16 = b"".join(rng.randrange(65536).to_bytes(2, "little") for _ in range(96))
    lines.append(c_array("neg_random16", rand16 + b"\x00\x00"))
    refs.append(("neg_random16", 0, len(rand16) + 2))
    small = b"".join((i * 37 % 500).to_bytes(2, "little") for i in range(64))
    lines.append(c_array("neg_small16", small + b"\x00\x00"))
    refs.append(("neg_small16", 0, len(small) + 2))
    lines.append('static const char __attribute__((used)) neg_ascii[] = "plain ascii string table entry one";')
    refs.append(("neg_ascii", 0, 36))
    # Real char16_t / char32_t literals as the compiler stores them.
    if not pe:
        lines.append('static const char16_t __attribute__((used)) lit16[] = u"literal char16 مرحبا test";')
        lines.append('static const char32_t __attribute__((used)) lit32[] = U"literal char32 你好 test";')
        refs.append(("lit16", 0, 0))
        refs.append(("lit32", 0, 0))
    # Pointer table over every array: at -O1 the compiler otherwise
    # const-folds the short arrays and the char16_t/char32_t literals
    # out of the image entirely (measured: their bytes are absent), and
    # a string-table slot is the referenced form real wide strings
    # usually take anyway.  Odd-offset arrays are pointed at their pad.
    lines.append("static const void* const __attribute__((used)) refs_table[] = {%s};"
                 % ",".join(name for name, _off, _ln in refs))
    lines.append("static volatile unsigned long sink;")
    lines.append("static volatile const void* sink_ptr;")
    if pe:
        lines.append("int mainCRTStartup(void) {")
    else:
        lines.append("int main(void) {")
    lines.append("    unsigned long acc = 0;")
    lines.append("    sink_ptr = refs_table[1];")
    for name, off, _ln in refs:
        if name.startswith("lit"):
            lines.append(f"    acc += (unsigned long){name}[0] + (unsigned long){name}[3];")
        else:
            lines.append(
                f"    for (unsigned i = {off}; i < sizeof({name}); ++i) acc += {name}[i];")
    lines.append("    sink = acc;")
    if not pe:
        lines.append('    printf("%lu\\n", acc);')
    lines.append("    return (int)(acc & 0x7f);")
    lines.append("}")
    return "\n".join(lines) + "\n"


def run(cmd, timeout=180):
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)


def decompile(engine, image, out_c, timeout=180):
    env = dict(os.environ)
    env["LD_LIBRARY_PATH"] = os.path.dirname(os.path.abspath(engine)) + \
        os.pathsep + env.get("LD_LIBRARY_PATH", "")
    r = subprocess.run([engine, "-i", image, "-o", out_c, "--timeout", "120", "--jobs", "4"],
                       capture_output=True, text=True, timeout=timeout, env=env)
    if r.returncode != 0:
        raise RuntimeError(f"decompile {image} failed: {r.stderr[-400:]}")
    with open(out_c, encoding="utf-8", errors="replace") as f:
        return f.read()


def measure(engine, image, label, tmp):
    out = decompile(engine, image, os.path.join(tmp, label + ".c"))
    hits, misses, unexpected = [], [], []
    for cid, text, enc, expected in CASES:
        # Legacy cases: the cp1256 plaintext is a substring of the
        # UTF-16 Arabic cases, so a substring hit there is the wide
        # claim, not legacy recovery.  Require an exact recovered
        # string literal for the legacy group.
        found = ('"%s"' % text in out) if not expected else (text in out)
        if expected and found:
            hits.append(cid)
        elif expected:
            misses.append(cid)
        elif found:
            unexpected.append(cid)
    lit16 = "literal char16 مرحبا test" in out
    lit32 = "literal char32 你好 test" in out
    wide_claims = [ln for ln in out.splitlines()
                   if "utf-16" in ln or "utf-32" in ln]
    print(f"[{label}] expected recovered {len(hits)}/"
          f"{sum(1 for c in CASES if c[3])}  misses={misses}  "
          f"legacy_unexpected={unexpected}")
    print(f"[{label}] char16_t literal={'yes' if lit16 else 'no'} "
          f"char32_t literal={'yes' if lit32 else 'no'} "
          f"wide-claim lines={len(wide_claims)}")
    for ln in wide_claims:
        print(f"    {ln.strip()[:160]}")
    return len(hits), misses


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", default=os.path.join(ROOT, "build", "binoryx"))
    args = ap.parse_args()
    engine = os.path.abspath(args.engine)
    if not os.path.isfile(engine):
        raise SystemExit(f"engine not found: {engine}")
    tmp = tempfile.mkdtemp(prefix="utf16-")
    print(f"workdir {tmp}")
    src = os.path.join(tmp, "fixture.c")
    with open(src, "w", encoding="utf-8") as f:
        f.write(fixture_source())

    cc = shutil.which("gcc") or shutil.which("cc")
    if cc:
        for opt in ("-O0", "-O2"):
            img = os.path.join(tmp, "fixture_x86_64" + opt)
            r = run([cc, opt, "-o", img, src])
            if r.returncode:
                print("x86_64 %s build failed:" % opt, r.stderr[-400:])
            else:
                measure(engine, img, "x86_64" + opt, tmp)
    else:
        print("[x86_64] skipped: no host C compiler")

    acc = shutil.which("aarch64-linux-gnu-gcc")
    if acc:
        img = os.path.join(tmp, "fixture_aarch64")
        r = run([acc, "-O1", "-static", "-o", img, src])
        if r.returncode:
            print("aarch64 build failed:", r.stderr[-400:])
        else:
            measure(engine, img, "aarch64", tmp)
    else:
        print("[aarch64] skipped: aarch64-linux-gnu-gcc not found")

    clang = shutil.which("clang")
    lld = next((shutil.which(n) for n in ("lld-link", "lld-link-23", "ld.lld")
                if shutil.which(n)), None)
    if clang and lld:
        pesrc = os.path.join(tmp, "fixture_pe.c")
        with open(pesrc, "w", encoding="utf-8") as f:
            f.write(fixture_source(pe=True))
        img = os.path.join(tmp, "fixture_pe.exe")
        r = run([clang, "--target=x86_64-pc-windows-msvc", "-O0", "-nostdlib",
                 "-fuse-ld=lld", "-Wl,/entry:mainCRTStartup",
                 "-Wl,/subsystem:console", "-o", img, pesrc])
        if r.returncode:
            print("[pe] build failed:", r.stderr[-400:])
        else:
            measure(engine, img, "pe32+", tmp)
    else:
        print("[pe] skipped: clang/lld-link not found")
    return 0


if __name__ == "__main__":
    sys.exit(main())
