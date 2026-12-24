import itertools, json, math, sys
from multiprocessing import Pool
from sim import Fw, Plant, run, PATCH_IMG, STROKE, REG_ADDR

PLANTS = [dict(x0=0.05, w=0.10, a=0.12), dict(x0=0.15, w=0.10, a=0.12), dict(x0=0.30, w=0.10, a=0.12),
          dict(x0=0.15, w=0.25, a=0.12), dict(x0=0.15, w=0.10, a=0.20), dict(x0=0.15, w=0.10, a=0.06)]
DAYS = 3

def met(log, moves, travel):
    """error counted only after the head temperature first reaches a new setpoint;
    sun window on day 3 excluded (valve closed anyway)"""
    err, over, under = [], 0.0, 0.0
    last_sp, settled = None, False
    for t, th, tr, sp, x in log:
        if sp != last_sp:
            settled = (last_sp is None) and False
            direction = 0 if last_sp is None else (1 if sp > last_sp else -1)
            last_sp = sp
        if not settled:
            if (direction >= 0 and th >= sp - 0.1) or (direction < 0 and th <= sp + 0.1):
                settled = True
            else:
                continue
        h = (t / 3600) % 24; day = int(t // 86400)
        if t < 12 * 3600 or (day == 2 and 11 <= h < 18):
            continue
        e = th - sp; err.append(e); over = max(over, e); under = min(under, e)
    rms = math.sqrt(sum(e*e for e in err)/len(err)) if err else 9
    return rms, over, under, moves/DAYS, travel/STROKE*100/DAYS

def job(params):
    res = []
    for pk in PLANTS:
        fw = Fw(PATCH_IMG, REG_ADDR, params)
        res.append(met(*run(fw, Plant(**pk), DAYS)))
    rms = max(r[0] for r in res); over = max(r[1] for r in res); under = min(r[2] for r in res)
    mv = max(r[3] for r in res); tr = max(r[4] for r in res)
    return params, rms, over, under, mv, tr

if __name__ == "__main__":
    grid = [dict(kp_pm_per_dc=kp, ti_min=ti, min_interval_s=mi, min_step_pm=ms, open_pm=op)
            for kp, ti, mi, ms, op in itertools.product([8, 12, 18], [60, 120, 180], [900, 1200, 1800], [30, 50], [50, 100])]
    with Pool(2) as p:
        out = p.map(job, grid)
    out.sort(key=lambda r: r[1] + r[4] / 60)
    for r in out[:15]:
        print({k: v for k, v in r[0].items()}, "rms %.2f over %.2f under %.2f moves/d %.0f travel%%/d %.0f" % r[1:])
    json.dump(out, open("sweep.json", "w"))
