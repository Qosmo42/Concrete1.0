from sweep import met, DAYS
from sim import Fw, Plant, run, PATCH_IMG, STOCK_IMG, REG_ADDR
import sys
P = eval(sys.argv[1])
plants = [dict(x0=0.05,w=0.1,a=0.12), dict(x0=0.15,w=0.1,a=0.12), dict(x0=0.30,w=0.1,a=0.12), dict(x0=0.15,w=0.25,a=0.12),
          dict(x0=0.15,w=0.1,a=0.20), dict(x0=0.15,w=0.1,a=0.06), dict(x0=0.15,w=0.1,a=0.12,tout=-10), dict(x0=0.15,w=0.1,a=0.12,tout=10),
          dict(x0=0.30,w=0.1,a=0.20,tout=-10)]
agg = {"STOCK": [], "NEW": []}
for pk in plants:
    s = met(*run(Fw(STOCK_IMG, 0xA07C), Plant(**pk), DAYS)); r = met(*run(Fw(PATCH_IMG, REG_ADDR, P), Plant(**pk), DAYS))
    agg["STOCK"].append(s); agg["NEW"].append(r)
    print(f"{str(pk):48s} STOCK rms {s[0]:.2f} ±({s[1]:+.2f}/{s[2]:+.2f}) mv {s[3]:3.0f} | NEW rms {r[0]:.2f} ±({r[1]:+.2f}/{r[2]:+.2f}) mv {r[3]:3.0f}")
for k, v in agg.items():
    print(k, "worst rms %.2f  max over %.2f  max under %.2f  moves/d avg %.0f max %.0f" % (max(x[0] for x in v), max(x[1] for x in v), min(x[2] for x in v), sum(x[3] for x in v)/len(v), max(x[3] for x in v)))
