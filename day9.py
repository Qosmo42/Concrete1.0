"""Locked evaluation. No fitting or model selection."""
import csv, hashlib, json, random
import numpy as np
from forecast import ROOT, NAMES, forecast
from day6 import audit, sample
from day5 import simulate

OUT = ROOT/'results'
LOCK = '5ad0afb8cab5efeb470c1617e674a007e7e34051ac46c0b553b92989671a6522'


def distances(pred, target):
    if pred.shape != target.shape or pred.shape[1] != 2:
        raise ValueError('Expected matching pairs of coordinates')
    return np.linalg.norm(pred-target,axis=1)*1000


def stress():
    # Same 100 new releases in each experiment. Only one coefficient changes.
    results={}
    for tag,g,e in [('control',9.81,.15),('low_gravity',1.62,.15),('high_bounce',9.81,.9)]:
        rng=random.Random(901)
        errors=[]
        for _ in range(100):
            scene,params=sample(rng)
            angle,L,r,_,mu,_,x,y=params
            frames=simulate(scene,g,mu,e,duration=.4)['frames'][40::40]
            rows=[dict(zip(NAMES,[angle,L,r,g,mu,e,x,y,t])) for t,*rest in frames]
            errors.append(distances(forecast(rows),np.array(frames)[:,1:3]).mean())
        results[tag]=float(np.mean(errors))
    return results


def evaluate():
    audit()
    model=ROOT/'day7_results/physics.npz'
    if hashlib.sha256(model.read_bytes()).hexdigest()!=LOCK:
        raise ValueError('The original checkpoint has changed')
    OUT.mkdir(exist_ok=True)
    report={'checkpoint_sha256':LOCK}
    for split in ['validation','test']:
        path=ROOT/'day6_data'/(split+'.csv')
        with path.open() as f:
            rows=list(csv.DictReader(f))
        X=[{k:r[k] for k in NAMES} for r in rows]
        Y=np.array([[float(r['x_m']),float(r['y_m'])] for r in rows])
        pred=forecast(X)
        err=distances(pred,Y)
        groups={}
        for row,d in zip(rows,err):
            groups.setdefault(row['scene_id'],[]).append(d)
        means=np.array([np.mean(v) for v in groups.values()])
        boots=np.random.default_rng(91).choice(means,(10000,len(means))).mean(1)
        i=int(err.argmax())
        report[split]=dict(scenes=len(groups),rows=len(rows),mean_mm=float(means.mean()),
            scene_bootstrap95_mm=np.percentile(boots,[2.5,97.5]).tolist(),
            p90_scene_mm=float(np.percentile(means,90)),final_mm=float(np.mean([v[-1] for v in groups.values()])),
            worst_scene=list(groups)[int(means.argmax())],worst_mean_mm=float(means.max()),
            worst_frame_mm=float(err[i]),frame_scene=rows[i]['scene_id'],time_s=rows[i]['time_s'],
            sha256=hashlib.sha256(path.read_bytes()).hexdigest())
        if split=='test':
            with (OUT/'predictions.csv').open('w',newline='') as f:
                writer=csv.writer(f)
                writer.writerow(['scene','seconds','x_m','y_m','pred_x_m','pred_y_m','error_mm'])
                for row,true,guess,d in zip(rows,Y,pred,err):
                    writer.writerow([row['scene_id'],row['time_s'],*true,*guess,d])
    report['paired_stress_mm']=stress()
    (OUT/'metrics.json').write_text(json.dumps(report,indent=2))
    print(report)


if __name__=='__main__':
    evaluate()
