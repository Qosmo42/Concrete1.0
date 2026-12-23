"""Deterministic Python 3.12 function archives. No cloud SDK calls."""

import sys, os, subprocess, zipfile, hashlib, json, platform
from pathlib import Path
from importlib.metadata import distribution

ROOT = Path(__file__).resolve().parents[1]
NAMES = ["api_handler", "file_coordinator", "data_processor", "email_notifier"]
LAYER_BYTES = 198437963
LAYER_SHA = "ed2081b064f2d9503800625c8f778131e7c146d1abfaccf47ca7d4bbabae8a57"


def layer_size(path):
    with zipfile.ZipFile(path) as z:
        if z.testzip():
            raise ValueError("Bad layer archive")
        return sum(i.file_size for i in z.infolist())


def check_size(size, layer):
    if size + layer >= 250 * 1024 * 1024:
        raise ValueError("Uncompressed layer and function exceed Lambda budget")


def files(name):
    backend = ROOT / "backend"
    parts = {"handler.py": (backend / "lambdas" / name / "handler.py").read_bytes()}
    heavy = name in ("file_coordinator", "data_processor")
    for f in (backend / "shared").glob("*.py"):
        if not heavy and f.stem in (
            "pipeline",
            "schema_engine",
            "quarantine",
            "certificate",
            "anomaly_engine",
        ):
            continue
        if name == "email_notifier" and f.stem in (
            "transfer",
            "parsers",
            "rule_engine",
            "scoring",
            "http_utils",
        ):
            continue
        parts["shared/" + f.name] = f.read_bytes()
    deps = {}
    if heavy:
        for line in (backend / "requirements-lambda.txt").read_text().splitlines():
            key, v = line.split("==")
            dist = distribution(key)
            if dist.version != v:
                raise RuntimeError("Install the pinned dependencies first")
            deps[key] = v
            for f in dist.files:
                rel = f.as_posix()
                if rel.endswith(".py") and rel.split("/")[0] in ("openpyxl", "et_xmlfile", "defusedxml"):
                    parts[rel] = dist.locate_file(f).read_bytes()
                if ".dist-info/" in rel and "license" in rel.lower() and ".." not in rel:
                    parts[rel] = dist.locate_file(f).read_bytes()
    parts["dependencies.json"] = json.dumps(deps, sort_keys=True).encode()
    return parts


def package(folder):
    if sys.version_info[:2] != (3, 12) or platform.machine().lower() not in ("amd64", "x86_64"):
        raise RuntimeError("Use Python 3.12 x86_64")
    folder.mkdir(exist_ok=True, parents=True)
    record = {}
    for name in NAMES:
        target = folder / (name + ".zip")
        with zipfile.ZipFile(target, "w") as z:
            for rel, data in sorted(files(name).items()):
                info = zipfile.ZipInfo(rel, (2026, 1, 1, 0, 0, 0))
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                z.writestr(
                    info,
                    data.replace(b"\r\n", b"\n"),
                    compress_type=zipfile.ZIP_DEFLATED,
                    compresslevel=9,
                )
        with zipfile.ZipFile(target) as z:
            names = z.namelist()
            assert z.testzip() == None and {
                "handler.py",
                "shared/__init__.py",
                "dependencies.json",
            } <= set(names)
            assert all(
                ".." not in n
                and not n.startswith("/")
                and (n.endswith(".py") or n == "dependencies.json" or "license" in n.lower())
                for n in names
            )
            size = sum(x.file_size for x in z.infolist())
            check_size(size, LAYER_BYTES)
        if target.stat().st_size >= 15000000:
            raise ValueError("Practical size target exceeded")
        record[name] = dict(
            bytes=target.stat().st_size,
            expanded=size,
            combined_reference=size + LAYER_BYTES,
            sha256=hashlib.sha256(target.read_bytes()).hexdigest(),
        )
        print(name, record[name], flush=True)
    (folder / "checksums.json").write_bytes((json.dumps(record, indent=2) + "\n").encode())
    return record


def smoke(folder):
    code = """
import sys,time,json
t=time.perf_counter()
sys.path.insert(0,sys.argv[1])
from handler import lambda_handler
name=sys.argv[2]
if name in ('api_handler','email_notifier'):
 assert not set(['numpy','pandas','pyarrow','openpyxl']) & sys.modules.keys()
else:
 import openpyxl,pyarrow
 assert '.zip' in openpyxl.__file__
if name=='api_handler':
 result=lambda_handler(dict(version='2.0',rawPath='/health',requestContext={'http':{'method':'GET'}}),None)
 assert result['statusCode']==200 and json.loads(result['body'])['region']=='ap-south-1'
else:
 assert lambda_handler({'Records':[]},None)=={'batchItemFailures':[]}
 assert lambda_handler({'Records':[{'body':'bad','messageId':'retry'}]},None)=={'batchItemFailures':[{'itemIdentifier':'retry'}]}
import psutil
print('PASS',name,'seconds',round(time.perf_counter()-t,3),'RSS MiB',round(psutil.Process().memory_info().rss/1048576,2))
"""
    for name in NAMES:
        subprocess.run(
            [sys.executable, "-I", "-c", code, str((folder / (name + ".zip")).resolve()), name],
            check=True,
            env=dict(os.environ, DG_LOCAL="1", AWS_EC2_METADATA_DISABLED="true"),
        )


if __name__ == "__main__":
    out = ROOT / "build"
    package(out)
    if "--test" in sys.argv:
        smoke(out)
