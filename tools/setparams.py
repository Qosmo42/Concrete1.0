#!/usr/bin/env python3
"""Show or change regulator parameters inside a patched image (no recompilation).

usage:
  setparams.py image.bin                      # print parameters
  setparams.py image.bin kp=10 ti=180 -o out.bin
  setparams.py --profile avatto image.bin ...  # sea802 (default), avatto, trv06

The parameter block (magic, version, core_params_t of common/trv_core.h) sits at the patch base of the head;
the order is the same on every head (sea802_tool.py FIELDS).
"""
import os, struct, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sea802_tool as T  # noqa: E402


def main():
    args = sys.argv[1:]
    prof = "sea802"
    if args[:1] == ["--profile"]:
        prof = args[1]
        args = args[2:]
    if not args:
        sys.exit(__doc__)
    T.set_profile(prof)
    base = T.PATCH["base"]
    path = args.pop(0)
    out = None
    if "-o" in args:
        i = args.index("-o"); out = args[i + 1]; del args[i:i + 2]
    img = bytearray(open(path, "rb").read())
    magic, version = struct.unpack_from("<IH", img, base)
    if magic != T.P_MAGIC:
        sys.exit(f"no parameter block at {base:#x} - not a patched {T.PROF['name']} image")
    alias = {f[1]: i for i, f in enumerate(T.FIELDS)} | {f[0]: i for i, f in enumerate(T.FIELDS)}
    for a in args:
        k, v = a.split("=")
        i = alias[k]
        f = T.FIELDS[i]
        if not f[3] <= int(v) <= f[4]:
            sys.exit(f"{k}={v}: allowed {f[3]}..{f[4]}")
        struct.pack_into("<h" if f[2] else "<H", img, base + 6 + 2 * i, int(v))
    print(f"{T.PROF['name']} params v{version} @ {base:#x}")
    for i, (name, short, signed, lo, hi, desc) in enumerate(T.FIELDS):
        v = struct.unpack_from("<h" if signed else "<H", img, base + 6 + 2 * i)[0]
        print(f"  {i:2d} {short:9s} {name:17s} = {v:6d}   {desc if lo != hi else '(not used on this head)'}")
    if args:
        dst = out or path
        open(dst, "wb").write(img)
        print("written to", dst)


if __name__ == "__main__":
    main()
