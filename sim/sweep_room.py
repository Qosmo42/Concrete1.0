"""Sweep Kp / Ti / Kd / integration band on the 2020-block rooms (plant_room.py), room sensor mode.
   python3 sweep_room.py [areas ...]   (default 15 m2; room size barely matters)  ->  one JSON line per run"""
import itertools, json, sys
from multiprocessing import Pool
import plant_room as R
SCEN = [("0C tight const", dict(tout=0, oversize=1.2), "const"), ("0C big const", dict(tout=0, oversize=2.0), "const"),
        ("0C tight setback", dict(tout=0, oversize=1.2), "setback"), ("0C big setback", dict(tout=0, oversize=2.0), "setback"),
        ("-10C const", dict(tout=-10, oversize=1.5), "const"), ("+8C const", dict(tout=8, oversize=1.5), "const"),
        ("0C fixed 60C const", dict(tout=0, oversize=1.2, supply=60), "const"),
        ("0C big x0 30%", dict(tout=0, oversize=2.0, x0=0.30), "const"), ("0C big w 0.25", dict(tout=0, oversize=2.0, w=0.25), "const")]
GRID = dict(kp_pm_per_dc=[12, 20, 30, 40, 50], ti_min=[150, 300, 450, 600], kd_pm=[0, 5, 10], int_band_dc=[10, 20])
AREAS = [int(a) for a in sys.argv[1:]] or [15]

def job(args):
    prm, area, (name, kw, sched) = args
    r = R.run(prm, R.RoomPlant(area, **kw), days=5, sched=R.schedule_const if sched == "const" else R.schedule_setback)
    return dict(prm=prm, area=area, scen=name, **r)

if __name__ == "__main__":
    combos = [dict(zip(GRID, v)) for v in itertools.product(*GRID.values())]
    jobs = [(c, a, s) for c in combos for a in AREAS for s in SCEN]
    with Pool(2) as pool:
        for res in pool.imap_unordered(job, jobs, chunksize=4):
            print(json.dumps(res), flush=True)
