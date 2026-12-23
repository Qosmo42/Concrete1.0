"""Compare this package with the Python package purl-ecma427 on random PURL strings.

Usage, from the repository root (after npm run build):
    uv run --no-project --with-editable ../purl-ecma427 python -I scripts/differential.py 20000
"""

import json
import random
import subprocess
import sys

from purl_ecma427 import PurlError, parse

ATOMS = [
    "pkg:", "PKG:", "pkg://", "pypi/", "npm/", "maven/", "git/", "github/", "golang/", "generic/", "deb/", "swift/",
    "cpan/", "mlflow/", "chrome-extension/", "x-type/", "/", "//", "@", "?", "#", "=", "&", "%", "%2F", "%40", "%20",
    "%C3%A4", "%FF", "%3A", ":", "::", ".", "..", "-", "_", "~", "+", ",", " ", "a", "B", "Django_Rest.Framework",
    "@babel", "core", "1.0", "a=b", "Arch=x", "repository_url=https://x.databricks.com/y", "ä", "\U0001f600",
    "\x00", "uuid=1", "checksum=sha1:a,sha256:b", "١", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "otp/", "#SRC/X", "%0A", "%D9%A1", "repository_url=adb-1.azuredatabricks.net", "repository_url=http://[x",
    "repository_url=https://u@X.Databricks.com:1/", "A=", "a=", "\u212a", "%2F%2F", "cpan/", "lc/",
    "%EA%9F%8C", "%EA%9F%8E", "%C6%9B", "%CE%A3", "\u03a3", "\u0295", "%C4%B0", "\u0130", "%C3%9F", "luarocks/",
]

NODE = r"""
import { readFileSync } from "node:fs";
import { parse, PurlError } from "./dist/index.js";
const inputs = JSON.parse(readFileSync(0, "utf8"));
const out = inputs.map((s) => [true, false].map((strict) => {
  try { return parse(s, { strict }).toString(); }
  catch (e) { if (!(e instanceof PurlError)) throw e; return null; }
}));
process.stdout.write(JSON.stringify(out));
"""


def python(text, strict):
    try:
        return str(parse(text, strict=strict))
    except PurlError:
        return None


def main():
    count = int(sys.argv[1]) if len(sys.argv) > 1 else 10000
    rng = random.Random(427)
    inputs = []
    for _ in range(count):
        parts = [rng.choice(["pkg:", "pkg:", "PKG:", ""])] + [rng.choice(ATOMS) for _ in range(rng.randint(1, 12))]
        inputs.append("".join(parts))
    js = json.loads(subprocess.run(["node", "--input-type=module", "-e", NODE], input=json.dumps(inputs),
                                   capture_output=True, text=True, check=True).stdout)
    mismatches = valid = 0
    for text, (js_strict, js_lenient) in zip(inputs, js):
        for label, strict, got in (("strict", True, js_strict), ("lenient", False, js_lenient)):
            want = python(text, strict)
            valid += want is not None
            if want != got:
                mismatches += 1
                if mismatches <= 10:
                    print(f"{label} {text!r}\n  python: {want!r}\n  js:     {got!r}")
    print(f"{len(inputs)} strings ({valid} valid results), {mismatches} mismatches")
    sys.exit(1 if mismatches else 0)


main()
