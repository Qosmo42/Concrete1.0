"""Day 7. Run with the ML environment, separate from the simulator."""
from pathlib import Path
import json, csv, time
import numpy as np
from sklearn.linear_model import LinearRegression
from sklearn.preprocessing import StandardScaler
from sklearn.ensemble import RandomForestRegressor, HistGradientBoostingRegressor
from sklearn.multioutput import MultiOutputRegressor
from threadpoolctl import threadpool_limits
from features import engineer

ROOT = Path(__file__).resolve().parent
OUT = ROOT/'day7_results'
OUT.mkdir(exist_ok=True)
DATA = ROOT/'day6_data'
names = json.loads((DATA/'schema.json').read_text())['features']


def read(split):
    with (DATA/(split+'.csv')).open() as f:
        rows = list(csv.DictReader(f))
    def columns(keys):
        return np.array([[float(r[k]) for k in keys] for r in rows])
    raw = columns(names)
    physics = np.array([list(engineer(r).values()) for r in rows])
    return np.column_stack((raw,physics)), columns(['x_m','y_m']),columns(['scene_id']).flatten()


def score(y,p,ids,t):
    diff = 100*(y-p)
    d = np.linalg.norm(diff,axis=1)
    means = [d[ids==i].mean() for i in np.unique(ids)]
    return dict(mean_cm=np.mean(means),final_cm=d[np.isclose(t,.4)].mean(),
                p90_scene_cm=np.percentile(means,90),mae_axis_cm=np.abs(diff).mean(),
                rmse_axis_cm=np.sqrt(np.mean(diff**2)),
                r2_x=1-np.sum(diff[:,0]**2)/np.sum((100*(y[:,0]-y[:,0].mean()))**2),
                r2_y=1-np.sum(diff[:,1]**2)/np.sum((100*(y[:,1]-y[:,1].mean()))**2))


def run(neural=False):
    X,Y,train_ids = read('train')
    V,W,ids = read('validation')
    assert not set(train_ids)&set(ids)
    results = []
    def evaluate(label,predict):
        pred = predict()
        assert np.isfinite(pred).all()
        times=[]
        for _ in range(5):
            start=time.perf_counter()
            predict()
            times.append((time.perf_counter()-start)*1000)
        metrics=score(W,pred,ids,V[:,8])
        results.append(dict(model=label,**metrics,batch_ms=np.median(times)))
        np.save(OUT/(label+'.npy'),pred)
        print(label,round(metrics['mean_cm'],4),flush=True)

    if not neural:
        evaluate('Stationary',lambda: V[:,6:8].copy())
        evaluate('Free fall',lambda: V[:,6:8]-np.column_stack((np.zeros(len(V)),V[:,10])))
    for n,kind in [(9,'raw'),(12,'physics')]:
        x,v = X[:,:n],V[:,:n]
        if neural:
            from network import fit
            predict = fit(x,Y,v,W,OUT,kind)
            evaluate('MLP '+kind,lambda:predict(v))
            continue
        for label,model in [
            ('Linear',LinearRegression()),
            ('Forest',RandomForestRegressor(n_estimators=60,min_samples_leaf=2,random_state=42)),
            ('Boost',MultiOutputRegressor(HistGradientBoostingRegressor(max_iter=180,
                learning_rate=.08,early_stopping=False,random_state=42)))]:
            model.fit(x,Y)
            evaluate(label+' '+kind,lambda:model.predict(v))
    (OUT/('mlp.json' if neural else 'classic.json')).write_text(json.dumps(results,indent=2))


if __name__=='__main__':
    import sys
    with threadpool_limits(1):
        run('--mlp' in sys.argv)
