import itertools, json
from multiprocessing import Pool
from sweep import job
if __name__ == "__main__":
    grid = [dict(kp_pm_per_dc=kp, ti_min=ti, open_pm=op, min_interval_s=mi, min_step_pm=ms, boost_pm=bp, boost_period_s=bt, boost_err_dc=3)
            for kp, ti, op, mi, ms, bp, bt in itertools.product([8, 12, 18], [120, 240], [0, 30, 60], [600, 900], [20, 40], [30, 60], [600, 900])]
    with Pool(2) as p:
        out = p.map(job, grid)
    score = lambda r: r[1] + 0.3 * max(r[2], -r[3]) + r[4] / 100
    out.sort(key=score)
    for r in out[:12]:
        print(r[0], "rms %.2f over %.2f under %.2f moves/d %.0f travel%%/d %.0f" % r[1:], "score %.2f" % score(r))
    json.dump(out, open("sweep2.json", "w"))
