#!/usr/bin/env python3
"""Measured string/bytes recovery: plain byte arrays, XOR, AES, Cython strings.

Answers, by measurement on real built fixtures (not by assertion):
  a) a C++ `unsigned char[] = {102, 9, 105, ...}` array holding known text --
     is it recovered as a readable string?
  b) the same text XOR-encrypted (single- and multi-byte key inside the
     binary) and AES-encrypted (key inside the binary), in C++ and in a
     Cython-compiled module -- is the plaintext recovered?
  c) unobfuscated Cython: of N known .pyx strings, how many come back?
  d) key absent from the binary: the information-theoretic limit.  AES with
     no key in the image cannot be opened by any analysis of the image; a
     single-byte XOR without its key byte can still be brute-forced over the
     256 keys when the plaintext is long/prose-like, which is a property of
     the cipher, not of key recovery.  Both are measured, and a false claim
     on either counts as a failure of honesty, not a success.

    python3 tests/strings_bytes/run_strings_bytes.py --engine build/binoryx
        [--python /path/to/python-with-cython] [--ghidra] [--json out.json]

The Cython leg is skipped (reported, not silently passed) when the chosen
interpreter has no Cython.  The Ghidra leg (defined-string recovery on the
same fixture binaries, via analyzeHeadless) runs only with --ghidra and a
GHIDRA_INSTALL_DIR / analyzeHeadless on PATH.

SPDX-License-Identifier: MIT
"""

import argparse
import json
import os
import random
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))

# ---------------------------------------------------------------- fixtures
# Every plaintext is known here and nowhere in the engine: recovery is
# generic or it does not happen.  Texts are distinct so a hit cannot be a
# neighbouring string leaking into the count.

PLAIN = [  # (id, bytes stored verbatim in the array, note)
    ("plain_long", b"the quick brown fox jumps over the lazy dog", "43B prose, no NUL"),
    ("plain_tab", b"f\ti file transfer finished ok", "starts 102,9,105; tab inside"),
    ("plain_short", b"hello", "5B, no NUL"),
    ("plain_short_nul", b"token7\x00", "6B + NUL in array"),
    ("plain_ident", b"api_token_value_for_user", "24B identifier, no spaces"),
    ("plain_url", b"https://example.com/api/v2/items", "URL, no spaces"),
    ("plain_digits", b"build 2026 release candidate number 7", "digits inside prose"),
]
XOR1_KEY = 0x5A
XOR1 = [  # single-byte key stored in the binary, decrypt loop, no enc. NUL
    ("xor1_long", b"attack at dawn from the northern ridge line", False),
    ("xor1_medium", b"secret launch code", False),
    ("xor1_short", b"open sesame", False),
    ("xor1_nul", b"harbor lights guide ships", True),  # encrypted NUL stored
]
XOR_MULTI_KEY = bytes([0x13, 0x7F, 0x42, 0xA5, 0x09, 0xC3, 0x5E, 0x21])
XOR_MULTI = [
    ("xorm_long", b"the vault combination changes every friday night"),
    ("xorm_medium", b"rendezvous at pier nine"),
]
AES_KEY = bytes([43, 126, 21, 22, 40, 174, 210, 166,
                 171, 247, 21, 136, 9, 207, 79, 60])
AES_IV = bytes(range(0x30, 0x40))
AES_CASES = [  # (id, plaintext, mode)
    ("aes_ecb_short", b"BINORYX AES payload recovered", "ecb"),
    ("aes_ecb_long", b"aes ecb plaintext spanning three whole blocks ok", "ecb"),
    ("aes_cbc", b"cbc chained plaintext with iv stored nearby", "cbc"),
]
ABSENT = [  # ciphertext only; key is a function parameter, not in the image
    ("absent_xor", b"this xor text has no key in the binary at all", "xor"),
    ("absent_aes", b"aes text whose key never enters the image", "aes"),
]
CYTHON_STRINGS = [
    "alpha greeting from the module",
    "bravo second known string here",
    "charlie third string for counting",
    "delta fourth entry in the table",
    "echo fifth literal to recover",
    "foxtrot sixth string in the pyx",
    "golf seventh known plaintext",
    "hotel eighth string value here",
    "india ninth literal in module",
    "juliet tenth string to find",
    "kilo eleventh entry recovered",
    "lima twelfth and final string",
]
CYTHON_BYTES_PLAIN = b"f\ti cython bytes literal payload"
CYTHON_BYTES_LITERAL = b"g\tj cython bytes literal stored"
CYTHON_XOR_KEY = 0x37
CYTHON_XOR = b"cython xor payload hidden in bytes"
# AES key/ciphertext as Cython bytes literals (key inside the module).
CYTHON_AES = b"cython aes payload inside module"


