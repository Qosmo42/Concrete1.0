#!/usr/bin/env python3
"""Embed a built patch (our code only, no stock bytes) into tools/sea802_tool.py.

usage: embed_payload.py <code.bin> <patch.elf> tools/sea802_tool.py [--profile sea802|avatto|trv06]
"""
import argparse, base64, hashlib, importlib.util, os, pprint, re, struct, subprocess, zlib

here = os.path.dirname(os.path.abspath(__file__))
PROFILES = {
    "sea802": dict(block="PAYLOAD", var="PATCH", base=0xB900, code_end=0xF800, magic=0x50565254,
                   patch=os.path.join(here, "..", "patch.py"), sym=("trv_state", "trv_cfg", "trv_link"),
                   src=os.path.join(here, "..", "src", "trv_patch.c"), types=("trv_state_t", "trv_link_t"),
                   head=[]),
    "avatto": dict(block="PAYLOAD_AV", var="PATCH_AV", base=0x8000, code_end=0xFA00, magic=0x41565254,
                   patch=os.path.join(here, "..", "avatto", "patch_av.py"), sym=("av_state", "av_cfg", "av_link"),
                   src=os.path.join(here, "..", "avatto", "src", "trv_avatto.c"), types=("av_state_t", "av_link_t"),
                   head=["mv", "t_raw"]),
    "trv06": dict(block="PAYLOAD_T6", var="PATCH_T6", base=0x5A00, code_end=0x7E00, magic=0x50365254,
                  patch=os.path.join(here, "..", "trv06", "patch_t6.py"), sym=("t6_state", "t6_cfg", "t6_link"),
                  src=os.path.join(here, "..", "trv06", "src", "trv_t6.c"), types=("t6_state_t", "t6_link_t"),
                  head=["mv", "raw_ntc", "pos", "stroke_ms"]),
}


def load(path):
    spec = importlib.util.spec_from_file_location("p", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


# shared core fields the live view reads (common/trv_core.h)
CORE_LIVE = ["integ", "u_pm", "err_dc", "tctrl_dc", "cmd_pm", "moves", "closed", "mode", "park"]


def offsets(P):
    """{field: [offset, struct format]} of the state (core_t fields too) and of the room sensor in the link struct"""
    import sys
    sys.path.insert(0, os.path.join(here, "..", "common"))
    from sim_offsets import Offsets
    st = Offsets(P["src"], P["types"][0], CORE_LIVE + P["head"])
    lk = Offsets(P["src"], P["types"][1], ["ext.sec", "ext.temp", "ext.valid"], core_member=None)
    out = {k: list(st[k]) for k in CORE_LIVE + P["head"]}
    out.update({"ext_temp": list(lk["ext.temp"]), "ext_valid": list(lk["ext.valid"])})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("code"); ap.add_argument("elf"); ap.add_argument("tool")
    ap.add_argument("--profile", default="sea802", choices=PROFILES)
    a = ap.parse_args()
    P = PROFILES[a.profile]
    patch = load(P["patch"])
    code = open(a.code, "rb").read()
    base, code_end = P["base"], P["code_end"]
    assert len(code) == code_end, len(code)
    magic, version = struct.unpack_from("<IH", code, base)
    assert magic == P["magic"], "no params block"
    end = max(i for i in range(base, code_end) if code[i] != 0xFF) + 1
    end = (end + 3) & ~3
    payload = code[base:end]
    sym = {l.split()[2]: int(l.split()[0], 16) for l in subprocess.check_output(["arm-none-eabi-nm", a.elf], text=True).splitlines()
           if len(l.split()) == 3}
    sites = []
    for s in patch.SITES:
        addr, orig = s[0], s[1]
        orig = bytes.fromhex(orig) if isinstance(orig, str) else orig
        sites.append([addr, orig.hex(), code[addr:addr + len(orig)].hex()])
    data = {
        "version": version,
        "base": base,
        "payload": base64.b64encode(zlib.compress(payload, 9)).decode(),
        "payload_sha": hashlib.sha256(payload).hexdigest(),
        "sites": sites,
        "target_code_sha": hashlib.sha256(code).hexdigest(),
        "sym": {"state": sym[P["sym"][0]], "cfg": sym[P["sym"][1]], "link": sym[P["sym"][2]]},
        "off": offsets(P),
    }
    text = open(a.tool, encoding="utf-8").read()
    body = P["var"] + " = " + pprint.pformat(data, width=110, sort_dicts=False) + "\n"
    block = re.escape(P["block"])
    new, n = re.subn(r"(# >>> " + block + r" [^\n]*\n).*?(# <<< " + block + r" <<<)",
                     lambda m: m.group(1) + body + m.group(2), text, flags=re.S)
    assert n == 1, "block not found"
    open(a.tool, "w", encoding="utf-8").write(new)
    print(f"embedded {a.profile} v{version}: payload {len(payload)} B @ {base:#x}..{end:#x}, {len(sites)} sites -> {a.tool}")


if __name__ == "__main__":
    main()
