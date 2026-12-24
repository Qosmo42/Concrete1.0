import sys, json
from sweep import PLANTS, met, DAYS
from sim import Fw, Plant, run, PATCH_IMG, STOCK_IMG, REG_ADDR
def evalp(params, label):
    print("==", label, params)
    for pk in PLANTS:
        r = met(*run(Fw(PATCH_IMG, REG_ADDR, params), Plant(**pk), DAYS))
        s = met(*run(Fw(STOCK_IMG, 0xA07C), Plant(**pk), DAYS))
        print(f"  {pk}  new rms {r[0]:.2f} over {r[1]:.2f} under {r[2]:.2f} mv {r[3]:.0f} | stock rms {s[0]:.2f} over {s[1]:.2f} under {s[2]:.2f} mv {s[3]:.0f}")
if __name__ == "__main__":
    evalp(dict(kp_pm_per_dc=15, ti_min=90, min_interval_s=600, min_step_pm=30, open_pm=100), "default")
    evalp(dict(kp_pm_per_dc=8, ti_min=120, min_interval_s=900, min_step_pm=50, open_pm=50), "sweep-best")
