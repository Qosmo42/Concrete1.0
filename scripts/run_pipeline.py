#!/usr/bin/env python
"""Deterministic driver for the five skills (used by the orchestrator agent, or by hand / CI).

  python scripts/run_pipeline.py --model-dir examples/synthetic-model/Synthetic.SemanticModel --out C:/pbv-poc/synth --name Synthetic-Validacion
  python scripts/run_pipeline.py --pbip "C:/path/Model.pbip" --out C:/pbv-poc/model [--config cfg.json]
  python scripts/run_pipeline.py --desktop --pid 1234 --out C:/pbv-poc/model --dax-server localhost:PORT --dax-database GUID
  python scripts/run_pipeline.py --workspace "<workspace>" --model "<model>" --tenant <domain> --out C:/pbv-poc/model   # published model (read-only)

Stages: 0 fetch (published models only) -> 1 model-inspector -> 2 measure-catalog -> 3 validation-model -> 4 validation-report -> 5 validation-tester.
Stop criteria: blocked manifest (exit 2), ambiguous Desktop instance (exit 3, candidates on stdout), any stage failure.
Re-running with the same inputs rewrites the output folder (only if it carries the .pbv-generated marker) and the
generated ids are deterministic, so no duplicates or half-written artifacts are left behind.
Intermediate artifacts live in <out>/../_pbv-work/<name>/ (outside the PBIP) and are copied to <out>/artifacts/.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from pbv import __version__, TEMPLATE_VERSION, common  # noqa: E402


def run(stage: str, script: str, *a: str, log: str) -> subprocess.CompletedProcess:
    cmd = [sys.executable, os.path.join(HERE, script), *a]
    common.log_line(log, stage, "start", cmd=[os.path.basename(script)] + [x for x in a if not os.path.isabs(x)][:6])
    env = dict(os.environ, PYTHONIOENCODING="utf-8")
    p = subprocess.run(cmd, capture_output=True, env=env)
    out, err = p.stdout.decode("utf-8", "replace"), p.stderr.decode("utf-8", "replace")
    common.log_line(log, stage, f"exit={p.returncode}", stdout=out.strip()[-400:], stderr=err.strip()[-300:])
    p.out, p.err = out, err  # type: ignore[attr-defined]
    return p


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pbip")
    ap.add_argument("--model-dir")
    ap.add_argument("--desktop", action="store_true")
    ap.add_argument("--pid", type=int)
    ap.add_argument("--workspace", help="published model: workspace name or GUID (needs --model and an 'az login' session)")
    ap.add_argument("--model", help="published model: semantic model name or GUID")
    ap.add_argument("--tenant", help="tenant domain/GUID of the az session (published models)")
    ap.add_argument("--az", help="path to the Azure CLI executable (published models)")
    ap.add_argument("--ca-bundle", help="PEM with the CAs to trust behind a TLS-inspecting proxy; verification stays ON (published models)")
    ap.add_argument("--config")
    ap.add_argument("--out", required=True, help="NEW project folder (short path recommended on Windows)")
    ap.add_argument("--name", help="base name of the generated project")
    ap.add_argument("--initial-metric")
    ap.add_argument("--page-size", help="page size WxH keeping the layout's aspect ratio (default 1280x720; e.g. 1920x1080)")
    ap.add_argument("--dax-server")
    ap.add_argument("--dax-database")
    ap.add_argument("--dax-target", choices=["source", "generated"], default="source")
    ap.add_argument("--dax-sample", type=int, default=20)
    args = ap.parse_args()

    out = os.path.abspath(args.out)
    # deepest generated file is ~115 chars below the project root (pages/<20>/visuals/<20>/visual.json + names)
    if len(out) + len(args.name or os.path.basename(out)) + 125 > 250:
        print(f"STOP: output path too long ({len(out)} chars). Power BI/PBIR/TMDL break above ~260 chars (WinError 206). "
              "Use a short folder such as C:/Users/<user>/pbv-poc/<name>.", file=sys.stderr)
        return 1
    work = os.path.join(os.path.dirname(out), "_pbv-work", os.path.basename(out))
    os.makedirs(work, exist_ok=True)
    log = os.path.join(work, "run-log.jsonl")
    open(log, "w").close()

    src = []
    fetched = None
    if args.workspace or args.model:
        if not (args.workspace and args.model):
            print("--workspace and --model go together", file=sys.stderr)
            return 1
        fdir = os.path.join(work, "00-fetch")
        fa = ["--workspace", args.workspace, "--model", args.model, "--out", fdir]
        for flag, val in (("--tenant", args.tenant), ("--az", args.az), ("--ca-bundle", args.ca_bundle)):
            if val:
                fa += [flag, val]
        pf = run("0-fetch", "fetch_published.py", *fa, log=log)
        res_path = os.path.join(fdir, "fetch-result.json")
        fr = common.read_json(res_path) if os.path.exists(res_path) else {}
        if pf.returncode != 0:
            mode = fr.get("mode", "blocked")
            why = fr.get("reason") or (pf.err or pf.out).strip()[-300:]
            print(f"STOP ({mode}): {why}", file=sys.stderr)
            if mode == "no-formulas":
                print("The published model is visible but its definition cannot be read with this account. A report that only shows names and values "
                      "(composite model) is not generated by this pipeline yet; ask the model owner for write access, or point --pbip / --model-dir at its PBIP.",
                      file=sys.stderr)
            return pf.returncode or 2
        fetched = fr
        src = ["--model-dir", fr["semanticModelDir"]]
    elif args.pbip:
        src = ["--pbip", args.pbip]
    elif args.model_dir:
        src = ["--model-dir", args.model_dir]
    elif args.desktop:
        src = ["--desktop"] + (["--pid", str(args.pid)] if args.pid else [])
    else:
        print("Provide --pbip, --model-dir, --desktop or --workspace/--model", file=sys.stderr)
        return 1
    cfg = ["--config", args.config] if args.config else []

    p = run("1-inspect", "inspect_model.py", *src, *cfg, "--out", os.path.join(work, "01-inspect"), log=log)
    if p.returncode == 3:
        sys.stdout.write(p.out)  # candidates for the human to choose from
        return 3
    manifest = os.path.join(work, "01-inspect", "model-manifest.json")
    if p.returncode != 0:
        print(p.out or p.err, file=sys.stderr)
        print(f"STOP: model-inspector exit {p.returncode}. See {manifest} (compatibility.findings).", file=sys.stderr)
        return p.returncode
    p = run("2-catalog", "build_catalog.py", "--manifest", manifest, *cfg, "--out", os.path.join(work, "02-catalog"), log=log)
    if p.returncode:
        print(p.err or p.out, file=sys.stderr)
        return p.returncode
    catalog = os.path.join(work, "02-catalog", "measures-catalog.json")
    name = ["--name", args.name] if args.name else []
    p = run("3-model", "build_validation_model.py", "--manifest", manifest, "--catalog", catalog, "--out", out, *name, log=log)
    if p.returncode:
        print(p.err or p.out, file=sys.stderr)
        return p.returncode
    vmm = os.path.join(out, "validation-model-manifest.json")
    im = ["--initial-metric", args.initial_metric] if args.initial_metric else []
    if args.page_size:
        im += ["--page-size", args.page_size]
    p = run("4-report", "build_report.py", "--catalog", catalog, "--model-manifest", vmm, *im, log=log)
    if p.returncode:
        print(p.err or p.out, file=sys.stderr)
        return p.returncode

    # traceability copy + run record (no secrets: no connection strings, no tokens)
    art = os.path.join(out, "artifacts")
    os.makedirs(art, exist_ok=True)
    shutil.copy2(manifest, art)
    shutil.copy2(catalog, art)
    shutil.copy2(log, os.path.join(art, "run-log.jsonl"))
    mf = common.read_json(manifest)
    common.write_json(os.path.join(out, "run-record.json"), {
        "tool": {"name": "powerbi-validation-agent", "version": __version__, "templateVersion": TEMPLATE_VERSION},
        "generatedAt": common.utc_now(),
        "input": {"kind": mf["source"]["kind"], "sourceModel": mf["source"]["semanticModelDir"],
                  "config": os.path.abspath(args.config) if args.config else None,
                  "published": ({"mode": fetched.get("mode"), "files": fetched.get("files")} if fetched else None)},
        "decisions": {"tableNames": common.read_json(catalog)["config"]["tableNames"], "initialMetric": args.initial_metric or "auto",
                      "inspectionLevel": mf["compatibility"]["level"]},
        "sourceModelWritten": False,
        "warnings": [f for f in mf["compatibility"]["findings"] if f["severity"] in ("warning", "blocking")],
    })

    tst = ["--project", out, "--catalog", catalog, "--dax-sample", str(args.dax_sample)]
    if args.dax_server:
        tst += ["--dax-server", args.dax_server, "--dax-database", args.dax_database or "", "--dax-target", args.dax_target]
    p = run("5-test", "validate_project.py", *tst, log=log)
    sys.stdout.write(p.out)
    print(f"Project: {os.path.join(out, (args.name or '') )}", file=sys.stderr)
    return p.returncode


if __name__ == "__main__":
    sys.exit(main())
