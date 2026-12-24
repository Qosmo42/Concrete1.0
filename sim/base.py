from sweep import PLANTS, DAYS, met
from sim import Fw, Plant, run, PATCH_IMG, STOCK_IMG, REG_ADDR
import sys
P=eval(sys.argv[1]) if len(sys.argv)>1 else None
for pk in PLANTS:
    s=met(*run(Fw(STOCK_IMG,0xA07C), Plant(**pk), DAYS))
    r=met(*run(Fw(PATCH_IMG,REG_ADDR,P), Plant(**pk), DAYS))
    print(pk, "STOCK rms %.2f over %.2f under %.2f mv %.0f tr %.0f" % s, "| NEW rms %.2f over %.2f under %.2f mv %.0f tr %.0f" % r)