def aes_encrypt(key, data, mode, iv=None):
    """AES via openssl CLI (no Python crypto dependency in the harness)."""
    pad = 16 - (len(data) % 16)
    padded = data + bytes([pad]) * pad
    cmd = ["openssl", "enc", "-aes-128-" + mode, "-K", key.hex(),
           "-nopad", "-nosalt"]
    if mode == "cbc":
        cmd += ["-iv", iv.hex()]
    r = subprocess.run(cmd, input=padded, capture_output=True, timeout=60)
    if r.returncode != 0:
        raise SystemExit("openssl failed: " + r.stderr.decode()[-300:])
    return r.stdout


def carr(data):
    return ",".join(str(b) for b in data)


def cpp_fixture():
    """One shared library holding every C++ case, each array referenced by
    an exported function so the data is live and addressed by code."""
    lines = ["// generated by run_strings_bytes.py -- known-plaintext fixture",
             "#include <cstddef>", "#include <cstring>", ""]
    exports = []

    def emit(name, stored, body):
        lines.append("static const unsigned char %s[%d] = {%s};"
                     % (name, len(stored), carr(stored)))
        lines.append('extern "C" long fx_%s(unsigned n) { %s }' % (name, body))
        exports.append(name)

    for cid, text, _ in PLAIN:
        emit(cid, text,
             "long s=0; for (size_t i=0;i<n&&i<sizeof(%s);i++) s+=%s[i]; return s;"
             % (cid, cid))
    lines.append("static const unsigned char xor1_key = %d;" % XOR1_KEY)
    for cid, text, with_nul in XOR1:
        stored = bytes(b ^ XOR1_KEY for b in text + (b"\x00" if with_nul else b""))
        emit(cid, stored,
             "char buf[64]; long s=0; for (size_t i=0;i<sizeof(%s);i++)"
             " buf[i]=(char)(%s[i]^xor1_key);"
             " for (size_t i=0;i<sizeof(%s);i++) s+=buf[i]; return s;"
             % (cid, cid, cid))
    lines.append("static const unsigned char xorm_key[%d] = {%s};"
                 % (len(XOR_MULTI_KEY), carr(XOR_MULTI_KEY)))
    for cid, text in XOR_MULTI:
        stored = bytes(b ^ XOR_MULTI_KEY[i % len(XOR_MULTI_KEY)]
                       for i, b in enumerate(text))
        emit(cid, stored,
             "char buf[80]; long s=0; for (size_t i=0;i<sizeof(%s);i++)"
             " buf[i]=(char)(%s[i]^xorm_key[i%%sizeof(xorm_key)]);"
             " for (size_t i=0;i<sizeof(%s);i++) s+=buf[i]; return s;"
             % (cid, cid, cid))
    lines.append("static const unsigned char aes_key[16] = {%s};" % carr(AES_KEY))
    lines.append("static const unsigned char aes_iv[16] = {%s};" % carr(AES_IV))
    for cid, text, mode in AES_CASES:
        ct = aes_encrypt(AES_KEY, text, mode, AES_IV)
        extra = "aes_iv[i%16]+" if mode == "cbc" else ""
        emit(cid, ct,
             "long s=0; for (size_t i=0;i<sizeof(%s);i++) s+=%s[i]+aes_key[i%%16]+%s0;"
             " return s;" % (cid, cid, extra))
    # Key absent: XOR key arrives as a parameter; AES ciphertext stands alone.
    cid, text, _ = ABSENT[0]
    stored = bytes(b ^ 0x6D for b in text)
    lines.append("static const unsigned char %s[%d] = {%s};"
                 % (cid, len(stored), carr(stored)))
    lines.append('extern "C" long fx_%s(unsigned char k) { char buf[80]; long s=0;'
                 ' for (size_t i=0;i<sizeof(%s);i++) buf[i]=(char)(%s[i]^k);'
                 ' for (size_t i=0;i<sizeof(%s);i++) s+=buf[i]; return s; }'
                 % (cid, cid, cid, cid))
    cid, text, _ = ABSENT[1]
    ct = aes_encrypt(bytes(range(0x90, 0xA0)), text, "ecb")
    emit(cid, ct,
         "long s=0; for (size_t i=0;i<n&&i<sizeof(%s);i++) s+=%s[i]; return s;"
         % (cid, cid))
    # Negative control: random bytes, referenced the same way.  Any
    # decrypted-string claim over these bytes is a false positive.
    rng = random.Random(0xB17E5)
    emit("random_control", bytes(rng.randrange(256) for _ in range(64)),
         "long s=0; for (size_t i=0;i<sizeof(random_control);i++)"
         " s+=random_control[i]; return s;")
    return "\n".join(lines) + "\n"


