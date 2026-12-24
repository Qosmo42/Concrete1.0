"""python3 tools/r9_bcheck.py [A_id B_id] : R9 3판 B-arm bug check (standard library, local, after pulling runs/).

B = A + observe-only shallow head, same bytes. The main model must be unaffected: final bpb within one seed SD
(0.0013 -> pass if |diff| <= 0.002) and the logged main loss curves close (median |diff| <= 0.02; small run-to-run
GPU nondeterminism is expected). Also reports the head's step-time cost (gpu seconds ratio and ms/step).
Exit 0 = pass, 1 = fail (do not run the C/D/E arms), 2 = missing data."""
import json, os, statistics, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A, B = (sys.argv[1:3] if len(sys.argv) > 2 else ("r9b_ctrl", "r9t_head"))
def run(i):
    p = os.path.join(ROOT, "runs", i)
    if not os.path.exists(p + "/result.json"): print(f"missing {i}"); sys.exit(2)
    r = json.load(open(p + "/result.json"))
    log = {int(l.split("\t")[0]): float(l.split("\t")[2]) for l in open(p + "/log.tsv") if l.strip()}
    return r, log
(ra, la), (rb, lb) = run(A), run(B)
common = sorted(set(la) & set(lb)); d = [abs(la[s] - lb[s]) for s in common]
db = rb["val_bpb"] - ra["val_bpb"]; med = statistics.median(d) if d else float("nan")
ok = abs(db) <= 0.002 and d and med <= 0.02
print(f"B check {B} vs {A}: bpb {rb['val_bpb']:.5f} vs {ra['val_bpb']:.5f} (diff {db:+.4f}); loss curve median |diff| {med:.4f} "
      f"over {len(common)} points; gpu s {rb['gpu_seconds']} vs {ra['gpu_seconds']} (x{rb['gpu_seconds'] / ra['gpu_seconds']:.3f}); "
      f"ms/step {rb.get('ms_per_step')} vs {ra.get('ms_per_step')} -> {'PASS' if ok else 'FAIL'}")
sys.exit(0 if ok else 1)
