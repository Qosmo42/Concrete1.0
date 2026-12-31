#!/usr/bin/env python3
"""End-to-end pipeline test: Python -> Cython -> obfuscated C -> binary -> decompile.

The point is to check the engine against the realistic worst case: a Cython module
whose generated C has been obfuscated before it was compiled.

  1. cythonize tests/cython/mod.pyx into C;
  2. obfuscate that C — integer literals become XOR pairs (which the
     optimiser folds, so behaviour cannot change), and encrypted payloads are
     appended: an XOR blob with its decryption loop, and an AES-128 key +
     ECB ciphertext planted between deterministic random data, so the key is
     surrounded by random-looking bytes on both sides;
  3. compile the obfuscated C for x86-64 and for aarch64-linux-android;
  4. decompile it and check that the module still imports and behaves, that the
     engine recovers the encrypted strings with their key, and that the
     reconstructed C compiles back for the same target.

SPDX-License-Identifier: MIT
"""

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
ZIG = [sys.executable, "-m", "ziglang"]
def _pyinc():
    import sysconfig
    for cand in (sysconfig.get_paths().get("include"),
                 os.path.join(sys.prefix, "include",
                              "python%d.%d" % (sys.version_info[0], sys.version_info[1])),
                 "/usr/local/include/python3.12"):
        if cand and os.path.isfile(os.path.join(cand, "Python.h")):
            return cand
    raise SystemExit("Python.h not found (sysconfig include, venv, /usr/local)")


PYINC = _pyinc()
KEY = 0x5A


def run(cmd, timeout=300, **kw):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, **kw)
    except subprocess.TimeoutExpired:
        class T:
            returncode, stdout, stderr = 124, "", "timeout"
        return T()


def obfuscate(csrc: str):
    """Mask integer literals and add an XOR-encrypted data blob.

    Only transformations that are valid in every C context are applied: integer
    literals become XOR pairs (the optimiser folds them, so behaviour cannot
    change), and a self-contained encrypted blob plus its decryption loop is
    appended so the engine has real encrypted data to recover.
    """
    n_int = 0

    # Mask integer literals outside strings, character literals and comments;
    # doing it with a regex corrupts string contents and breaks the module.
    out = []
    i, n = 0, len(csrc)
    while i < n:
        c = csrc[i]
        if c == '"' or c == "'":
            j = i + 1
            while j < n:
                if csrc[j] == "\\":
                    j += 2
                    continue
                if csrc[j] == c:
                    j += 1
                    break
                j += 1
            out.append(csrc[i:j])
            i = j
        elif csrc.startswith("//", i):
            j = csrc.find("\n", i)
            j = n if j < 0 else j
            out.append(csrc[i:j])
            i = j
        elif csrc.startswith("/*", i):
            j = csrc.find("*/", i)
            j = n if j < 0 else j + 2
            out.append(csrc[i:j])
            i = j
        elif c.isdigit() and (i == 0 or not (csrc[i - 1].isalnum() or csrc[i - 1] in "._")):
            j = i
            while j < n and (csrc[j].isalnum() or csrc[j] == "."):
                j += 1
            tok = csrc[i:j]
            if len(tok) >= 2 and tok.isdigit() and tok not in ("0", "1"):
                n_int += 1
                out.append("((%s) ^ 0x%X ^ 0x%X)" % (tok, KEY, KEY))
            else:
                out.append(tok)
            i = j
        else:
            out.append(c)
            i += 1
    csrc = "".join(out)

    plaintext = b"BINORYX: obfuscated Cython module"
    enc = ",".join(str(b ^ KEY) for b in plaintext)
    blob = """
/* --- encrypted payload appended by the obfuscation pipeline --- */
static const unsigned char __obf_blob[%d] = { %s };
long fx_obf_payload(void)
{
    char buf[%d];
    int i;
    int sum = 0;
    for (i = 0; i < %d; i++) buf[i] = (char)(__obf_blob[i] ^ 0x%02X);
    buf[%d] = 0;
    for (i = 0; i < %d; i++) sum = sum + buf[i];
    return sum;
}
""" % (len(plaintext), enc, len(plaintext) + 1, len(plaintext), KEY, len(plaintext),
       len(plaintext))
    # AES-128 payload: FIPS-197 example key, plaintext
    # "BINORYX AES payload recovered" (29 bytes) PKCS#7-padded to 32 and
    # ECB-encrypted (ciphertext pinned; generated once with OpenSSL).
    # The key sits between a random blob and its own ciphertext, so byte
    # statistics and boundedness alone cannot identify it -- only
    # known-plaintext verification can.
    import random as _random
    rng = _random.Random(0xAE5)
    rand_before = ",".join(str(rng.randrange(256)) for _ in range(256))
    rand_after = ",".join(str(rng.randrange(256)) for _ in range(256))
    aes_blob = """
/* --- AES payload appended by the obfuscation pipeline --- */
static const unsigned char __obf_rand_before[256] = { %s };
static const unsigned char __obf_aes_key[16] = {
    43,126,21,22,40,174,210,166,171,247,21,136,9,207,79,60 };
static const unsigned char __obf_aes_ct[32] = {
    12,212,215,212,23,85,43,116,100,50,130,31,105,168,54,176,
    12,41,158,230,148,190,203,236,89,72,68,18,216,38,94,143 };
static const unsigned char __obf_rand_after[256] = { %s };
long fx_aes_payload(void)
{
    int i;
    int sum = 0;
    for (i = 0; i < 256; i++) sum = sum + __obf_rand_before[i] + __obf_rand_after[i];
    for (i = 0; i < 16; i++) sum = sum + __obf_aes_key[i];
    for (i = 0; i < 32; i++) sum = sum + __obf_aes_ct[i];
    return sum;
}
""" % (rand_before, rand_after)
    return csrc + blob + aes_blob, len(plaintext), n_int


