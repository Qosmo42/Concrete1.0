from archive import Archive,track,BAKE
import numpy as np,json,os
p=BAKE/'copper'/os.getenv('TEST','72')
src=json.loads((p/'track.json').read_text())
frames=src['frames']
meta={k:src[k] for k in ['A','S','H','T','L','span','R','stop','events','cues']}
meta.update(id='copper',seed=72,model='roller',angle=-.545)
a=Archive('copper-72',meta)
track(a,frames)
q=np.array(json.loads((p/'physics.json').read_text()),dtype='f')
assert (np.diff(q[:,0])>0).all() and np.isfinite(q).all()
assert (q[:,26]>.4).all() and (q[:,8]<.45).all()
scope=np.array(q[:,:2]);scope[:,1]=np.maximum(0,scope[:,1])
a.push('scope',scope)
a.meta['peakTime']=float(scope[scope[:,1].argmax(),0])
a.push('roller',np.array([[f['x'],f['angle']] for f in frames],dtype='f'))
ctrl=np.fromfile(p/'pose.bin',dtype='<f').reshape(len(frames),(src['A']+2)*src['S'],8)
unit=np.ceil(np.abs(ctrl).max(axis=(0,1)).astype('d')/32766*1e6)/1e6
unit=np.maximum(unit,np.array([.003,.0022,.0017,.00008,.00001,.00025,.00025,.015]))
a.push('shell',ctrl,True,unit.tolist())
print('units',unit,'peak N',scope[:,1].max(),'work J',frames[-1]['energy'])
print('End height vs gap',[(f['t'],f['wall'],f['gap']) for f in frames[576::48]])
a.save()
