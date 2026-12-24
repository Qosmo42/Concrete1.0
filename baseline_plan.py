"""Queue the next stage of the baseline sweep from results.tsv: finals | seeds | summary."""
import csv, json, statistics as st, subprocess, sys, yaml
rows = {r["id"]: r for r in csv.DictReader(open("results.tsv"), delimiter="\t") if r["status"] == "ok"}
def submit(name, *cmd): print(subprocess.run(["gpu-submit", name, *cmd], check=True, capture_output=True, text=True).stdout.strip())
def final(src, seed):
    c = yaml.safe_load(open(f"configs/{src}.yaml")); i = f"f_{src.removeprefix('f_').rsplit('_s', 1)[0]}_s{seed}"
    c |= dict(id=i, seed=seed, budget_bytes=600_000_000, note="baseline final")
    yaml.safe_dump(c, open(f"configs/{i}.yaml", "w"), sort_keys=False); submit(i, "bash", "exp.sh", f"configs/{i}.yaml")
best = lambda p: sorted((r for i, r in rows.items() if i.startswith(p)), key=lambda r: float(r["val_bpb"]))
me = [sys.executable, "baseline_plan.py"]
if sys.argv[1] == "finals":
    b = best("b"); print([(r["id"], r["val_bpb"]) for r in b])
    if len(b) < 6: sys.exit("fewer than 6 sweep runs succeeded: stopping for a person to look")
    for r in b[:2]: final(r["id"], 0)
    submit("plan_seeds", *me, "seeds")
elif sys.argv[1] == "seeds":
    f = best("f_"); print([(r["id"], r["val_bpb"]) for r in f])
    if len(f) < 2: sys.exit("a final failed: stopping for a person to look")
    for s in (1, 2): final(f[0]["id"], s)
    submit("plan_summary", *me, "summary")
else:
    w = best("f_"); g = {}
    for r in w: g.setdefault(r["id"].rsplit("_s", 1)[0], []).append(float(r["val_bpb"]))
    k = max(g, key=lambda k: len(g[k])); v = g[k]
    if len(v) < 3: sys.exit("fewer than 3 seeds succeeded")
    out = dict(config=k, seeds=len(v), val_bpb=v, mean=st.mean(v), std=st.stdev(v)); print(out)
    json.dump(out, open("baseline.json", "w"), indent=1)
    open("NOTEBOOK.md", "a").write(f"\n## 기준선 확정\n- {k}: 검증 bpb {out['mean']:.5f} ± {out['std']:.5f} (seed {len(v)}개, 600MB). 스윕 10개와 결선 기록은 `results.tsv`.\n")
    subprocess.run("git add -A && git commit -qm 'baseline: 3-seed summary'", shell=True, check=True)
