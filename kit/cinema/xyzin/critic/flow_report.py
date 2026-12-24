# Gates + critic sheets for a continuous chain cut into clips (module exposes CHAIN, LAG, CUTS, IMPACT_ABS, chain_frames()).
import sys, os, json, importlib
sys.path[:0]=[os.path.dirname(__file__), os.path.join(os.path.dirname(__file__),'..','gen')]
import critic_tools as ct, numpy as np
mod=importlib.import_module(sys.argv[1]); out=sys.argv[2]; os.makedirs(out,exist_ok=True)
fr=mod.chain_frames(); rep={}
m,sp,ch=ct.metrics(fr,None); rep['_CHAIN']={k:m[k] for k in ('frames','peak_deg_per_frame','jerk','end_speed','lowest_corner','planted_slide','torso_range','roll_yaw_corr')}
ct.trails(fr,sp,'full chain',f'{out}/_CHAIN_trails.png',None)
keys=sorted({k[0] for k in mod.CHAIN})
for nm,(a,b) in mod.CUTS.items():
    seg=fr[a:b+1]; imp=mod.IMPACT_ABS[nm]-a
    m,sp,ch=ct.metrics(seg,imp)
    m['cut_speed_in_out_deg']=[round(float(max(s[0] for s in sp.values())),1),round(float(max(s[-1] for s in sp.values())),1)]
    rep[nm]=m
    kf=[k-a for k in keys if a<=k<=b]
    if imp not in kf: kf=sorted(kf+[imp])
    ct.contact_sheet(seg,kf,f'{sys.argv[1]} {nm}',f'{out}/{nm}_poses.png',imp)
    ct.trails(seg,sp,f'{sys.argv[1]} {nm}',f'{out}/{nm}_trails.png',imp)
json.dump(rep,open(f'{out}/metrics.json','w'),indent=1)
for k,v in rep.items():
    print(f"{k:18s} {v['frames']}f peak {max(x[0] for x in v['peak_deg_per_frame'].values()):5.1f}@{[p[:6]+str(x[1]) for p,x in v['peak_deg_per_frame'].items() if x[0]>30]} jerk {max(x[0] for x in v['jerk'].values()):5.1f}@{[p[:6]+str(x[1]) for p,x in v['jerk'].items() if x[0]>14]} slide {max(v['planted_slide'].values()):.2f} low {v['lowest_corner']} ends {v['end_speed']}", v.get('strike_accel'), v.get('sync_vs_impact',{}).get('peak_twist_speed'), v.get('cut_speed_in_out_deg'))
