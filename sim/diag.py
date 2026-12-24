from sweep import PLANTS, DAYS
from sim import Fw, Plant, run, PATCH_IMG, STOCK_IMG, REG_ADDR
import math
def where(log):
    worst=(0,None); last_sp=None; tc=0
    for t, th, tr, sp, x in log:
        if sp != last_sp: last_sp, tc = sp, t
        h=(t/3600)%24; day=int(t//86400)
        if t < 6*3600 or t-tc < 90*60 or (day==2 and 11<=h<17): continue
        e=abs(th-sp)
        if e>worst[0]: worst=(e,(round(t/3600,1),round(th-sp,2)))
    return worst[1]
import sys
P=eval(sys.argv[1]) if len(sys.argv)>1 else {}
for pk in PLANTS:
    log,mv,tr=run(Fw(PATCH_IMG, REG_ADDR, P), Plant(**pk), DAYS)
    print(pk, "moves/d", round(mv/DAYS), "worst at (h, err):", where(log))