def pyx_fixture():
    lines = ["# generated by run_strings_bytes.py -- known-string Cython fixture"]
    for i, s in enumerate(CYTHON_STRINGS):
        lines.append("def s%d():" % i)
        lines.append("    return %r" % s)
    # bytes([102, 9, 105, ...]) is a runtime list of ints in Cython: the
    # values become immediates / cached PyLongs, not a byte array in
    # .rodata.  A bytes literal b"..." is stored as data.  Both are
    # measured; they are different recovery problems.
    lines.append("def plain_bytes():")
    lines.append("    return bytes([%s])" % carr(CYTHON_BYTES_PLAIN))
    lines.append("def plain_bytes_literal():")
    lines.append("    return %r" % CYTHON_BYTES_LITERAL)
    enc = bytes(b ^ CYTHON_XOR_KEY for b in CYTHON_XOR)
    lines.append("def xor_payload():")
    lines.append("    data = %r" % enc)
    lines.append("    return bytes(b ^ %d for b in data)" % CYTHON_XOR_KEY)
    ct = aes_encrypt(AES_KEY, CYTHON_AES, "ecb")
    lines.append("def aes_material():")
    lines.append("    key = %r" % AES_KEY)
    lines.append("    ct = %r" % ct)
    lines.append("    return key, ct")
    return "\n".join(lines) + "\n"


def run(cmd, timeout=300, **kw):
    try:
        return subprocess.run(cmd, capture_output=True, text=True,
                              timeout=timeout, **kw)
    except (FileNotFoundError, subprocess.TimeoutExpired) as e:
        class T:
            returncode, stdout, stderr = 127, "", str(e)
        return T()


def found(text, output):
    """Plaintext present as a readable string (raw or C-escaped tab)."""
    t = text.decode("latin-1").rstrip("\x00")
    return t in output or t.replace("\t", "\\t") in output


def decompile(engine, binary, work, tag):
    out = os.path.join(work, tag + ".c")
    r = run([engine, "-i", binary, "-o", out, "--json"], timeout=180)
    if r.returncode != 0:
        return "", {"error": r.stderr[-300:]}
    src = open(out, encoding="utf-8", errors="replace").read()
    try:
        report = json.loads(r.stdout)
    except ValueError:
        report = {}
    return src, report


