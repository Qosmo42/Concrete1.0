import subprocess as sp,numpy as np,concurrent.futures as cf,csv
profile=list(np.loadtxt('profiles.csv',delimiter=',')[0])
layouts=[(0,0)]+[(1,x) for x in range(-84,85,6)]+[(2,x) for x in range(-30,31,6)]
train=[(x,r) for r in [18,21,24,27,29,31] for x in [-20,-10,0,10,20]]
rng=np.random.default_rng(219)
test=list(zip(rng.uniform(-22,22,150),rng.uniform(16,32,150)))
def run(i,xr,name='-'):
 n,c=layouts[i]
 return list(map(float,sp.check_output(['./strip',name],input=' '.join(map(str,profile+list(xr)+[c,51*n])).encode()).split()))
def series(ids,cases):
 with cf.ThreadPoolExecutor(8) as pool:
  a=list(pool.map(lambda z:run(*z),[(i,xr) for i in ids for xr in cases]))
 return np.reshape(a,(len(ids),len(cases),2))
if __name__=='__main__':
 a=series(range(len(layouts)),train);m=np.median(a[:,:,0],1)
 best=[0,int(1+np.argmin(m[1:30])),int(30+np.argmin(m[30:]))]
 print('fit',m,best,[layouts[i] for i in best],flush=True);np.save('screen',a)
 v=series(best,test)
 print('validation',np.median(v[:,:,0],1),np.mean(v[:,:,0],1),(v[:,:,1]>=3).sum(1),(v[:,:,0]<v[0,:,0]).sum(1),flush=True)
 np.savez('results.npz',fit=a,val=v,best=best)
 with open('trials.csv','w') as f:
  w=csv.writer(f);w.writerow(['stage','layout','sheets','sheet_center_mm','case','drop_offset_mm','radius_mm','peak_mm','max_simultaneous_markers_at_97mm'])
  for s,ids,cs,z in [('screen',range(len(layouts)),train,a),('validation',best,test,v)]:
   for i,values in zip(ids,z):
    for j,(xr,d) in enumerate(zip(cs,values)):w.writerow([s,i,*layouts[i],j+1,*xr,*d])
