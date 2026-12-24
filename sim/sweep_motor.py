"""Motor rate limits vs accuracy: min_interval / min_step / big_step on the 9 plants of final_check."""
import itertools, sys
from multiprocessing import Pool
from sweep import met, DAYS
from sim import Fw, Plant, run, PATCH_IMG, REG_ADDR

PLANTS = [dict(x0=0.05,w=0.1,a=0.12), dict(x0=0.15,w=0.1,a=0.12), dict(x0=0.30,w=0.1,a=0.12), dict(x0=0.15,w=0.25,a=0.12),
          dict(x0=0.15,w=0.1,a=0.20), dict(x0=0.15,w=0.1,a=0.06), dict(x0=0.15,w=0.1,a=0.12,tout=-10), dict(x0=0.15,w=0.1,a=0.12,tout=10),
          dict(x0=0.30,w=0.1,a=0.20,tout=-10)]

def job(P):
    res = [met(*run(Fw(PATCH_IMG, REG_ADDR, P), Plant(**pk), DAYS)) for pk in PLANTS]
    return (P, max(r[0] for r in res), sum(r[0] for r in res)/len(res), max(r[1] for r in res), min(r[2] for r in res),
            sum(r[3] for r in res)/len(res), max(r[3] for r in res), sum(r[4] for r in res)/len(res))

if __name__ == "__main__":
    grid = [dict(min_interval_s=mi, min_step_pm=ms, big_step_pm=bs)
            for mi, ms, bs in itertools.product([600, 300, 180, 120, 60], [50, 30, 20], [150, 100, 60]) if bs > ms]
    with Pool(2) as p:
        out = p.map(job, grid)
    print("interval step big | worst rms  avg rms  over   under | moves/d avg max | travel%/d")
    for P, wr, ar, ov, un, mva, mvx, tr in out:
        print(f"{P['min_interval_s']:5d} {P['min_step_pm']/10:4.0f}% {P['big_step_pm']/10:3.0f}% | {wr:.2f}  {ar:.3f}  {ov:+.2f} {un:+.2f} | {mva:4.0f} {mvx:4.0f} | {tr:4.0f}")