def ghidra_strings(binary, work):
    """Defined strings Ghidra recovers from the same binary (headless)."""
    headless = shutil.which("analyzeHeadless")
    if not headless and os.environ.get("GHIDRA_INSTALL_DIR"):
        cand = os.path.join(os.environ["GHIDRA_INSTALL_DIR"], "support",
                            "analyzeHeadless")
        headless = cand if os.path.isfile(cand) else None
    if not headless:
        return None
    script_dir = tempfile.mkdtemp(prefix="ghidra_scripts_")  # Ghidra rejects path elements starting with "."
    os.makedirs(script_dir, exist_ok=True)
    with open(os.path.join(script_dir, "DumpStrings.java"), "w") as f:
        f.write(
            "import ghidra.app.script.GhidraScript;\n"
            "import ghidra.program.model.data.StringDataType;\n"
            "import ghidra.program.model.listing.Data;\n"
            "import ghidra.program.model.listing.DataIterator;\n"
            "public class DumpStrings extends GhidraScript {\n"
            "  public void run() throws Exception {\n"
            "    DataIterator it = currentProgram.getListing()"
            ".getDefinedData(true);\n"
            "    while (it.hasNext()) { Data d = it.next();\n"
            "      Object v = d.getValue();\n"
            "      if (v instanceof String) println(\"STR:\" + v);\n"
            "    }\n  }\n}\n")
    proj = tempfile.mkdtemp(prefix="ghidra_proj_")
    # Ghidra also rejects an import path with a "."-prefixed element.
    local = os.path.join(proj, os.path.basename(binary))
    shutil.copyfile(binary, local)
    binary = local
    r = run([headless, proj, "p", "-import", binary, "-scriptPath", script_dir,
             "-postScript", "DumpStrings.java", "-deleteProject"],
            timeout=600)
    strs = [ln.split("STR:", 1)[1] for ln in (r.stdout + r.stderr).splitlines()
            if "STR:" in ln]
    return strs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", default=os.path.join(ROOT, "build", "binoryx"))
    ap.add_argument("--python", default=sys.executable,
                    help="interpreter with Cython for the Cython leg")
    ap.add_argument("--ghidra", action="store_true")
    ap.add_argument("--json", default=None)
    ap.add_argument("--keep", default=None, help="keep fixture dir here")
    args = ap.parse_args()

    results = {"cases": []}

    def record(group, cid, text, output, note=""):
        ok = found(text, output)
        results["cases"].append({"group": group, "id": cid, "recovered": ok,
                                 "note": note})
        print("  %-10s %-16s %s %s" % (group, cid, "YES" if ok else "no ", note))
        return ok

    work = args.keep or tempfile.mkdtemp(prefix="strings_bytes_")
    os.makedirs(work, exist_ok=True)
    print("work dir:", work)

    # ---- C++ fixture -----------------------------------------------------
    src = os.path.join(work, "fixture.cpp")
    open(src, "w").write(cpp_fixture())
    so = os.path.join(work, "fixture_cpp.so")
    cxx = shutil.which("g++") or shutil.which("c++")
    r = run([cxx, "-shared", "-fPIC", "-O1", "-fno-sanitize=all", src, "-o", so])
    if r.returncode != 0:
        raise SystemExit("g++ failed: " + r.stderr[-400:])
    out, report = decompile(args.engine, so, work, "cpp_rec")
    if not out:
        raise SystemExit("decompile failed: %s" % report)
    print("C++ fixture (g++ -O1, %d bytes):" % os.path.getsize(so))
    for cid, text, note in PLAIN:
        record("a_plain", cid, text, out, note)
    for cid, text, with_nul in XOR1:
        record("b_xor1", cid, text, out, "enc NUL" if with_nul else "no enc NUL")
    for cid, text in XOR_MULTI:
        record("b_xorm", cid, text, out, "8-byte key in binary")
    for cid, text, mode in AES_CASES:
        record("b_aes", cid, text, out, mode + ", key in binary")
    for cid, text, kind in ABSENT:
        record("d_absent", cid, text, out,
               kind + " key NOT in binary (recovery = brute force / impossible)")
    # False-positive control: decrypted-string claims in the whole output.
    claims = [ln.strip() for ln in out.splitlines() if "decrypted_" in ln]
    results["decrypted_claim_lines"] = claims
    print("  decrypted_* claim lines: %d" % len(claims))
    for ln in claims:
        print("    " + ln[:160])

    # pwntools cross-check when available: plaintext really is / is not in
    # the image, so a miss is the decompiler's, not the fixture's.
    try:
        from pwn import ELF  # noqa
        blob = open(so, "rb").read()
        results["pwntools"] = {
            "plain_in_image": sum(1 for _, t, _ in PLAIN if t.rstrip(b"\0") in blob),
            "xor1_plain_in_image": sum(1 for _, t, _ in XOR1 if t in blob),
            "aes_plain_in_image": sum(1 for _, t, _ in AES_CASES if t in blob),
        }
        print("  pwntools/image check:", results["pwntools"])
    except ImportError:
        results["pwntools"] = "not available in this interpreter"

    if args.ghidra:
        strs = ghidra_strings(so, work)
        if strs is None:
            results["ghidra"] = "analyzeHeadless not found"
        else:
            joined = "\n".join(strs)
            groups = [("a_plain", [t for _, t, _ in PLAIN]),
                      ("b_xor1", [t for _, t, _ in XOR1]),
                      ("b_xorm", [t for _, t, _ in XOR_MULTI]),
                      ("b_aes", [t for _, t, _ in AES_CASES]),
                      ("d_absent", [t for _, t, _ in ABSENT])]
            results["ghidra"] = {
                "defined_strings": len(strs),
                "recovered": {g: sum(1 for t in ts if found(t, joined))
                              for g, ts in groups},
            }
            print("  Ghidra defined strings:", results["ghidra"])

    # ---- Cython fixture --------------------------------------------------
    pyx = os.path.join(work, "strmod.pyx")
    open(pyx, "w").write(pyx_fixture())
    chk = run([args.python, "-c", "import Cython; print(Cython.__version__)"])
    if chk.returncode != 0:
        results["cython"] = "SKIPPED: no Cython in %s" % args.python
        print("Cython leg SKIPPED (no Cython in %s)" % args.python)
    else:
        cfile = os.path.join(work, "strmod.c")
        r = run([args.python, "-m", "cython", "-3", pyx, "-o", cfile])
        if r.returncode != 0:
            raise SystemExit("cython failed: " + r.stderr[-400:])
        import glob
        import sysconfig
        cands = [sysconfig.get_paths()["include"]]
        q = run([args.python, "-c",
                 "import sysconfig;print(sysconfig.get_paths()['include'])"])
        if q.returncode == 0:
            cands.insert(0, q.stdout.strip())
        cands += glob.glob(os.path.expanduser(
            "~/.local/share/uv/python/*/include/python3.*"))
        cands.append("/usr/include/python3.12")
        pyinc = next((c for c in cands
                      if os.path.isfile(os.path.join(c, "Python.h"))), None)
        if pyinc is None:
            raise SystemExit("Python.h not found in %r" % (cands,))
        cso = os.path.join(work, "strmod.so")
        r = run([shutil.which("gcc") or "cc", "-shared", "-fPIC", "-O1",
                 "-fno-sanitize=all", "-I" + pyinc, cfile, "-o", cso])
        if r.returncode != 0:
            raise SystemExit("gcc failed: " + r.stderr[-400:])
        out, report = decompile(args.engine, cso, work, "cython_rec")
        print("Cython fixture (Cython %s, %d bytes):"
              % (chk.stdout.strip(), os.path.getsize(cso)))
        n = 0
        for i, s in enumerate(CYTHON_STRINGS):
            n += record("c_cython", "pyx_s%d" % i, s.encode(), out)
        print("  pyx strings recovered: %d/%d" % (n, len(CYTHON_STRINGS)))
        record("c_cython", "bytes_list", CYTHON_BYTES_PLAIN, out,
               "bytes([102,9,105,...]) runtime int list")
        record("c_cython", "bytes_literal", CYTHON_BYTES_LITERAL, out,
               'b"g\\tj ..." stored literal')
        record("b_cython", "xor_payload", CYTHON_XOR, out, "key in pyx")
        record("b_cython", "aes_payload", CYTHON_AES, out,
               "AES key+ct as bytes literals")
        if args.ghidra:
            strs = ghidra_strings(cso, work)
            if strs is not None:
                joined = "\n".join(strs)
                g = sum(1 for s in CYTHON_STRINGS if found(s.encode(), joined))
                results.setdefault("ghidra", {})["cython_pyx"] = \
                    "%d/%d" % (g, len(CYTHON_STRINGS))
                print("  Ghidra pyx strings: %d/%d (defined strings %d)"
                      % (g, len(CYTHON_STRINGS), len(strs)))

    # ---- summary ---------------------------------------------------------
    print("\nSummary by group:")
    groups = {}
    for c in results["cases"]:
        g = groups.setdefault(c["group"], [0, 0])
        g[1] += 1
        g[0] += 1 if c["recovered"] else 0
    for g in sorted(groups):
        print("  %-10s %d/%d" % (g, groups[g][0], groups[g][1]))
    results["summary"] = {g: "%d/%d" % tuple(v) for g, v in groups.items()}
    if args.json:
        json.dump(results, open(args.json, "w"), indent=2)
    return 0


if __name__ == "__main__":
    sys.exit(main())