def build(cfile, out, target, preprocess):
    if not preprocess:
        return run(ZIG + ["cc", "-target", target, "-shared", "-fPIC", "-fno-sanitize=all",
                          "-O0", "-I" + PYINC, cfile, "-o", out])
    pp = cfile.replace(".c", ".i")
    r = run(ZIG + ["cc", "-target", "x86_64-linux-gnu", "-E", "-I" + PYINC, cfile, "-o", pp])
    if r.returncode != 0:
        return r
    src = open(pp, encoding="utf-8", errors="replace").read().replace("__float128", "long double")
    open(pp, "w", encoding="utf-8").write(src)
    obj = cfile.replace(".c", ".o")
    r = run(ZIG + ["cc", "-target", target, "-nostdlib", "-fPIC", "-fno-sanitize=all",
                   "-O0", "-c", pp, "-o", obj])
    if r.returncode != 0:
        return r
    return run(ZIG + ["cc", "-target", target, "-shared", "-nostdlib", "-fPIC", obj, "-o", out])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", default=os.path.join(ROOT, "build", "binoryx"))
    ap.add_argument("--json", default=os.path.join(ROOT, "benchmarks", "results",
                                                   "obfuscated_cython.json"))
    args = ap.parse_args()

    checks = {"pass": 0, "fail": 0}
    report = {"targets": []}
    with tempfile.TemporaryDirectory() as work:
        src_c = os.path.join(work, "mod.c")
        r = run([sys.executable, "-m", "cython", "-3", os.path.join(HERE, "mod.pyx"),
                 "-o", src_c])
        if r.returncode != 0:
            print("cythonize failed:", r.stderr[-300:])
            return 1

        plain = open(src_c, encoding="utf-8", errors="replace").read()
        obf, n_str, n_int = obfuscate(plain)
        obf_c = os.path.join(work, "mod_obf.c")
        open(obf_c, "w", encoding="utf-8").write(obf)
        report["strings_encrypted"] = n_str
        report["integers_masked"] = n_int

        for label, target, preprocess in (
            ("x86_64-linux-gnu", "x86_64-linux-gnu", False),
            ("aarch64-linux-android", "aarch64-linux-android", True),
        ):
            entry = {"target": label}
            so = os.path.join(work, "obf_%s.so" % label.replace("-", "_"))
            b = build(obf_c, so, target, preprocess)
            entry["built"] = b.returncode == 0
            if not entry["built"]:
                entry["build_error"] = b.stderr[-300:]
                checks["fail"] += 1
                report["targets"].append(entry)
                continue

            # The obfuscated module must still work (x86-64 only: same host).
            if label.startswith("x86_64"):
                imp = run([sys.executable, "-c",
                           "import importlib.util as u, sys;"
                           "s=u.spec_from_file_location('mod','%s');"
                           "m=u.module_from_spec(s); s.loader.exec_module(m);"
                           "print(m.add_ints(2,3), m.greet('x'))" % so])
                entry["module_runs"] = imp.returncode == 0
                entry["module_output"] = imp.stdout.strip()
                checks["pass" if imp.returncode == 0 else "fail"] += 1

            rec = os.path.join(work, "rec_%s.c" % label.replace("-", "_"))
            d = run([args.engine, "-i", so, "-o", rec, "--json"])
            if d.returncode != 0:
                entry["decompiled"] = False
                checks["fail"] += 1
                report["targets"].append(entry)
                continue
            rep = json.loads(d.stdout)
            entry["decompiled"] = True
            entry["functions"] = rep["stats"]["functions_total"]
            entry["complete"] = rep["stats"]["functions_complete"]
            entry["coverage"] = round(rep["stats"]["coverage"], 4)
            checks["pass"] += 1

            text = open(rec, encoding="utf-8", errors="replace").read()
            entry["recovered_strings"] = len(re.findall(r"XOR 0x[0-9a-f]+", text))
            entry["keys"] = sorted(set(re.findall(r"XOR (0x[0-9a-f]{2})", text)))
            checks["pass" if entry["recovered_strings"] else "fail"] += 1
            entry["xor_plaintext"] = "BINORYX: obfuscated Cython module" in text
            checks["pass" if entry["xor_plaintext"] else "fail"] += 1

            # AES: exactly the planted key, byte-exact, and verified against
            # its ciphertext (the random neighbours must not be candidates).
            planted = [43,126,21,22,40,174,210,166,171,247,21,136,9,207,79,60]
            cands = [[int(x) for x in re.findall(r"\d+", body)]
                     for body in re.findall(r"aes_key_[0-9a-f]+\[\d+\] = \{([^}]*)\}", text)]
            entry["aes_candidates"] = len(cands)
            entry["aes_key_recovered"] = planted in cands
            entry["aes_verified_plaintext"] = \
                'verified: decrypts nearby ciphertext to "BINORYX AES payload recovered"' in text
            checks["pass" if entry["aes_key_recovered"] else "fail"] += 1
            checks["pass" if entry["aes_verified_plaintext"] else "fail"] += 1

            rb = os.path.join(work, "rec_%s.so" % label.replace("-", "_"))
            if not preprocess:
                rr = run(ZIG + ["cc", "-target", target, "-shared", "-fPIC",
                                "-fno-sanitize=all", "-O0", rec, "-o", rb])
            else:
                pp = rec.replace(".c", ".i")
                r1 = run(ZIG + ["cc", "-target", "x86_64-linux-gnu", "-E", rec, "-o", pp])
                r2 = run(ZIG + ["cc", "-target", target, "-nostdlib", "-fPIC",
                                "-fno-sanitize=all", "-O0", "-c", pp, "-o",
                                rec.replace(".c", ".o")]) if r1.returncode == 0 else r1
                rr = run(ZIG + ["cc", "-target", target, "-shared", "-nostdlib", "-fPIC",
                                rec.replace(".c", ".o"), "-o", rb]) if r2.returncode == 0 else r2
            entry["recompiles"] = rr.returncode == 0
            if not entry["recompiles"]:
                entry["compile_error"] = rr.stderr[-300:]
            checks["pass" if entry["recompiles"] else "fail"] += 1
            report["targets"].append(entry)

    report["checks"] = checks
    os.makedirs(os.path.dirname(args.json), exist_ok=True)
    json.dump(report, open(args.json, "w"), indent=2)

    print("\nCython -> obfuscated C -> binary -> decompile")
    print("  obfuscation: %d strings encrypted, %d integer literals masked"
          % (report["strings_encrypted"], report["integers_masked"]))
    for e in report["targets"]:
        if not e.get("built"):
            print("  %-24s BUILD FAILED %s" % (e["target"], e.get("build_error", "")[-120:]))
            continue
        print("  %-24s %3d/%3d funcs cov %5.1f%%  strings=%d keys=%s recompiles=%s runs=%s"
              % (e["target"], e.get("complete", 0), e.get("functions", 0),
                 e.get("coverage", 0) * 100, e.get("recovered_strings", 0),
                 ",".join(e.get("keys", [])) or "-", e.get("recompiles"),
                 e.get("module_runs", "-")))
        print("  %-24s xor_plaintext=%s aes_candidates=%s aes_key=%s aes_verified=%s"
              % ("", e.get("xor_plaintext"), e.get("aes_candidates"),
                 e.get("aes_key_recovered"), e.get("aes_verified_plaintext")))
    print("  checks: %d passed, %d failed" % (checks["pass"], checks["fail"]))
    return 0 if checks["fail"] == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
