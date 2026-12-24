import sys, json
from multiprocessing import Pool
from plant_av import run, PLANTS
from sim import Plant
from sweep import met
from avsim import AvFw

def one(arg):
    P, pk = arg
    return met(*run(AvFw(P or None, stroke=1000), Plant(**pk)))

if __name__ == "__main__":
    configs = json.loads(sys.argv[1])
    jobs = [(P, pk) for P in configs for pk in PLANTS]
    with Pool(2) as p:
        out = p.map(one, jobs)
    for i, P in enumerate(configs):
        r = out[i * len(PLANTS):(i + 1) * len(PLANTS)]
        print(P, "worst rms %.2f avg rms %.3f over %+.2f under %+.2f moves/d avg %.0f max %.0f travel%%/d %.0f" % (
            max(x[0] for x in r), sum(x[0] for x in r) / len(r), max(x[1] for x in r), min(x[2] for x in r),
            sum(x[3] for x in r) / len(r), max(x[3] for x in r), sum(x[4] for x in r) / len(r)), flush=True)
