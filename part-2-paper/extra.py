import numpy as np,csv
a=np.load('target.npy')
assert np.array_equal(a[:,:,:2],np.load('study-paper.npz')['val'])
with open('target-hits.csv','w') as f:
 w=csv.writer(f);w.writerow(['sheets','trial']+['offset_%d_mm'%i for i in range(80,161,10)])
 for j in range(3):
  for i in range(150):w.writerow([j,i+1,*a[j,i,2:].astype(int)])
with open('folding.csv','w') as f:
 w=csv.writer(f);w.writerow(['sheets','trial','time_ms','horizontal_span_mm','marker_min_x_mm','marker_max_x_mm'])
 for j in [1,2]:
  src=open('run20_%d'%j,'rb')
  n,m=np.fromfile(src,'i',2);idx=np.fromfile(src,'i',m);v=np.fromfile(src,'f').reshape(340,-1)[:,1:].reshape(340,n,4)
  for k in range(340):
   x=v[k,idx,0];w.writerow([j,66,k*1.5,np.ptp(x),x.min(),x.max()])
print(a[:,:,2:].sum(axis=1))
