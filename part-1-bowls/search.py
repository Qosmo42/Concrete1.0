from shapes import *
import numpy as np,subprocess as sp,concurrent.futures as cf,csv
rng=np.random.default_rng(1791)
train=[(x,r) for r in (18,23,27,31) for x in (-15,0,15)]
test=list(zip(rng.uniform(-20,20,120),rng.uniform(16,32,120)))
def calc(z):
 p,x,r=z
 return list(map(float,sp.check_output(['./solve','-'],input=(' '.join(map(str,p+[x,r]))).encode()).split()))
def evaluate(shapes,cases):
 with cf.ThreadPoolExecutor(7) as pool:
  return np.array(list(pool.map(calc,[(p,x,r) for p in shapes for x,r in cases]))).reshape(len(shapes),len(cases),2)
def new():
 a=sorted(rng.integers([38,73,102,134,160],[146,171,194,202,205]).tolist())
 return a+[205,206]
def loss(v):return np.median(v[:,:,0],axis=1)
if __name__=='__main__':
 pop=[a+b for a,b in zip(L,R)]
 for j in range(24):
  p=new();pop.append(p+(p if j%2 else new()))
 a=evaluate(pop,train);print('pass',loss(a),flush=True)
 for gen in range(2):
  candidates=[]
  for j in range(12):
   parent=pop[np.argsort(loss(a))[j%3]]
   p=[]
   for side in [0,7]:
    p+=sorted(np.clip(np.array(parent[side:side+5])+rng.integers(-15,16,5),38,204).tolist())+[205,206]
   candidates.append(p)
  b=evaluate(candidates,train);pop+=candidates;a=np.concatenate([a,b]);print(gen,loss(b),flush=True)
 best=6+int(np.argmin(loss(a)[6:]));ref=int(np.argmin(loss(a)[:6]))
 print(ref,best,pop[best],flush=True)
 val=evaluate([pop[ref],pop[best]],test)
 np.savez('study.npz',pop=pop,fit=a,val=val,best=best,ref=ref)
 print('test',loss(val),(val[:,:,1]>=3).sum(1),np.mean(val[:,:,0],1),flush=True)
 with open('runs.csv','w') as f:
  w=csv.writer(f);w.writerow(['stage','profile','offset_mm','radius_mm','peak_mm','markers_above_97mm'])
  for stage,ids,cases,values in [('fit',range(len(pop)),train,a),('validation',[ref,best],test,val)]:
   for idx,data in zip(ids,values):
    for (x,r),v in zip(cases,data):w.writerow([stage,idx,x,r,*v])
 np.savetxt('profiles.csv',pop,fmt='%d',delimiter=',',header='L0,L40,L100,L150,L210,L260,L300,R0,R40,R100,R150,R210,R260,R300')
